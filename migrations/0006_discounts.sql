-- Booking engine: discount codes (promo codes applied in the native checkout).
-- Our own codes in D1 (not Square's) so they're fully ours, multi-tenant, and
-- can be baked into a share link (/checkout?s=<session>&code=<CODE>). Gift
-- certificates are handled separately (Square native gift cards) — not here.
--
-- A discount reduces the taxable subtotal; tax (AZ TPT) and our booking fee are
-- then charged on the discounted amount. The applied discount is snapshotted
-- onto the order (discount_code/discount_cents) so historic orders stay correct.

CREATE TABLE discounts (
  id                 TEXT PRIMARY KEY,
  org_id             TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  code               TEXT NOT NULL,                    -- stored UPPERCASE; unique per org
  description        TEXT,                             -- admin-facing note ("Grand opening 20%")
  kind               TEXT NOT NULL CHECK (kind IN ('percent','fixed')),
  value              INTEGER NOT NULL,                 -- percent: 1–100 ; fixed: cents off
  product_id         TEXT REFERENCES products(id) ON DELETE CASCADE, -- null = any product in org
  min_subtotal_cents INTEGER NOT NULL DEFAULT 0,       -- code only applies at/above this subtotal
  starts_at          TEXT,                             -- null = no start bound (ISO, Phoenix offset)
  ends_at            TEXT,                             -- null = no end bound
  max_redemptions    INTEGER,                          -- null = unlimited
  times_redeemed     INTEGER NOT NULL DEFAULT 0,       -- only bumped on a paid order
  status             TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX idx_discounts_org_code ON discounts(org_id, code);
CREATE INDEX idx_discounts_product ON discounts(product_id);

-- Snapshot the applied discount onto each order.
ALTER TABLE orders ADD COLUMN discount_code  TEXT;
ALTER TABLE orders ADD COLUMN discount_cents INTEGER NOT NULL DEFAULT 0;
