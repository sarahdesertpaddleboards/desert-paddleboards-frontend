/**
 * POST /booking-api/gift-purchase — buy a gift certificate.
 *
 * Body: { amountCents, buyerName, buyerEmail, recipientName?, recipientEmail?,
 *         message?, cardToken }
 *
 * Face value only — no tax, no booking fee (a gift certificate is stored value;
 * tax + fee are charged later when it's redeemed on a booking). Charges the card
 * for the face value, then issues an active certificate with that balance.
 *
 * Flow mirrors the booking checkout: create a pending order, charge Square, and
 * only on success record the payment, issue the certificate and mark the order
 * paid (one DB batch).
 */
import {
  HttpError,
  json,
  readJson,
  newId,
  normalizeEmail,
  cleanText,
} from "../../server/staff/http.js";
import { squareConfigured, createPayment, paymentFrom } from "../../server/booking/square.js";
import { generateGiftCode, formatGiftCode } from "../../server/booking/gift.js";

const ORG_ID = "dpb";
const MIN_CENTS = 2500; // $25
const MAX_CENTS = 50000; // $500

export async function onRequestPost(context) {
  const { env, request } = context;
  const db = env.STAFF_DB;
  const body = await readJson(request);

  const amountCents = Math.trunc(Number(body.amountCents) || 0);
  const buyerName = cleanText(body.buyerName, 120);
  const buyerEmail = normalizeEmail(body.buyerEmail);
  const recipientName = cleanText(body.recipientName, 120);
  const recipientEmail = body.recipientEmail ? normalizeEmail(body.recipientEmail) : "";
  const message = cleanText(body.message, 500);
  const cardToken = cleanText(body.cardToken, 2048);

  if (amountCents < MIN_CENTS || amountCents > MAX_CENTS) {
    throw new HttpError(400, "bad_amount", `Choose an amount between $${MIN_CENTS / 100} and $${MAX_CENTS / 100}.`);
  }
  if (amountCents % 100 !== 0) throw new HttpError(400, "bad_amount", "Use a whole-dollar amount.");
  if (!buyerName) throw new HttpError(400, "bad_name", "Please enter your name.");
  if (!buyerEmail) throw new HttpError(400, "bad_email", "A valid email is required.");
  if (!cardToken) throw new HttpError(400, "bad_card", "Payment token is required.");
  if (!squareConfigured(env)) {
    throw new HttpError(503, "payments_unconfigured", "Payments are not configured yet");
  }

  // --- pending order --------------------------------------------------------
  const orderId = newId("ord");
  await db
    .prepare(
      `INSERT INTO orders
         (id, org_id, session_id, kind, customer_email, customer_name,
          qty, subtotal_cents, tax_cents, fee_cents, total_cents, status)
       VALUES (?1,?2,NULL,'gift',?3,?4,1,?5,0,0,?5,'pending')`,
    )
    .bind(orderId, ORG_ID, buyerEmail, buyerName, amountCents)
    .run();

  // --- charge Square --------------------------------------------------------
  const pay = await createPayment(env, {
    sourceId: cardToken,
    amountCents,
    idempotencyKey: orderId,
    referenceId: orderId,
    buyerEmail,
    note: "Gift certificate",
  });
  const payment = paymentFrom(pay.data);
  const succeeded = pay.ok && payment && payment.status === "COMPLETED";

  if (!succeeded) {
    await db
      .prepare(`UPDATE orders SET status='cancelled', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1`)
      .bind(orderId)
      .run();
    await db
      .prepare(
        `INSERT INTO payments (id, order_id, provider, provider_ref, kind, amount_cents, status, reason)
         VALUES (?1,?2,'square',?3,'charge',?4,?5,?6)`,
      )
      .bind(newId("pay"), orderId, payment ? payment.id : null, amountCents, payment ? payment.status : "failed", squareError(pay.data))
      .run();
    throw new HttpError(402, "payment_failed", squareError(pay.data) || "Your card was not charged");
  }

  // --- success: issue the certificate (retry on the astronomically unlikely
  //     code collision), record the payment, mark the order paid ------------
  let code = "";
  for (let attempt = 0; attempt < 4; attempt++) {
    code = generateGiftCode();
    const certId = newId("gift");
    try {
      await db.batch([
        db
          .prepare(
            `INSERT INTO gift_certificates
               (id, org_id, code, initial_cents, balance_cents, status,
                purchaser_name, purchaser_email, recipient_name, recipient_email, message, order_id)
             VALUES (?1,?2,?3,?4,?4,'active',?5,?6,?7,?8,?9,?10)`,
          )
          .bind(certId, ORG_ID, code, amountCents, buyerName, buyerEmail, recipientName || null, recipientEmail || null, message || null, orderId),
        db
          .prepare(
            `INSERT INTO payments (id, order_id, provider, provider_ref, kind, amount_cents, status)
             VALUES (?1,?2,'square',?3,'charge',?4,'completed')`,
          )
          .bind(newId("pay"), orderId, payment.id, amountCents),
        db
          .prepare(`UPDATE orders SET status='paid', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1`)
          .bind(orderId),
      ]);
      break;
    } catch (err) {
      if (attempt === 3 || !/UNIQUE/i.test(String(err && err.message))) throw err;
      // collision — try a fresh code
    }
  }

  return json(200, {
    orderId,
    status: "paid",
    code: formatGiftCode(code),
    balanceCents: amountCents,
    recipientEmail: recipientEmail || null,
    paymentId: payment.id,
    receiptUrl: payment.receipt_url || null,
  });
}

function squareError(data) {
  const e = data && Array.isArray(data.errors) ? data.errors[0] : null;
  if (!e) return null;
  return e.detail || e.code || null;
}
