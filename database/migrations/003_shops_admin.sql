-- 003 · back office: shops, shop staff accounts and rewards (AdminShops, docs/08)
--   shops.code          the shop code typed on ShopLogin ("รหัสร้าน"); existing shops get 'SHOP-' + 2-digit id,
--                       so the code the shop app used until now (SHOP-03 = shop 3) keeps working.
--                       NULL is allowed (a shop inserted by plain SQL); the API then uses 'SHOP-' + LPAD(id, 2, '0').
--   shops.location_*    where the shop is ("หน้าโรงเรือน 7"), shown on the player ShopList.
--   shop_staff.role     label of the account in AdminShops (หัวหน้าร้าน / พนักงาน); no permission difference.
--   shop_staff.last_login_at
--   rewards.kind        icon of the reward tile on the player Rewards page; NULL = picked from the name.
--   rewards.image_url   uploaded picture of the reward (UPLOAD_PUBLIC_URL/rewards/...); NULL = icon.
--   rewards.updated_at
-- Works on MariaDB 10.4+ and MySQL 8.0.16+. Safe to run again: every change checks information_schema first
-- (MySQL 8 has no ADD COLUMN IF NOT EXISTS).

DROP PROCEDURE IF EXISTS bcq_mig_003;
DELIMITER //
CREATE PROCEDURE bcq_mig_003()
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'shops' AND COLUMN_NAME = 'code') THEN
    ALTER TABLE shops ADD COLUMN code VARCHAR(20) NULL COMMENT 'shop code for ShopLogin (upper case)' AFTER id;
  END IF;
  UPDATE shops SET code = CONCAT('SHOP-', LPAD(id, 2, '0')) WHERE code IS NULL;
  IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'shops' AND INDEX_NAME = 'uq_shop_code') THEN
    ALTER TABLE shops ADD UNIQUE KEY uq_shop_code (code);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'shops' AND COLUMN_NAME = 'location_th') THEN
    ALTER TABLE shops
      ADD COLUMN location_th VARCHAR(160) NULL AFTER shop_kind,
      ADD COLUMN location_en VARCHAR(160) NULL AFTER location_th,
      ADD COLUMN location_zh VARCHAR(160) NULL AFTER location_en;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'shop_staff' AND COLUMN_NAME = 'role') THEN
    ALTER TABLE shop_staff ADD COLUMN role ENUM('lead','staff') NOT NULL DEFAULT 'staff' COMMENT 'label only' AFTER display_name;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'shop_staff' AND COLUMN_NAME = 'last_login_at') THEN
    ALTER TABLE shop_staff ADD COLUMN last_login_at DATETIME(3) NULL AFTER active;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rewards' AND COLUMN_NAME = 'kind') THEN
    ALTER TABLE rewards ADD COLUMN kind ENUM('wallpaper','drink','discount','seeds','card','gift') NULL COMMENT 'tile icon; NULL = from the name' AFTER stock;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rewards' AND COLUMN_NAME = 'image_url') THEN
    ALTER TABLE rewards ADD COLUMN image_url VARCHAR(255) NULL AFTER kind;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rewards' AND COLUMN_NAME = 'updated_at') THEN
    ALTER TABLE rewards ADD COLUMN updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) AFTER sort_order;
  END IF;
END //
DELIMITER ;

CALL bcq_mig_003();
DROP PROCEDURE bcq_mig_003;

INSERT IGNORE INTO schema_version (version) VALUES ('1.0.2');
