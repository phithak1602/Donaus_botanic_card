-- 019: the review a player answers after a run (owner, 2026-12-18): stars 1-5, favourite station, an optional comment.
--   One row per run, kept 180 days (job sweep-run-reviews). Answering pays gp_sources.review GP once (gp_ledger reason 'review').
-- Safe to run again. Works on MariaDB 10.4+ and MySQL 8.0.16+.

CREATE TABLE IF NOT EXISTS run_reviews (
  run_id          BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  user_id         BIGINT UNSIGNED NOT NULL,
  stars           TINYINT UNSIGNED NOT NULL,
  fav_station_id  TINYINT UNSIGNED NULL,
  comment         VARCHAR(500) NULL COMMENT 'phone-like numbers masked on write',
  created_at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_reviews_created (created_at),
  KEY ix_reviews_user (user_id),
  CONSTRAINT fk_review_run  FOREIGN KEY (run_id)  REFERENCES runs(id),
  CONSTRAINT fk_review_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT ck_review_stars CHECK (stars BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE gp_ledger
  MODIFY reason ENUM('checkin','play','explore','quiz','scan','complete_bonus','set_bonus','perfect_bonus',
                     'duel','redeem','refund_redeem','staff_adjust','expire','review') NOT NULL;

UPDATE settings
   SET setting_value = JSON_SET(setting_value, '$.review', 20)
 WHERE setting_key = 'gp_sources' AND JSON_EXTRACT(setting_value, '$.review') IS NULL;

INSERT INTO schema_version (version) VALUES ('1.0.18');
