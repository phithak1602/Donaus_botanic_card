-- 017: versioned per-station game config (game_config_versions, game_config_drafts) and the version a check-in/play used.
-- Safe to run again. Works on MariaDB 10.4+ and MySQL 8.0.16+.

CREATE TABLE IF NOT EXISTS game_config_versions (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  target            VARCHAR(16) NOT NULL,
  version_no        INT UNSIGNED NOT NULL,
  config            JSON NOT NULL,
  effective_at      DATETIME(3) NOT NULL,
  cancelled_at      DATETIME(3) NULL,
  cancelled_by      BIGINT UNSIGNED NULL,
  source_version_id BIGINT UNSIGNED NULL,
  note              VARCHAR(255) NULL,
  created_by        BIGINT UNSIGNED NULL,
  created_at        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_gcv_target_no (target, version_no),
  KEY ix_gcv_live (target, effective_at),
  KEY fk_gcv_cancelled_by (cancelled_by),
  KEY fk_gcv_source (source_version_id),
  KEY fk_gcv_created_by (created_by),
  CONSTRAINT fk_gcv_cancelled_by FOREIGN KEY (cancelled_by)      REFERENCES staff_users(id),
  CONSTRAINT fk_gcv_source       FOREIGN KEY (source_version_id) REFERENCES game_config_versions(id),
  CONSTRAINT fk_gcv_created_by   FOREIGN KEY (created_by)        REFERENCES staff_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS game_config_drafts (
  target          VARCHAR(16) NOT NULL PRIMARY KEY,
  config          JSON NOT NULL,
  base_version_no INT UNSIGNED NULL,
  revision        INT UNSIGNED NOT NULL DEFAULT 1,
  updated_by      BIGINT UNSIGNED NULL,
  updated_at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY fk_gcd_updated_by (updated_by),
  CONSTRAINT fk_gcd_updated_by FOREIGN KEY (updated_by) REFERENCES staff_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP PROCEDURE IF EXISTS bcq_mig_017;
DELIMITER //
CREATE PROCEDURE bcq_mig_017()
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'checkins' AND COLUMN_NAME = 'config_version_id') THEN
    ALTER TABLE checkins ADD COLUMN config_version_id BIGINT UNSIGNED NULL AFTER first_of_run;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'checkins' AND CONSTRAINT_NAME = 'fk_ci_gcv') THEN
    ALTER TABLE checkins ADD CONSTRAINT fk_ci_gcv FOREIGN KEY (config_version_id) REFERENCES game_config_versions(id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'plays' AND COLUMN_NAME = 'config_version_id') THEN
    ALTER TABLE plays ADD COLUMN config_version_id BIGINT UNSIGNED NULL AFTER checkin_id;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'plays' AND INDEX_NAME = 'ix_plays_gcv') THEN
    ALTER TABLE plays ADD KEY ix_plays_gcv (config_version_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'plays' AND CONSTRAINT_NAME = 'fk_play_gcv') THEN
    ALTER TABLE plays ADD CONSTRAINT fk_play_gcv FOREIGN KEY (config_version_id) REFERENCES game_config_versions(id);
  END IF;
END //
DELIMITER ;
CALL bcq_mig_017();
DROP PROCEDURE bcq_mig_017;

INSERT INTO schema_version (version) VALUES ('1.0.16');
