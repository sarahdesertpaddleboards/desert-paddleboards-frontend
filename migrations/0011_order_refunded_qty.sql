-- Track how many of an order's tickets have been refunded, so a partial refund
-- can free the right number of seats and lower the headcount. 0 = none refunded
-- (the default for every existing order). A full refund sets this to qty.
ALTER TABLE orders ADD COLUMN refunded_qty INTEGER NOT NULL DEFAULT 0;
