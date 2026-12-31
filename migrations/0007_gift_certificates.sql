-- Booking engine: gift certificates (our own stored-value balances in D1, not
-- Square's). Bought on the website (/gift) and redeemed in the native checkout.
-- Fully ours + multi-tenant, so a cert can be managed in our admin and reported
-- against orders. (Square native gift cards were considered and declined for the
-- pilot — chosen D1 for consistency with discount codes and full control.)
--
-- A gift certificate is TENDER, not a discount: at redemption tax (AZ TPT) and
-- our booking fee are charged on the full price, then the certificate pays down
-- the total owed and only the remainder goes on the card. The amount applied is
-- snapshotted onto the order (gift_code/gift_cents).

CREATE TABLE gift_certificates (
  id              TEXT PRIMARY KEY,
  org_id          TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  code            TEXT NOT NULL,                    -- normalized: UPPERCASE, undashed
  initial_cents   INTEGER NOT NULL,                 -- face value when purchased
  balance_cents   INTEGER NOT NULL,                 -- remaining (decremented on redemption)
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  purchaser_name  TEXT,
  purchaser_email TEXT,
  recipient_name  TEXT,
  recipient_email TEXT,
  message         TEXT,                             -- gift note to the recipient
  order_id        TEXT REFERENCES orders(id) ON DELETE SET NULL,  -- the purchase order
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX idx_gift_org_code ON gift_certificates(org_id, code);

-- Snapshot the gift tender applied onto each order it pays toward.
ALTER TABLE orders ADD COLUMN gift_code  TEXT;
ALTER TABLE orders ADD COLUMN gift_cents INTEGER NOT NULL DEFAULT 0;
