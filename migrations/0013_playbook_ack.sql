-- Staff playbook ("Staff Book") read-acknowledgements.
-- One row per staff member per book. The version they last ticked is kept, so a
-- content update (bumped `version` in src/staff/playbooks.ts) shows as unread
-- again and prompts a fresh read.
--
-- Numbered 0013 to sit clear of the booking-engine migrations 0011/0012, which
-- live on feature/booking-engine and are not yet on main/production.
CREATE TABLE playbook_ack (
  id            TEXT PRIMARY KEY,
  staff_id      TEXT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  book_key      TEXT NOT NULL,                     -- crew | lead | talent
  book_version  TEXT NOT NULL,
  acked_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (staff_id, book_key)
);
CREATE INDEX idx_playbook_ack_staff ON playbook_ack(staff_id);
