-- 018: the play zone allows 30 m outside the greenhouse complex instead of 50 m (owner, 2026-12-18).
--   Data only: settings.play_zone.margin_m. The GPS accuracy the phone reports is still added on top (shared/src/rules/zone.ts).
-- Safe to run again. Works on MariaDB 10.4+ and MySQL 8.0.16+.

UPDATE settings
   SET setting_value = JSON_SET(setting_value, '$.margin_m', 30)
 WHERE setting_key = 'play_zone';

INSERT INTO schema_version (version) VALUES ('1.0.17');
