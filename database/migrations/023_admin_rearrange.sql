-- 023: the rearranged back office (owner, 2026-12-21): a player is told once that staff changed the name, wallpaper
--   rewards carry a file (a redemption keeps the one it was redeemed with), a reward can be deleted and keep its history,
--   the texts of a station game can be edited by staff, and the date-range pages get their indexes.
-- Safe to run again. Works on MariaDB 10.4+ and MySQL 8.0.16+.

CREATE TABLE IF NOT EXISTS station_intro (
  station_id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  content    JSON NOT NULL,
  revision   INT UNSIGNED NOT NULL,
  updated_by BIGINT UNSIGNED NULL,
  updated_at DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP PROCEDURE IF EXISTS bcq_mig_023;
DELIMITER //
CREATE PROCEDURE bcq_mig_023()
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'rename_notice_at') THEN
    ALTER TABLE users ADD COLUMN rename_notice_at DATETIME(3) NULL AFTER prefs;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rewards' AND COLUMN_NAME = 'file_url') THEN
    ALTER TABLE rewards ADD COLUMN file_url VARCHAR(255) NULL AFTER image_url;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rewards' AND COLUMN_NAME = 'deleted_at') THEN
    ALTER TABLE rewards ADD COLUMN deleted_at DATETIME(3) NULL AFTER updated_at;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'redemptions' AND COLUMN_NAME = 'file_url') THEN
    ALTER TABLE redemptions ADD COLUMN file_url VARCHAR(255) NULL AFTER reward_id;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'checkins' AND INDEX_NAME = 'ix_checkins_created') THEN
    ALTER TABLE checkins ADD KEY ix_checkins_created (created_at);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'plays' AND INDEX_NAME = 'ix_plays_day') THEN
    ALTER TABLE plays ADD KEY ix_plays_day (play_date, station_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'redemptions' AND INDEX_NAME = 'ix_redeem_status') THEN
    ALTER TABLE redemptions ADD KEY ix_redeem_status (status, redeemed_at);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_log' AND INDEX_NAME = 'ix_audit_action') THEN
    ALTER TABLE audit_log ADD KEY ix_audit_action (action);
  END IF;
END //
DELIMITER ;
CALL bcq_mig_023();
DROP PROCEDURE bcq_mig_023;

UPDATE rewards SET kind = 'wallpaper' WHERE kind IS NULL AND name_th LIKE 'วอลเปเปอร์%';

INSERT IGNORE INTO schema_version (version) VALUES ('1.0.22');
