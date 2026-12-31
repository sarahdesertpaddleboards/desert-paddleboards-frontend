/**
 * GET  /staff-api/admin/booking-orders?session=<id> — the attendee manifest for
 *      a bookable session: who booked, contact, qty, what they paid, and refund
 *      state. Admin-only.
 * POST /staff-api/admin/booking-orders — refund or credit one order.
 *      Body: { orderId, mode: 'refund' | 'credit', tickets?, amountCents?, reason? }
 *      - refund: money back to the card via Square. Pass `tickets` to refund N of
 *        the order's tickets (frees N seats, auto-computes the amount); or
 *        `amountCents` for an ad-hoc dollar refund (goodwill — keeps the seats).
 *        Omit both to refund everything still owed.
 *        Any gift-certificate share of the refunded tickets goes back on that
 *        certificate.
 *      - credit: issue a gift-certificate code for what's left of the order (no
 *        cash moves; anything already refunded is not credited again),
 *        for "can't make it, give me credit". Both email the customer.
 */
import { requireAdmin } from "../../../server/staff/auth.js";
import { HttpError, json, newId, cleanText } from "../../../server/staff/http.js";
import { refundPayment, squareConfigured } from "../../../server/booking/square.js";
import { releaseSeats } from "../../../server/booking/inventory.js";
import { generateGiftCode, formatGiftCode, loadGift, releaseGift } from "../../../server/booking/gift.js";
import { creditableCents, giftToReturnCents } from "../../../server/booking/refunds.js";
import { sendEmail, bookingRefundedEmail, bookingCreditEmail } from "../../../server/staff/email.js";

const ORG_ID = "dpb";

const ORDER_SUMMARY = `
  SELECT o.id            AS id,
         o.customer_name  AS customerName,
         o.customer_email AS customerEmail,
         o.customer_phone AS customerPhone,
         o.qty            AS qty,
         o.refunded_qty   AS refundedQty,
         o.total_cents    AS totalCents,
         o.gift_cents     AS giftCents,
         o.gift_code      AS giftCode,
         o.status         AS status,
         o.created_at     AS createdAt,
         (SELECT pa.provider_ref FROM payments pa
           WHERE pa.order_id = o.id AND pa.kind = 'charge' AND pa.status = 'completed'
           ORDER BY pa.created_at LIMIT 1) AS chargeRef,
         (SELECT COALESCE(SUM(pa.amount_cents), 0) FROM payments pa
           WHERE pa.order_id = o.id AND pa.kind = 'charge' AND pa.status = 'completed') AS chargeCents,
         (SELECT COALESCE(SUM(pa.amount_cents), 0) FROM payments pa
           WHERE pa.order_id = o.id AND pa.kind = 'refund' AND pa.status IN ('completed','pending','COMPLETED','PENDING')) AS refundedCents,
         (SELECT g.code FROM gift_certificates g WHERE g.order_id = o.id LIMIT 1) AS creditCode`;

function publicOrder(r) {
  return {
    id: r.id,
    customerName: r.customerName,
    customerEmail: r.customerEmail,
    customerPhone: r.customerPhone,
    qty: r.qty,
    refundedQty: r.refundedQty ?? 0,
    // Tickets still live on this order (people still coming).
    remainingQty: Math.max(0, r.qty - (r.refundedQty ?? 0)),
    totalCents: r.totalCents,
    giftCents: r.giftCents,
    status: r.status,
    createdAt: r.createdAt,
    chargeCents: r.chargeCents ?? 0,
    refundedCents: r.refundedCents ?? 0,
    // How much of the card charge could still be refunded.
    refundableCents: Math.max(0, (r.chargeCents ?? 0) - (r.refundedCents ?? 0)),
    // Card amount per ticket, for the UI to preview a per-ticket refund.
    cardPerTicketCents: r.qty > 0 ? Math.round((r.chargeCents ?? 0) / r.qty) : 0,
    // What "give credit" would issue: the total less anything already returned.
    creditableCents: creditableCents(r),
    creditCode: r.creditCode ? formatGiftCode(r.creditCode) : null,
  };
}

export async function onRequestGet(context) {
  requireAdmin(context);
  const db = context.env.STAFF_DB;
  const sessionId = new URL(context.request.url).searchParams.get("session");
  if (!sessionId) throw new HttpError(400, "bad_request", "session is required");
  const { results } = await db
    .prepare(`${ORDER_SUMMARY} FROM orders o WHERE o.session_id = ?1 AND o.status IN ('paid','partially_refunded','refunded') ORDER BY o.created_at`)
    .bind(sessionId)
    .all();
  const orders = (results || []).map(publicOrder);
  const attending = orders
    .filter((o) => o.status === "paid" || o.status === "partially_refunded")
    .reduce((n, o) => n + o.remainingQty, 0);
  return json(200, { orders, attending });
}

export async function onRequestPost(context) {
  const admin = requireAdmin(context);
  const db = context.env.STAFF_DB;
  const env = context.env;
  const body = await context.request.json().catch(() => ({}));
  const orderId = cleanText(body.orderId, 64);
  const mode = body.mode === "credit" ? "credit" : "refund";
  const reason = cleanText(body.reason, 192);
  if (!orderId) throw new HttpError(400, "bad_request", "orderId is required");

  const r = await db
    .prepare(`${ORDER_SUMMARY} FROM orders o WHERE o.id = ?1 AND o.org_id = ?2`)
    .bind(orderId, ORG_ID)
    .first();
  if (!r) throw new HttpError(404, "not_found", "No such order.");
  if (r.status !== "paid" && r.status !== "partially_refunded") {
    throw new HttpError(409, "not_refundable", "This order can't be refunded (already refunded or cancelled).");
  }

  // Title + session for the email and seat release.
  const ctx = await db
    .prepare(
      `SELECT o.session_id AS sessionId, o.qty AS qty, p.title AS title
         FROM orders o
         LEFT JOIN booking_sessions s ON s.id = o.session_id
         LEFT JOIN products p ON p.id = s.product_id
        WHERE o.id = ?1`,
    )
    .bind(orderId)
    .first();
  const title = ctx?.title || "your booking";

  if (mode === "credit") {
    // Credit for whatever is left of the order: no money moves; the customer
    // gets a gift code and the seats free up (they're not coming).
    const amountCents = creditableCents(r);
    if (amountCents <= 0) throw new HttpError(409, "nothing_to_credit", "Nothing is left to credit on this order.");
    let code = "";
    for (let attempt = 0; attempt < 4; attempt++) {
      code = generateGiftCode();
      try {
        await db
          .prepare(
            `INSERT INTO gift_certificates
               (id, org_id, code, initial_cents, balance_cents, status, recipient_name, recipient_email, message, order_id)
             VALUES (?1, ?2, ?3, ?4, ?4, 'active', ?5, ?6, ?7, ?8)`,
          )
          .bind(newId("gift"), ORG_ID, code, amountCents, r.customerName || null, r.customerEmail || null, reason ? `Credit: ${reason}` : "Booking credit", orderId)
          .run();
        break;
      } catch (err) {
        if (attempt === 3 || !/UNIQUE/i.test(String(err && err.message))) throw err;
      }
    }
    await db
      .prepare(`UPDATE orders SET status = 'refunded', refunded_qty = qty, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?1`)
      .bind(orderId)
      .run();
    // Free only the seats still live (some tickets may already be refunded).
    const stillComing = Math.max(0, (ctx?.qty ?? 0) - (r.refundedQty ?? 0));
    if (ctx?.sessionId && stillComing > 0) await releaseSeats(db, ctx.sessionId, stillComing);

    if (r.customerEmail) {
      try {
        const mail = bookingCreditEmail({ name: r.customerName, title, amountCents, code: formatGiftCode(code) });
        await sendEmail(env, db, { to: r.customerEmail, subject: mail.subject, html: mail.html, text: mail.text, kind: "booking_credit", staffId: admin.id });
      } catch {
        /* logged in sendEmail */
      }
    }
    return json(200, { ok: true, mode: "credit", creditCode: formatGiftCode(code), amountCents });
  }

  // --- refund to card -------------------------------------------------------
  const refundable = Math.max(0, (r.chargeCents ?? 0) - (r.refundedCents ?? 0));
  if (!r.chargeRef || refundable <= 0) {
    throw new HttpError(409, "no_card_payment", "Nothing was charged to a card on this order. Use credit instead.");
  }
  if (!squareConfigured(env)) throw new HttpError(503, "payments_unconfigured", "Payments aren't configured.");

  const qty = ctx?.qty ?? r.qty ?? 1;
  const alreadyRefundedQty = r.refundedQty ?? 0;
  const remainingQty = Math.max(0, qty - alreadyRefundedQty);

  // Two ways to refund: by ticket count (frees that many seats, auto-amount) or
  // by an ad-hoc dollar amount (goodwill — keeps the seats).
  let tickets = null;
  let amountCents;
  if (body.tickets != null && body.tickets !== "") {
    tickets = Math.trunc(Number(body.tickets));
    if (!Number.isInteger(tickets) || tickets < 1 || tickets > remainingQty) {
      throw new HttpError(400, "bad_tickets", `Choose between 1 and ${remainingQty} ticket${remainingQty === 1 ? "" : "s"} to refund.`);
    }
    // Refund the card charge for those tickets. On the last tickets, settle the
    // exact remainder so rounding never strands a cent.
    const willBeFully = alreadyRefundedQty + tickets >= qty;
    amountCents = willBeFully ? refundable : Math.min(Math.round((r.chargeCents ?? 0) * tickets / qty), refundable);
  } else {
    amountCents = body.amountCents == null || body.amountCents === "" ? refundable : Math.trunc(Number(body.amountCents));
    if (!Number.isInteger(amountCents) || amountCents < 1 || amountCents > refundable) {
      throw new HttpError(400, "bad_amount", `Refund must be between $0.01 and ${(refundable / 100).toFixed(2)}.`);
    }
  }

  const refundId = newId("ref");
  const res = await refundPayment(env, { paymentId: r.chargeRef, amountCents, idempotencyKey: refundId, reason });
  const refund = res.data && res.data.refund ? res.data.refund : null;
  const ok = res.ok && refund && (refund.status === "COMPLETED" || refund.status === "PENDING");
  if (!ok) {
    const err = res.data && Array.isArray(res.data.errors) ? res.data.errors[0] : null;
    throw new HttpError(502, "refund_failed", (err && (err.detail || err.code)) || "Square refused the refund.");
  }

  await db
    .prepare(
      `INSERT INTO payments (id, order_id, provider, provider_ref, kind, amount_cents, status, created_by, reason)
       VALUES (?1, ?2, 'square', ?3, 'refund', ?4, ?5, ?6, ?7)`,
    )
    .bind(newId("pay"), orderId, refund.id || null, amountCents, String(refund.status).toLowerCase(), admin.id, reason || null)
    .run();

  const refundedTotal = (r.refundedCents ?? 0) + amountCents;
  // Work out how many tickets this refund retires. A ticket refund retires that
  // many; a dollar refund that clears the card retires all remaining; a smaller
  // goodwill dollar refund retires none (they're still coming).
  let newRefundedQty = alreadyRefundedQty;
  if (tickets != null) newRefundedQty = alreadyRefundedQty + tickets;
  else if (refundedTotal >= (r.chargeCents ?? 0)) newRefundedQty = qty;
  const fullyRefunded = refundedTotal >= (r.chargeCents ?? 0) || newRefundedQty >= qty;
  if (fullyRefunded) newRefundedQty = qty;

  await db
    .prepare(`UPDATE orders SET status = ?2, refunded_qty = ?3, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?1`)
    .bind(orderId, fullyRefunded ? "refunded" : "partially_refunded", newRefundedQty)
    .run();
  // Put the gift-certificate share of those tickets back on the certificate.
  let giftReturnedCents = giftToReturnCents({ giftCents: r.giftCents, qty, fromQty: alreadyRefundedQty, toQty: newRefundedQty });
  if (giftReturnedCents > 0) {
    const gift = await loadGift(db, ORG_ID, r.giftCode);
    if (gift) await releaseGift(db, gift.id, giftReturnedCents);
    else giftReturnedCents = 0;
  }

  // Free exactly the seats this refund retired.
  const seatsToFree = newRefundedQty - alreadyRefundedQty;
  if (seatsToFree > 0 && ctx?.sessionId) await releaseSeats(db, ctx.sessionId, seatsToFree);

  if (r.customerEmail) {
    try {
      const mail = bookingRefundedEmail({ name: r.customerName, title, amountCents, giftCents: giftReturnedCents, partial: !fullyRefunded });
      await sendEmail(env, db, { to: r.customerEmail, subject: mail.subject, html: mail.html, text: mail.text, kind: "booking_refund", staffId: admin.id });
    } catch {
      /* logged in sendEmail */
    }
  }
  return json(200, { ok: true, mode: "refund", amountCents, giftReturnedCents, tickets: seatsToFree || undefined, fullyRefunded });
}
