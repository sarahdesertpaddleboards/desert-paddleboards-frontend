-- Public-calendar visibility for a bookable session.
--
-- 1 (default) = show it on the public calendar and venue page (the normal
-- "sell tickets online" case). 0 = link-only: bookable by anyone with the
-- share link, but hidden from the public calendar/venue discovery. This is for
-- community events that take online bookings through our checkout but aren't
-- advertised publicly. The availability feed filters listed = 1; the
-- session-by-id read (the share link / checkout) ignores it.
ALTER TABLE booking_sessions ADD COLUMN listed INTEGER NOT NULL DEFAULT 1;
