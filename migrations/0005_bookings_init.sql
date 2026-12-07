-- Booking engine: initial schema (Phase 1 pilot — paddleboard mat rentals).
-- Lives in the SAME dpb-staff D1 database as the staff tool so bookings share
-- real foreign keys with events/venues/staff (decision 2026-12-07).
--
-- Conventions match 0001_staff_init.sql:
--   * TEXT primary keys (app-generated ids)
--   * timestamps are ISO-8601 strings (UTC, "Z"); event/session times keep
--     their Arizona offset (-07:00) so they display correctly
--   * money is integer *_cents
--
-- Money model (see BOOKING-ENGINE-PHASE1-SPEC.md §3a):
--   total = subtotal + tax + fee
--   tax = subtotal * tax_rate          -- AZ TPT, 5.6% to match FareHarbor today
--   fee = subtotal * booking_fee_rate  -- our ~6% service/booking fee
-- Rates live on products (auditable, changeable without code) and are snapshotted
-- onto each order so historic orders stay correct if a rate later changes.

-- Tenants: DPB (org #1), plus any co-branded community/HOA that sells through us.
CREATE TABLE orgs (
  id             TEXT PRIMARY KEY,                 -- 'dpb', 'org_ironoaks', ...
  name           TEXT NOT NULL,
  slug           TEXT NOT NULL UNIQUE,             -- /{slug} co-branded page
  kind           TEXT NOT NULL DEFAULT 'host' CHECK (kind IN ('host','community')),
  branding_json  TEXT,                             -- logo, colors, copy (co-brand)
  payout_ref     TEXT,                             -- their payout account, if they collect directly
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- A sellable thing at a venue (the "class/experience/rental"), priced per tier.
CREATE TABLE products (
  id                 TEXT PRIMARY KEY,
  org_id             TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  title              TEXT NOT NULL,
  venue_key          TEXT,                          -- matches venues.name_key / events.venue
  kind               TEXT NOT NULL CHECK (kind IN ('ticketed','b2b_event','rental','retail','gift')),
  price_cents        INTEGER,                       -- per-ticket BASE price, pre-tax (null for b2b_event)
  tax_rate           REAL NOT NULL DEFAULT 0.056,   -- AZ TPT; matches FareHarbor's current 5.6%
  booking_fee_rate   REAL NOT NULL DEFAULT 0.06,    -- our service/booking fee
  capacity_default   INTEGER,                       -- default seats/units per session
  waiver_required    INTEGER NOT NULL DEFAULT 1,
  fareharbor_item_id INTEGER,                       -- link for migration / hybrid
  status             TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','hidden','archived')),
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_products_org ON products(org_id, status);

-- A dated instance of a product. ONE sessions row <-> ONE staff-tool event
-- (link, don't duplicate), so staffing stays in step with what's on sale.
CREATE TABLE booking_sessions (
  id              TEXT PRIMARY KEY,
  product_id      TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  org_id          TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  start_at        TEXT NOT NULL,                    -- ISO + -07:00 (Phoenix)
  end_at          TEXT,
  capacity        INTEGER NOT NULL,
  seats_sold      INTEGER NOT NULL DEFAULT 0,       -- derived; only written via the inventory helper
  staff_event_id  TEXT REFERENCES events(id) ON DELETE SET NULL,  -- same DB => real FK
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','soldout','cancelled','closed')),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_booking_sessions_start ON booking_sessions(org_id, start_at);
CREATE INDEX idx_booking_sessions_product ON booking_sessions(product_id, start_at);

-- A customer order (per-ticket OR a B2B lump-sum). Holds inventory while paying;
-- a cron pass releases holds whose hold_expires_at has passed and recomputes
-- booking_sessions.seats_sold.
CREATE TABLE orders (
  id               TEXT PRIMARY KEY,
  org_id           TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  session_id       TEXT REFERENCES booking_sessions(id) ON DELETE SET NULL,  -- null for pure b2b/gift
  kind             TEXT NOT NULL CHECK (kind IN ('ticket','b2b_event','rental','gift')),
  customer_email   TEXT,
  customer_name    TEXT,
  customer_phone   TEXT,
  qty              INTEGER NOT NULL DEFAULT 1,
  subtotal_cents   INTEGER NOT NULL,
  tax_cents        INTEGER NOT NULL DEFAULT 0,      -- snapshot of subtotal * tax_rate
  fee_cents        INTEGER NOT NULL DEFAULT 0,      -- snapshot of subtotal * booking_fee_rate
  total_cents      INTEGER NOT NULL,
  status           TEXT NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending','paid','cancelled','refunded','partially_refunded')),
  hold_expires_at  TEXT,                            -- release seats if still unpaid
  waiver_signed_at TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_orders_session ON orders(session_id, status);
CREATE INDEX idx_orders_org ON orders(org_id, created_at);
CREATE INDEX idx_orders_hold ON orders(status, hold_expires_at);

-- Payments + refunds, provider-agnostic (square for the pilot; stripe is the fallback).
CREATE TABLE payments (
  id            TEXT PRIMARY KEY,
  order_id      TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  provider      TEXT NOT NULL CHECK (provider IN ('square','stripe')),
  provider_ref  TEXT,                               -- payment / invoice / refund id at the provider
  kind          TEXT NOT NULL CHECK (kind IN ('charge','refund')),
  amount_cents  INTEGER NOT NULL,
  status        TEXT NOT NULL,                      -- provider status, e.g. completed|pending|failed
  created_by    TEXT REFERENCES staff(id),          -- set for manual refunds (Shellie/Sarah)
  reason        TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_payments_order ON payments(order_id);
CREATE UNIQUE INDEX idx_payments_provider_ref ON payments(provider, provider_ref)
  WHERE provider_ref IS NOT NULL;                   -- idempotency: one row per provider event

-- Seed: DPB as org #1, and the pilot product (paddleboard mat rentals).
-- Price/capacity are placeholders to confirm with Sarah before any live sale.
INSERT INTO orgs (id, name, slug, kind)
VALUES ('dpb', 'Desert Paddleboards', 'desert-paddleboards', 'host');

INSERT INTO products (id, org_id, title, kind, price_cents, capacity_default, waiver_required, status)
VALUES ('prod_mat_rental', 'dpb', 'Paddleboard Mat Rental', 'rental', 2000, 20, 1, 'active');
