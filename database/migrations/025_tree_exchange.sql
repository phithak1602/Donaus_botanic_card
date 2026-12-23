-- 025: trees for GP (owner, 2026-12-23): a GP price per day, a tree QR a player shows at the pickup point, and the
--   settings that switch it on. tree_days holds one row per day with its quota, the price of that day and how many
--   trees were given; redemptions.tree_day marks the day a tree QR was issued for.
--   Data: settings.tree_exchange, three play divisors in gp_sources (only where absent) and one reward of kind 'tree'.
-- Safe to run again. Works on MariaDB 10.4+ and MySQL 8.0.16+.

CREATE TABLE IF NOT EXISTS tree_days (
  day        DATE NOT NULL PRIMARY KEY,
  quota      INT NOT NULL,
  price_gp   INT NOT NULL,
  given      INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP PROCEDURE IF EXISTS bcq_mig_025;
DELIMITER //
CREATE PROCEDURE bcq_mig_025()
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'redemptions' AND COLUMN_NAME = 'tree_day') THEN
    ALTER TABLE redemptions ADD COLUMN tree_day DATE NULL AFTER file_url;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'redemptions' AND INDEX_NAME = 'ix_redeem_tree_day') THEN
    ALTER TABLE redemptions ADD KEY ix_redeem_tree_day (tree_day, status);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rewards' AND COLUMN_NAME = 'kind' AND COLUMN_TYPE LIKE '%''tree''%') THEN
    ALTER TABLE rewards MODIFY kind ENUM('wallpaper','drink','discount','seeds','card','gift','tree') NULL COMMENT 'tile icon; NULL = from the name';
  END IF;
END //
DELIMITER ;
CALL bcq_mig_025();
DROP PROCEDURE bcq_mig_025;

INSERT IGNORE INTO settings (setting_key, setting_value, note) VALUES
('tree_exchange', '{"enabled":false,"start_date":null,"total":100,"first_day":20,"per_day":10,"start_price":9000,"min_price":9000,"max_price":12000,"step_percent":10,"per_phone_per_day":1,"pickup":{"th":"","en":"","zh":""},"qr_minutes":15,"open_claim":true}',
 'แลกต้นไม้ด้วย GP: enabled เปิดปิดโครงการ, start_date วันแรก, total จำนวนต้นทั้งหมด, first_day และ per_day โควตาวันแรกและวันต่อไป, ราคา GP เริ่มต้นและช่วงต่ำสุดสูงสุด, step_percent ขึ้นลงต่อวัน, qr_minutes อายุ QR หลังกดแลก, open_claim ให้คนสแกนยืนยันรับต้นไม้เองได้');

UPDATE settings
   SET setting_value = JSON_SET(setting_value, '$.play_divisor_hard', 3)
 WHERE setting_key = 'gp_sources' AND JSON_EXTRACT(setting_value, '$.play_divisor_hard') IS NULL;
UPDATE settings
   SET setting_value = JSON_SET(setting_value, '$.play_divisor_medium', 8)
 WHERE setting_key = 'gp_sources' AND JSON_EXTRACT(setting_value, '$.play_divisor_medium') IS NULL;
UPDATE settings
   SET setting_value = JSON_SET(setting_value, '$.play_divisor_easy', 8)
 WHERE setting_key = 'gp_sources' AND JSON_EXTRACT(setting_value, '$.play_divisor_easy') IS NULL;

INSERT INTO rewards (name_th, name_en, name_zh, cost_gp, stock, kind, active, sort_order)
SELECT 'ต้นไม้', 'A tree', '一棵树苗', 9000, NULL, 'tree', 1, 7
  FROM DUAL
 WHERE NOT EXISTS (SELECT 1 FROM rewards WHERE kind = 'tree');

INSERT IGNORE INTO schema_version (version) VALUES ('1.0.24');
