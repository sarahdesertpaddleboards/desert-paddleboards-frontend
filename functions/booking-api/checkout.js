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
import { claimSeats, releaseSeats } from "../../server/booking/inventory.js";
import { createPayment, squareConfigured, paymentFrom } from "../../server/booking/square.js";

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
  const waiverAccepted = body.waiverAccepted === true;

  if (!sessionId) throw new HttpError(400, "bad_request", "sessionId is required");
  if (qty < 1 || qty > MAX_QTY) throw new HttpError(400, "bad_qty", `qty must be 1–${MAX_QTY}`);
  if (!name) throw new HttpError(400, "bad_name", "name is required");
  if (!email) throw new HttpError(400, "bad_email", "a valid email is required");
  if (!cardToken) throw new HttpError(400, "bad_card", "payment token is required");

  if (!squareConfigured(env)) {
    throw new HttpError(503, "payments_unconfigured", "Payments are not configured yet");
  }

  // --- load session + product ----------------------------------------------
  const row = await db
    .prepare(
      `SELECT s.id AS session_id, s.org_id, s.capacity, s.seats_sold, s.status AS session_status,
              s.start_at,
              p.id AS product_id, p.title, p.kind, p.price_cents, p.tax_rate, p.booking_fee_rate,
              p.status AS product_status, p.waiver_required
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
            discount_code, discount_cents)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,'pending',?13,?14,?15,?16)`,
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
      )
      .run();
  } catch (err) {
    await releaseSeats(db, sessionId, qty);
    throw err;
  }

  // --- charge Square --------------------------------------------------------
  const pay = await createPayment(env, {
    sourceId: cardToken,
    amountCents: amounts.total_cents,
    idempotencyKey: orderId,
    referenceId: orderId,
    buyerEmail: email,
    note: `${row.title} ×${qty}`,
  });
  const payment = paymentFrom(pay.data);
  const succeeded = pay.ok && payment && payment.status === "COMPLETED";

  if (!succeeded) {
    // Give the seats back and mark the order cancelled; record the attempt.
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
      .bind(
        newId("pay"),
        orderId,
        payment ? payment.id : null,
        amounts.total_cents,
        payment ? payment.status : "failed",
        squareError(pay.data),
      )
      .run();
    throw new HttpError(402, "payment_failed", squareError(pay.data) || "Your card was not charged");
  }

  // --- success: record payment + mark order paid ---------------------------
  await db.batch([
    db
      .prepare(
        `INSERT INTO payments (id, order_id, provider, provider_ref, kind, amount_cents, status)
         VALUES (?1,?2,'square',?3,'charge',?4,'completed')`,
      )
      .bind(newId("pay"), orderId, payment.id, amounts.total_cents),
    db
      .prepare(
        `UPDATE orders SET status='paid', hold_expires_at=NULL, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1`,
      )
      .bind(orderId),
  ]);

  // Count the redemption (race-safe; honors the price already charged if it
  // can't be counted, e.g. a cap hit concurrently).
  if (discountRow) await redeemDiscount(db, discountRow.id);

  return json(200, {
    orderId,
    status: "paid",
    title: row.title,
    startAt: row.start_at,
    qty,
    amounts,
    paymentId: payment.id,
    receiptUrl: payment.receipt_url || null,
  });
}

function squareError(data) {
  const e = data && Array.isArray(data.errors) ? data.errors[0] : null;
  if (!e) return null;
  return e.detail || e.code || null;
}
