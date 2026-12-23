-- 026: temporary GP boost (owner, 2026-12-23): game GP divisors hard 1.7, medium 1.7, easy 1.9, so a 9,000 GP tree
--   takes about 8 plays on hard, 10 on medium and 15 on easy. Each divisor changes only while it is still at its
--   025 default (hard 3, medium 8, easy 8); a divisor staff already changed is kept. One settings_history row records
--   the change, so the Points tab shows it; set the divisors back there when the boost ends.
-- Safe to run again. Works on MariaDB 10.4+ and MySQL 8.0.16+.

SET @bcq_boost = (
  SELECT COUNT(*) FROM settings
   WHERE setting_key = 'gp_sources'
     AND (JSON_EXTRACT(setting_value, '$.play_divisor_hard') = 3
       OR JSON_EXTRACT(setting_value, '$.play_divisor_medium') = 8
       OR JSON_EXTRACT(setting_value, '$.play_divisor_easy') = 8)
);

INSERT INTO settings_history (setting_key, old_value, new_value, updated_by, updated_at)
SELECT setting_key, setting_value, setting_value, NULL, UTC_TIMESTAMP(3)
  FROM settings
 WHERE setting_key = 'gp_sources' AND @bcq_boost > 0;
SET @bcq_history = IF(@bcq_boost > 0, LAST_INSERT_ID(), 0);

UPDATE settings
   SET setting_value = JSON_SET(setting_value, '$.play_divisor_hard', 1.7)
 WHERE setting_key = 'gp_sources' AND JSON_EXTRACT(setting_value, '$.play_divisor_hard') = 3;
UPDATE settings
   SET setting_value = JSON_SET(setting_value, '$.play_divisor_medium', 1.7)
 WHERE setting_key = 'gp_sources' AND JSON_EXTRACT(setting_value, '$.play_divisor_medium') = 8;
UPDATE settings
   SET setting_value = JSON_SET(setting_value, '$.play_divisor_easy', 1.9)
 WHERE setting_key = 'gp_sources' AND JSON_EXTRACT(setting_value, '$.play_divisor_easy') = 8;

UPDATE settings_history h
  JOIN settings s ON s.setting_key = h.setting_key
   SET h.new_value = s.setting_value
 WHERE h.id = @bcq_history;

INSERT IGNORE INTO schema_version (version) VALUES ('1.0.25');
