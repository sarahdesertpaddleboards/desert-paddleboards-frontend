-- Per-session price override for the native booking engine.
--
-- Price normally lives on the product (the venue's standard ticket price). When
-- Sarah schedules a one-off at a different price (a holiday special, a premium
-- rooftop night) she sets it on that session. NULL = fall back to the product's
-- price_cents. availability + session read COALESCE(booking_sessions.price_cents,
-- products.price_cents), so existing sessions are unaffected.
ALTER TABLE booking_sessions ADD COLUMN price_cents INTEGER;
