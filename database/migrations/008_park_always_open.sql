-- 008 · park open 24 hours (owner's request, 2026-12-07)
--   settings.park_hours gets "always_open": true → no closing check at all: buying a run works any time of day,
--   and runs / group join codes last until midnight Asia/Bangkok (the end of the play day) instead of park close.
--   open / close stay in the row, so the back office (ตั้งค่าเกม → เวลาเปิดสวน) can switch the hours back on
--   later without code: untick "เปิดสวน 24 ชั่วโมง".
-- Data only (no structure change). Safe to run again. Works on MariaDB 10.4+ and MySQL 8.0.16+.

UPDATE settings
   SET setting_value = JSON_SET(setting_value, '$.always_open', JSON_EXTRACT('true', '$')),
       note = 'always_open true = open 24 hours (runs and group codes last until midnight Bangkok); false = runs and group codes expire at close'
 WHERE setting_key = 'park_hours';

INSERT IGNORE INTO settings (setting_key, setting_value, note) VALUES
  ('park_hours', '{"open":"08:30","close":"16:30","always_open":true}',
   'always_open true = open 24 hours (runs and group codes last until midnight Bangkok); false = runs and group codes expire at close');

INSERT INTO schema_version (version) VALUES ('1.0.7');
