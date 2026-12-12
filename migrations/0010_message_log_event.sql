-- Tie each email/text to the shift it was about, so a shift page can show
-- "who was sent what". (Numbered 0010: 0005-0009 are taken on the
-- feature/booking-engine branch.)
ALTER TABLE email_log ADD COLUMN event_id TEXT;
ALTER TABLE sms_log ADD COLUMN event_id TEXT;
-- Texts: Twilio reports delivery later (status callback); when it last did.
ALTER TABLE sms_log ADD COLUMN status_at TEXT;
CREATE INDEX idx_email_log_event ON email_log(event_id);
CREATE INDEX idx_sms_log_event ON sms_log(event_id);
CREATE INDEX idx_sms_log_provider ON sms_log(provider_id);

-- Backfill messages sent before this. Subjects and texts name the shift and
-- its Arizona date ("Resort Floating Sound Bath, Sat, Dec 12"), so match both
-- exactly, among shifts the person is on. start_at is stored in Arizona time,
-- so its first 10 characters are the local date.
UPDATE email_log SET event_id = (
  WITH ev AS (
    SELECT e.id, e.title,
      (CASE strftime('%w', substr(e.start_at, 1, 10)) WHEN '0' THEN 'Sun' WHEN '1' THEN 'Mon' WHEN '2' THEN 'Tue'
        WHEN '3' THEN 'Wed' WHEN '4' THEN 'Thu' WHEN '5' THEN 'Fri' ELSE 'Sat' END) || ', ' ||
      (CASE substr(e.start_at, 6, 2) WHEN '01' THEN 'Jan' WHEN '02' THEN 'Feb' WHEN '03' THEN 'Mar' WHEN '04' THEN 'Apr'
        WHEN '05' THEN 'May' WHEN '06' THEN 'Jun' WHEN '07' THEN 'Jul' WHEN '08' THEN 'Aug' WHEN '09' THEN 'Sep'
        WHEN '10' THEN 'Oct' WHEN '11' THEN 'Nov' ELSE 'Dec' END) || ' ' || CAST(substr(e.start_at, 9, 2) AS INTEGER) AS d
    FROM events e JOIN applications a ON a.event_id = e.id AND a.staff_id = email_log.staff_id)
  SELECT id FROM ev
   WHERE email_log.subject IN (
     'You''re confirmed: ' || title || ', ' || d,
     'You''re on the team: ' || title || ', ' || d,
     'Reminder: ' || title || ', ' || d,
     'Change: you''re no longer on ' || title || ', ' || d,
     'Cancelled: ' || title || ', ' || d)
   LIMIT 1)
 WHERE event_id IS NULL AND staff_id IS NOT NULL
   AND kind IN ('confirmation', 'invite', 'reminder', 'removed', 'cancelled');

UPDATE sms_log SET event_id = (
  WITH ev AS (
    SELECT e.id, e.title,
      (CASE strftime('%w', substr(e.start_at, 1, 10)) WHEN '0' THEN 'Sun' WHEN '1' THEN 'Mon' WHEN '2' THEN 'Tue'
        WHEN '3' THEN 'Wed' WHEN '4' THEN 'Thu' WHEN '5' THEN 'Fri' ELSE 'Sat' END) || ', ' ||
      (CASE substr(e.start_at, 6, 2) WHEN '01' THEN 'Jan' WHEN '02' THEN 'Feb' WHEN '03' THEN 'Mar' WHEN '04' THEN 'Apr'
        WHEN '05' THEN 'May' WHEN '06' THEN 'Jun' WHEN '07' THEN 'Jul' WHEN '08' THEN 'Aug' WHEN '09' THEN 'Sep'
        WHEN '10' THEN 'Oct' WHEN '11' THEN 'Nov' ELSE 'Dec' END) || ' ' || CAST(substr(e.start_at, 9, 2) AS INTEGER) AS d
    FROM events e JOIN applications a ON a.event_id = e.id AND a.staff_id = sms_log.staff_id)
  SELECT id FROM ev
   WHERE instr(sms_log.body, ', ' || d || ',') > 0
     AND (instr(sms_log.body, 'confirmed for ' || title || ' at ') > 0 OR instr(sms_log.body, 'confirmed for ' || title || ', ') > 0
       OR instr(sms_log.body, 'Reminder, ' || title || ' at ') > 0 OR instr(sms_log.body, 'Reminder, ' || title || ', ') > 0
       OR instr(sms_log.body, 'taken you off ' || title || ', ') > 0
       OR instr(sms_log.body, 'Cancelled - ' || title || ', ') > 0)
   LIMIT 1)
 WHERE event_id IS NULL AND staff_id IS NOT NULL
   AND kind IN ('confirmation', 'reminder', 'removed', 'cancelled');
