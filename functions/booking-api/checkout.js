/**
 * POST /booking-api/checkout — take a native booking and charge it via Square.
 *
 * Body: { sessionId, qty, name, email, phone?, cardToken, waiverAccepted }
 *   cardToken = the token from the Square Web Payments SDK on the client.
 *
 * Flow (inventory-safe):
 *   1. load session + product, validate
 *   2. compute amounts (snapshot tax/fee onto the order)
 *   3. CLAIM seats atomically (conditional UPDATE) — fail = sold out
 *   4. create the order (pending, short hold)
 *   5. charge Square; on success mark paid, on any failure release the seats
 *
 * We charge synchronously, so the webhook is only a backstop/reconciliation.
 */
import {
  HttpError,
  json,
  readJson,
  newId,
  nowIso,
  plusMinutes,
  normalizeEmail,
  cleanText,
} from "../../server/staff/http.js";
import { computeAmounts } from "../../server/booking/money.js";
import { loadDiscount, evaluateDiscount, redeemDiscount } from "../../server/booking/discounts.js";
import { loadGift, evaluateGift, reserveGift, releaseGift } from "../../server/booking/gift.js";
import { claimSeats, releaseSeats } from "../../server/booking/inventory.js";
import { createPayment, squareConfigured, paymentFrom } from "../../server/booking/square.js";
import { sendEmail, bookingConfirmationEmail, bookingOwnerAlertEmail } from "../../server/staff/email.js";

const MAX_QTY = 10;
const HOLD_MINUTES = 15;

export async function onRequestPost(context) {
  const { env, request } = context;
  const db = env.STAFF_DB;
  const body = await readJson(request);

  // --- validate input -------------------------------------------------------
  const sessionId = cleanText(body.sessionId, 64);
  const qty = Math.trunc(Number(body.qty) || 0);
  const name = cleanText(body.name, 120);
  const email = normalizeEmail(body.email);
  const phone = cleanText(body.phone, 40);
  const cardToken = cleanText(body.cardToken, 2048);
  const discountCode = cleanText(body.code, 64);
  const giftCode = cleanText(body.giftCode, 64);
  const waiverAccepted = body.waiverAccepted === true;

  if (!sessionId) throw new HttpError(400, "bad_request", "sessionId is required");
  if (qty < 1 || qty > MAX_QTY) throw new HttpError(400, "bad_qty", `qty must be 1–${MAX_QTY}`);
  if (!name) throw new HttpError(400, "bad_name", "name is required");
  if (!email) throw new HttpError(400, "bad_email", "a valid email is required");
  // The card token is required only if the card is actually charged — a gift
  // certificate that covers the whole total needs no card (checked below).

  if (!squareConfigured(env)) {
    throw new HttpError(503, "payments_unconfigured", "Payments are not configured yet");
  }

  // --- load session + product ----------------------------------------------
  const row = await db
    .prepare(
      `SELECT s.id AS session_id, s.org_id, s.capacity, s.seats_sold, s.status AS session_status,
              s.start_at, s.end_at,
              p.id AS product_id, p.title, p.kind,
              -- the event's own price wins over the product default (same as session.js)
              COALESCE(s.price_cents, p.price_cents) AS price_cents, p.tax_rate, p.booking_fee_rate,
              p.status AS product_status, p.waiver_required, p.venue_key,
              (SELECT e.address FROM events e WHERE e.id = s.staff_event_id) AS venue_address
         FROM booking_sessions s
         JOIN products p ON p.id = s.product_id
        WHERE s.id = ?1`,
    )
    .bind(sessionId)
    .first();

  if (!row) throw new HttpError(404, "no_session", "That session no longer exists");
  if (row.product_status !== "active") throw new HttpError(409, "product_inactive", "This item isn't on sale");
  if (row.session_status !== "open") throw new HttpError(409, "session_closed", "This session isn't open for booking");
  if (row.price_cents == null) throw new HttpError(409, "no_price", "This item has no per-ticket price");
  if (Date.parse(row.start_at) <= Date.now()) throw new HttpError(409, "session_past", "This session has already started");
  if (row.waiver_required && !waiverAccepted) {
    throw new HttpError(400, "waiver_required", "Please accept the waiver to continue");
  }

  // --- discount (optional) --------------------------------------------------
  // Re-validate server-side (a code previewed on the page may have lapsed).
  // If a code was supplied but isn't valid, fail rather than silently charging
  // full price — the customer saw a discounted total.
  let discountRow = null;
  let discountCents = 0;
  if (discountCode) {
    const subtotalCents = Math.round(row.price_cents) * qty;
    discountRow = await loadDiscount(db, row.org_id, discountCode);
    const verdict = evaluateDiscount(discountRow, { productId: row.product_id, subtotalCents });
    if (!verdict.ok) throw new HttpError(409, "discount_invalid", verdict.reason);
    discountCents = verdict.discountCents;
  }

  // --- money ----------------------------------------------------------------
  const amounts = computeAmounts({
    priceCents: row.price_cents,
    taxRate: row.tax_rate,
    feeRate: row.booking_fee_rate,
    qty,
    discountCents,
  });

  // --- gift certificate (optional tender) -----------------------------------
  // A gift certificate pays down the TOTAL (after discount + tax + fee). Load +
  // evaluate here; it's reserved after seats are claimed, before the card.
  let giftRow = null;
  let giftCents = 0;
  if (giftCode) {
    giftRow = await loadGift(db, row.org_id, giftCode);
    const verdict = evaluateGift(giftRow, { totalCents: amounts.total_cents });
    if (!verdict.ok) throw new HttpError(409, "gift_invalid", verdict.reason);
    giftCents = verdict.giftCents;
  }
  amounts.gift_cents = giftCents;
  const amountDueCard = amounts.total_cents - giftCents;

  // Card needed only for the part the gift doesn't cover.
  if (amountDueCard > 0 && !cardToken) {
    throw new HttpError(400, "bad_card", "payment token is required");
  }

  // --- claim seats atomically ----------------------------------------------
  const claimed = await claimSeats(db, sessionId, qty);
  if (!claimed) throw new HttpError(409, "sold_out", "Sorry — not enough spots left for that session");

  // --- create the order (pending) ------------------------------------------
  const orderId = newId("ord");
  const orderKind = row.kind === "ticketed" ? "ticket" : row.kind; // 'ticket' | 'rental' | ...
  try {
    await db
      .prepare(
        `INSERT INTO orders
           (id, org_id, session_id, kind, customer_email, customer_name, customer_phone,
            qty, subtotal_cents, tax_cents, fee_cents, total_cents, status, hold_expires_at, waiver_signed_at,
            discount_code, discount_cents, gift_code, gift_cents)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,'pending',?13,?14,?15,?16,?17,?18)`,
      )
      .bind(
        orderId,
        row.org_id,
        sessionId,
        orderKind,
        email,
        name,
        phone,
        qty,
        amounts.subtotal_cents,
        amounts.tax_cents,
        amounts.fee_cents,
        amounts.total_cents,
        plusMinutes(HOLD_MINUTES),
        waiverAccepted ? nowIso() : null,
        discountRow ? discountRow.code : null,
        amounts.discount_cents,
        giftRow ? giftRow.code : null,
        giftCents,
      )
      .run();
  } catch (err) {
    await releaseSeats(db, sessionId, qty);
    throw err;
  }

  // --- reserve the gift certificate (before charging the card) -------------
  // Reserving decrements the balance race-safely; if the card later fails we
  // put it back. This stops a concurrent redemption from double-spending it.
  if (giftRow && giftCents > 0) {
    const reserved = await reserveGift(db, giftRow.id, giftCents);
    if (!reserved) {
      await releaseSeats(db, sessionId, qty);
      await db
        .prepare(`UPDATE orders SET status='cancelled', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1`)
        .bind(orderId)
        .run();
      throw new HttpError(409, "gift_unavailable", "That gift certificate balance is no longer available.");
    }
  }

  // --- charge Square for the remainder (if any) ----------------------------
  let payment = null;
  if (amountDueCard > 0) {
    const pay = await createPayment(env, {
      sourceId: cardToken,
      amountCents: amountDueCard,
      idempotencyKey: orderId,
      referenceId: orderId,
      buyerEmail: email,
      note: `${row.title} ×${qty}`,
    });
    payment = paymentFrom(pay.data);
    const succeeded = pay.ok && payment && payment.status === "COMPLETED";

    if (!succeeded) {
      // Put the gift balance and seats back, cancel, record the attempt.
      if (giftRow && giftCents > 0) await releaseGift(db, giftRow.id, giftCents);
      await releaseSeats(db, sessionId, qty);
      await db
        .prepare(`UPDATE orders SET status='cancelled', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1`)
        .bind(orderId)
        .run();
      await db
        .prepare(
          `INSERT INTO payments (id, order_id, provider, provider_ref, kind, amount_cents, status, reason)
           VALUES (?1,?2,'square',?3,'charge',?4,?5,?6)`,
        )
        .bind(newId("pay"), orderId, payment ? payment.id : null, amountDueCard, payment ? payment.status : "failed", squareError(pay.data))
        .run();
      throw new HttpError(402, "payment_failed", squareError(pay.data) || "Your card was not charged");
    }
  }

  // --- success: record the card payment (if any) + mark order paid ---------
  const writes = [];
  if (payment) {
    writes.push(
      db
        .prepare(
          `INSERT INTO payments (id, order_id, provider, provider_ref, kind, amount_cents, status)
           VALUES (?1,?2,'square',?3,'charge',?4,'completed')`,
        )
        .bind(newId("pay"), orderId, payment.id, amountDueCard),
    );
  }
  writes.push(
    db
      .prepare(`UPDATE orders SET status='paid', hold_expires_at=NULL, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1`)
      .bind(orderId),
  );
  await db.batch(writes);

  // Count the discount redemption (race-safe). The gift balance was already
  // spent when it was reserved above.
  if (discountRow) await redeemDiscount(db, discountRow.id);

  // Confirmation email to the customer. Non-fatal: the booking is already paid,
  // so a mail hiccup must not fail the request.
  try {
    const mail = bookingConfirmationEmail({
      name,
      title: row.title,
      startAt: row.start_at,
      endAt: row.end_at,
      venue: row.venue_key,
      address: row.venue_address,
      qty,
      totalCents: amounts.total_cents,
      cardCents: amountDueCard,
      giftCents,
      receiptUrl: payment ? payment.receipt_url || null : null,
    });
    await sendEmail(env, db, { to: email, subject: mail.subject, html: mail.html, text: mail.text, kind: "booking_confirmation" });
  } catch {
    /* logged inside sendEmail; never block the confirmed booking */
  }

  // Internal heads-up to the business for every booking. Address is
  // configurable (BOOKING_OWNER_EMAIL) so previews can point it at a tester
  // instead of the real inbox. Non-fatal, same as the customer email.
  try {
    const ownerTo = env.BOOKING_OWNER_EMAIL || "sarah@desertpaddleboards.com";
    const alert = bookingOwnerAlertEmail({
      name,
      email,
      phone,
      title: row.title,
      startAt: row.start_at,
      endAt: row.end_at,
      venue: row.venue_key,
      address: row.venue_address,
      qty,
      totalCents: amounts.total_cents,
      cardCents: amountDueCard,
      giftCents,
      orderId,
    });
    await sendEmail(env, db, { to: ownerTo, subject: alert.subject, html: alert.html, text: alert.text, kind: "booking_owner_alert" });
  } catch {
    /* logged inside sendEmail; never block the confirmed booking */
  }

  return json(200, {
    orderId,
    status: "paid",
    title: row.title,
    startAt: row.start_at,
    qty,
    amounts,
    amountChargedCents: amountDueCard,
    paymentId: payment ? payment.id : null,
    receiptUrl: payment ? payment.receipt_url || null : null,
  });
}

function squareError(data) {
  const e = data && Array.isArray(data.errors) ? data.errors[0] : null;
  if (!e) return null;
  return e.detail || e.code || null;
}
