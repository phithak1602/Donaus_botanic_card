-- Botanic Card Quest · database schema
-- Works on MariaDB 10.4+ (XAMPP) and MySQL 8.0.16+ (server).
-- Import order: schema.sql, then seed.sql.
-- Structure version 1.0.6: migrations 002-007 are folded in (seed.sql records 1.0.1-1.0.7 in schema_version;
-- 008 / 1.0.7 changes data only: park_hours.always_open, in seed.sql).
-- 015 / 1.0.14 adds 'free' to orders.method (folded in below); its settings rows are in seed.sql.
-- 016 / 1.0.15 adds phone_pins (folded in below): sign-in with phone + PIN replaces SMS OTP.
-- 017 / 1.0.16 adds game_config_versions, game_config_drafts and config_version_id on checkins/plays (folded in below).
-- 018 / 1.0.17 changes data only: play_zone.margin_m 50 → 30, in seed.sql.
-- 023 / 1.0.22 adds station_intro, users.rename_notice_at, rewards.file_url / deleted_at, redemptions.file_url and three
-- date indexes (folded in below); its rewards.kind back-fill is in seed.sql.
-- A database already in use is never re-imported: it gets database/migrations/ (tools/apply-migrations.sh).
-- All DATETIME values are stored in UTC. The app converts to Asia/Bangkok for display and "today" rules.
-- Text the player sees in several languages is stored in *_th / *_en / *_zh columns, or as JSON {"th": "", "en": "", "zh": ""}.

SET NAMES utf8mb4;
SET time_zone = '+00:00';
SET FOREIGN_KEY_CHECKS = 0;

-- Create the database first (utf8mb4 / utf8mb4_unicode_ci), select it, then import this file.

-- ---------------------------------------------------------------- settings and staff

CREATE TABLE settings (
  setting_key   VARCHAR(80)  NOT NULL PRIMARY KEY,
  setting_value JSON         NOT NULL,
  note          VARCHAR(255) NULL,
  updated_by    BIGINT UNSIGNED NULL,
  updated_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE settings_history (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  setting_key VARCHAR(80) NOT NULL,
  old_value   JSON NULL,
  new_value   JSON NOT NULL,
  updated_by  BIGINT UNSIGNED NULL,
  updated_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_settings_history_key (setting_key, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE game_config_versions (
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

CREATE TABLE game_config_drafts (
  target          VARCHAR(16) NOT NULL PRIMARY KEY,
  config          JSON NOT NULL,
  base_version_no INT UNSIGNED NULL,
  revision        INT UNSIGNED NOT NULL DEFAULT 1,
  updated_by      BIGINT UNSIGNED NULL,
  updated_at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY fk_gcd_updated_by (updated_by),
  CONSTRAINT fk_gcd_updated_by FOREIGN KEY (updated_by) REFERENCES staff_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE staff_users (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  display_name  VARCHAR(100) NOT NULL,
  login         VARCHAR(60)  NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role          ENUM('admin','staff') NOT NULL DEFAULT 'staff',
  active        TINYINT(1) NOT NULL DEFAULT 1,
  last_login_at DATETIME(3) NULL,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_staff_login (login)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE audit_log (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  actor_type  ENUM('staff','shop_staff','player','system') NOT NULL,
  actor_id    BIGINT UNSIGNED NULL,
  action      VARCHAR(60)  NOT NULL,
  target      VARCHAR(120) NULL,
  payload     JSON NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_audit_time (created_at),
  KEY ix_audit_target (target),
  KEY ix_audit_action (action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- players and sign-in

CREATE TABLE users (
  id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  nickname            VARCHAR(40) NOT NULL,
  nickname_status     ENUM('ok','reported','replaced') NOT NULL DEFAULT 'ok',
  phone               VARCHAR(20) NOT NULL,
  phone_verified_at   DATETIME(3) NULL,
  age_group           ENUM('adult','under15') NOT NULL,
  guardian_consent_at DATETIME(3) NULL,
  consent_at          DATETIME(3) NOT NULL,
  locale              ENUM('th','en','zh') NOT NULL DEFAULT 'th',
  prefs               JSON NULL COMMENT 'text_size, high_contrast, reduce_motion, sun_mode, family_mode, sound, vibration',
  rename_notice_at    DATETIME(3) NULL COMMENT 'staff changed the nickname; NULL once the player has seen the notice',
  created_at          DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  deleted_at          DATETIME(3) NULL,
  KEY ix_users_phone (phone) COMMENT 'not unique: children under 15 may use a parent''s number (max per number in settings.max_players_per_phone)'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE otp_codes (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  phone       VARCHAR(20)  NOT NULL,
  code_hash   VARCHAR(255) NOT NULL,
  attempts    TINYINT UNSIGNED NOT NULL DEFAULT 0,
  expires_at  DATETIME(3) NOT NULL,
  used_at     DATETIME(3) NULL,
  request_ip  VARCHAR(45) NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_otp_phone (phone, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- PIN of a phone (shared by every player on it). Only bcrypt hashes; temp code = staff reset at the counter.
CREATE TABLE phone_pins (
  phone            VARCHAR(20)  NOT NULL PRIMARY KEY,
  pin_hash         VARCHAR(255) NULL,
  failed_attempts  TINYINT UNSIGNED NOT NULL DEFAULT 0,
  first_failed_at  DATETIME(3) NULL,
  locked_until     DATETIME(3) NULL,
  temp_code_hash   VARCHAR(255) NULL,
  temp_expires_at  DATETIME(3) NULL,
  updated_at       DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- game content

CREATE TABLE seasons (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name_th    VARCHAR(100) NOT NULL,
  name_en    VARCHAR(100) NULL,
  name_zh    VARCHAR(100) NULL,
  starts_at  DATETIME(3) NOT NULL,
  ends_at    DATETIME(3) NOT NULL,
  status     ENUM('draft','live','ended') NOT NULL DEFAULT 'draft',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE plants (
  id            INT UNSIGNED NOT NULL PRIMARY KEY COMMENT 'number from the plant list in GDD v0.2 (1-25), 26 = station 5 placeholder',
  name_th       VARCHAR(120) NOT NULL,
  name_en       VARCHAR(120) NULL,
  name_zh       VARCHAR(120) NULL,
  scientific    VARCHAR(160) NOT NULL,
  family        VARCHAR(80)  NULL,
  status_iucn   VARCHAR(30)  NULL,
  cites         VARCHAR(30)  NULL,
  element       ENUM('forest','water','dry') NULL COMMENT 'duel habitat; NULL = not used in duels',
  default_role  ENUM('hero','explorer','knowledge','heritage','secret') NOT NULL,
  location_th   VARCHAR(160) NULL,
  location_en   VARCHAR(160) NULL,
  location_zh   VARCHAR(160) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE stations (
  id              TINYINT UNSIGNED NOT NULL PRIMARY KEY COMMENT '1-10 = greenhouse number',
  house_name_th   VARCHAR(120) NOT NULL,
  house_name_en   VARCHAR(120) NULL,
  house_name_zh   VARCHAR(120) NULL,
  lat             DECIMAL(9,6) NULL,
  lng             DECIMAL(9,6) NULL,
  game_type       VARCHAR(40) NOT NULL,
  fallback_game   VARCHAR(40) NOT NULL,
  force_fallback  TINYINT(1) NOT NULL DEFAULT 0,
  plant_change    ENUM('staff','needs_art','fixed') NOT NULL COMMENT 'GDD v0.3 section 8',
  active          TINYINT(1) NOT NULL DEFAULT 1,
  closed_reason   VARCHAR(160) NULL,
  qr_secret       VARCHAR(128) NOT NULL COMMENT 'HMAC key for the daily QR code; generate per install',
  updated_at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Texts of a station's game that staff changed (migration 023). No row = the built-in texts of the app.
CREATE TABLE station_intro (
  station_id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  content    JSON NOT NULL,
  revision   INT UNSIGNED NOT NULL,
  updated_by BIGINT UNSIGNED NULL,
  updated_at DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE explore_spots (
  id        INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  plant_id  INT UNSIGNED NOT NULL,
  code      VARCHAR(4) NOT NULL COMMENT 'E1-E3',
  lat       DECIMAL(9,6) NULL,
  lng       DECIMAL(9,6) NULL,
  radius_m  SMALLINT UNSIGNED NOT NULL DEFAULT 25,
  active    TINYINT(1) NOT NULL DEFAULT 1,
  CONSTRAINT fk_spot_plant FOREIGN KEY (plant_id) REFERENCES plants(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE card_templates (
  id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  season_id           BIGINT UNSIGNED NOT NULL,
  plant_id            INT UNSIGNED NOT NULL,
  station_id          TINYINT UNSIGNED NULL,
  kind                ENUM('hero','explorer','knowledge','heritage','secret') NOT NULL,
  card_no             VARCHAR(10) NOT NULL COMMENT 'No.07/10 or E1/03',
  art_url             VARCHAR(255) NULL,
  game_assets         JSON NULL COMMENT 'images the station game needs, keyed by slot',
  content             JSON NULL COMMENT '{"th":{"front_fact","traits","significance","did_you_know"},"en":{...},"zh":{...}}',
  station_facts       JSON NULL COMMENT '{"th":[3 lines],"en":[...],"zh":[...]}',
  quiz                JSON NULL COMMENT '{"th":{"q","choices":[...]},"en":{...},"zh":{...},"answer":0}',
  host_mascot         ENUM('pruk','chompu','kulab','cattleya','bua') NULL,
  mascot_lines        JSON NULL,
  -- review_status / review_note / translation_reviewer / approved_by: migration 007 (card review workflow)
  review_status       ENUM('draft','review','approved','returned') NOT NULL DEFAULT 'draft',
  botanist_reviewer   VARCHAR(100) NULL,
  review_note         VARCHAR(500) NULL,
  translation_reviewer VARCHAR(100) NULL,
  approved_at         DATETIME(3) NULL,
  approved_by         BIGINT UNSIGNED NULL COMMENT 'staff_users.id',
  translation_status  JSON NULL COMMENT '{"en":"pending|done|checked","zh":"..."}',
  publish_at          DATETIME(3) NULL,
  updated_at          DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_template (season_id, plant_id, kind),
  CONSTRAINT fk_tpl_season  FOREIGN KEY (season_id)  REFERENCES seasons(id),
  CONSTRAINT fk_tpl_plant   FOREIGN KEY (plant_id)   REFERENCES plants(id),
  CONSTRAINT fk_tpl_station FOREIGN KEY (station_id) REFERENCES stations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE season_stations (
  season_id         BIGINT UNSIGNED NOT NULL,
  station_id        TINYINT UNSIGNED NOT NULL,
  plant_id          INT UNSIGNED NOT NULL,
  card_template_id  BIGINT UNSIGNED NULL,
  host_mascot       ENUM('pruk','chompu','kulab','cattleya','bua') NOT NULL,
  PRIMARY KEY (season_id, station_id),
  CONSTRAINT fk_ss_season  FOREIGN KEY (season_id)  REFERENCES seasons(id),
  CONSTRAINT fk_ss_station FOREIGN KEY (station_id) REFERENCES stations(id),
  CONSTRAINT fk_ss_plant   FOREIGN KEY (plant_id)   REFERENCES plants(id),
  CONSTRAINT fk_ss_tpl     FOREIGN KEY (card_template_id) REFERENCES card_templates(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- buying, groups, runs

CREATE TABLE orders (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_code      VARCHAR(20) NOT NULL COMMENT 'shown on receipts',
  buyer_user_id   BIGINT UNSIGNED NOT NULL,
  kind            ENUM('solo','team','school') NOT NULL,
  age_price       ENUM('adult','child','group') NOT NULL,
  play_mode       ENUM('easy','medium','hard') NOT NULL,
  seats           SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  price_each      DECIMAL(10,2) NOT NULL,
  amount          DECIMAL(10,2) NOT NULL,
  method          ENUM('promptpay','card','invoice','free') NOT NULL COMMENT 'free = settings.payment.free_play (migration 015)',
  gateway_ref     VARCHAR(100) NULL,
  status          ENUM('pending','paid','invoiced','failed','refunded','partially_refunded') NOT NULL DEFAULT 'pending',
  invoice         JSON NULL COMMENT 'org name, tax id, email, due date',
  refunded_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  paid_at         DATETIME(3) NULL,
  refunded_at     DATETIME(3) NULL,
  created_at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_order_code (order_code),
  KEY ix_orders_buyer (buyer_user_id),
  KEY ix_orders_status (status, created_at),
  CONSTRAINT fk_order_buyer FOREIGN KEY (buyer_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE payment_events (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id    BIGINT UNSIGNED NULL,
  provider    VARCHAR(40) NOT NULL,
  event_type  VARCHAR(60) NOT NULL,
  payload     JSON NOT NULL,
  received_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_payment_order (order_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per refund made in AdminFinance (migration 006): full (all runs of the order) or by unused group seats.
-- The GP taken back is in gp_ledger (reason 'staff_adjust', ref_type 'refund', ref_id = this id).
CREATE TABLE order_refunds (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id     BIGINT UNSIGNED NOT NULL,
  kind         ENUM('full','seats') NOT NULL,
  seats        SMALLINT UNSIGNED NOT NULL COMMENT 'seats refunded (full = every seat of the order)',
  amount       DECIMAL(10,2) NOT NULL,
  reason       VARCHAR(255) NOT NULL,
  outage       TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = system outage (refund allowed after the first check-in)',
  runs         JSON NULL COMMENT 'ids of the runs set to refunded',
  gp_reversed  INT NOT NULL DEFAULT 0 COMMENT 'GP taken back (negative ledger total)',
  provider     VARCHAR(40) NOT NULL COMMENT 'mock | http | invoice (no money moved)',
  refund_ref   VARCHAR(100) NULL COMMENT 'gateway refund id',
  staff_id     BIGINT UNSIGNED NOT NULL COMMENT 'staff_users.id (no FK, like gp_ledger.staff_id)',
  created_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_refund_order (order_id),
  KEY ix_refund_time (created_at),
  CONSTRAINT fk_refund_order FOREIGN KEY (order_id) REFERENCES orders(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE player_groups (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id       BIGINT UNSIGNED NOT NULL,
  kind           ENUM('team','school') NOT NULL,
  group_name     VARCHAR(100) NOT NULL,
  school_name    VARCHAR(160) NULL,
  name_status    ENUM('ok','reported','replaced') NOT NULL DEFAULT 'ok',  -- migration 002: a reported name is hidden until staff review it
  owner_user_id  BIGINT UNSIGNED NOT NULL,
  seats          SMALLINT UNSIGNED NOT NULL,
  join_code      CHAR(6) NOT NULL,
  play_mode      ENUM('easy','medium','hard') NOT NULL,
  expires_at     DATETIME(3) NOT NULL,
  created_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_group_code (join_code),
  CONSTRAINT fk_group_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_group_owner FOREIGN KEY (owner_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE runs (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id      BIGINT UNSIGNED NOT NULL,
  order_id     BIGINT UNSIGNED NOT NULL,
  group_id     BIGINT UNSIGNED NULL,
  season_id    BIGINT UNSIGNED NOT NULL,
  play_mode    ENUM('easy','medium','hard') NOT NULL,
  play_date    DATE NOT NULL COMMENT 'Bangkok date of purchase, for the daily leaderboard',
  started_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  completed_at DATETIME(3) NULL COMMENT 'when the 10th station was passed',
  run_score    INT UNSIGNED NOT NULL DEFAULT 0,
  valid_until  DATETIME(3) NOT NULL COMMENT 'park closing time of play_date',
  status       ENUM('active','completed','expired','refunded') NOT NULL DEFAULT 'active',
  KEY ix_runs_user (user_id, status),
  KEY ix_runs_date (play_date),
  CONSTRAINT fk_run_user   FOREIGN KEY (user_id)   REFERENCES users(id),
  CONSTRAINT fk_run_order  FOREIGN KEY (order_id)  REFERENCES orders(id),
  CONSTRAINT fk_run_group  FOREIGN KEY (group_id)  REFERENCES player_groups(id),
  CONSTRAINT fk_run_season FOREIGN KEY (season_id) REFERENCES seasons(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE group_members (
  group_id   BIGINT UNSIGNED NOT NULL,
  user_id    BIGINT UNSIGNED NOT NULL,
  run_id     BIGINT UNSIGNED NULL,
  is_host    TINYINT(1) NOT NULL DEFAULT 0,
  plays      TINYINT(1) NOT NULL DEFAULT 1 COMMENT '0 = host who does not play, not counted in the average',
  joined_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (group_id, user_id),
  CONSTRAINT fk_gm_group FOREIGN KEY (group_id) REFERENCES player_groups(id),
  CONSTRAINT fk_gm_user  FOREIGN KEY (user_id)  REFERENCES users(id),
  CONSTRAINT fk_gm_run   FOREIGN KEY (run_id)   REFERENCES runs(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- playing and cards

CREATE TABLE checkins (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id       BIGINT UNSIGNED NOT NULL,
  run_id        BIGINT UNSIGNED NOT NULL,
  station_id    TINYINT UNSIGNED NOT NULL,
  token         CHAR(43) NOT NULL COMMENT 'random, base64url',
  expires_at    DATETIME(3) NOT NULL COMMENT 'created_at + 30 minutes',
  first_of_run  TINYINT(1) NOT NULL DEFAULT 0,
  config_version_id BIGINT UNSIGNED NULL,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_checkin_token (token),
  KEY ix_checkin_run (run_id, station_id),
  KEY ix_checkins_created (created_at),
  CONSTRAINT fk_ci_user    FOREIGN KEY (user_id)    REFERENCES users(id),
  CONSTRAINT fk_ci_run     FOREIGN KEY (run_id)     REFERENCES runs(id),
  CONSTRAINT fk_ci_station FOREIGN KEY (station_id) REFERENCES stations(id),
  CONSTRAINT fk_ci_gcv     FOREIGN KEY (config_version_id) REFERENCES game_config_versions(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE plays (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id        BIGINT UNSIGNED NOT NULL,
  run_id         BIGINT UNSIGNED NOT NULL,
  station_id     TINYINT UNSIGNED NULL COMMENT 'NULL for explorer plays',
  spot_id        INT UNSIGNED NULL COMMENT 'explorer spot',
  checkin_id     BIGINT UNSIGNED NULL,
  config_version_id BIGINT UNSIGNED NULL,
  game_type      VARCHAR(40) NOT NULL,
  is_fallback    TINYINT(1) NOT NULL DEFAULT 0,
  play_mode      ENUM('easy','medium','hard') NOT NULL,
  play_date      DATE NOT NULL COMMENT 'Bangkok date, for the 3-plays-per-day rule',
  attempt_no     TINYINT UNSIGNED NOT NULL,
  raw_score      DECIMAL(12,2) NOT NULL,
  step           TINYINT UNSIGNED NOT NULL,
  atk            SMALLINT UNSIGNED NULL COMMENT 'NULL for station 6 (heritage card)',
  tier           ENUM('seedling','common','rare','epic','legend','heritage') NOT NULL,
  gp_awarded     INT NOT NULL DEFAULT 0,
  duration_ms    INT UNSIGNED NOT NULL,
  events_digest  JSON NULL,
  client_started_at DATETIME(3) NULL,
  flagged        TINYINT(1) NOT NULL DEFAULT 0,
  flag_reason    VARCHAR(160) NULL,
  review_status  ENUM('none','pending','confirmed','voided') NOT NULL DEFAULT 'none',
  reviewed_by    BIGINT UNSIGNED NULL,
  reviewed_at    DATETIME(3) NULL,
  created_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_plays_daily (user_id, station_id, play_date),
  KEY ix_plays_run (run_id),
  KEY ix_plays_day (play_date, station_id),
  KEY ix_plays_review (review_status),
  KEY ix_plays_gcv (config_version_id),
  CONSTRAINT fk_play_user    FOREIGN KEY (user_id)    REFERENCES users(id),
  CONSTRAINT fk_play_run     FOREIGN KEY (run_id)     REFERENCES runs(id),
  CONSTRAINT fk_play_station FOREIGN KEY (station_id) REFERENCES stations(id),
  CONSTRAINT fk_play_spot    FOREIGN KEY (spot_id)    REFERENCES explore_spots(id),
  CONSTRAINT fk_play_checkin FOREIGN KEY (checkin_id) REFERENCES checkins(id),
  CONSTRAINT fk_play_gcv     FOREIGN KEY (config_version_id) REFERENCES game_config_versions(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE user_cards (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id       BIGINT UNSIGNED NOT NULL,
  template_id   BIGINT UNSIGNED NOT NULL,
  season_id     BIGINT UNSIGNED NOT NULL,
  best_step     TINYINT UNSIGNED NULL,
  atk           SMALLINT UNSIGNED NULL,
  tier          ENUM('seedling','common','rare','epic','legend','heritage') NULL,
  serial        VARCHAR(24) NOT NULL COMMENT 'e.g. BCQ27-07-000123',
  best_play_id  BIGINT UNSIGNED NULL,
  run_id        BIGINT UNSIGNED NULL COMMENT 'run of the best play',
  earned_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  upgraded_at   DATETIME(3) NULL,
  UNIQUE KEY uq_user_card (user_id, template_id),
  UNIQUE KEY uq_card_serial (serial),
  CONSTRAINT fk_uc_user   FOREIGN KEY (user_id)      REFERENCES users(id),
  CONSTRAINT fk_uc_tpl    FOREIGN KEY (template_id)  REFERENCES card_templates(id),
  CONSTRAINT fk_uc_season FOREIGN KEY (season_id)    REFERENCES seasons(id),
  CONSTRAINT fk_uc_play   FOREIGN KEY (best_play_id) REFERENCES plays(id),
  CONSTRAINT fk_uc_run    FOREIGN KEY (run_id)       REFERENCES runs(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE quiz_answers (
  user_id      BIGINT UNSIGNED NOT NULL,
  template_id  BIGINT UNSIGNED NOT NULL,
  choice       TINYINT UNSIGNED NOT NULL,
  correct      TINYINT(1) NOT NULL,
  answered_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, template_id),
  CONSTRAINT fk_qa_user FOREIGN KEY (user_id)     REFERENCES users(id),
  CONSTRAINT fk_qa_tpl  FOREIGN KEY (template_id) REFERENCES card_templates(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE sign_scans (
  user_id     BIGINT UNSIGNED NOT NULL,
  plant_id    INT UNSIGNED NOT NULL,
  season_id   BIGINT UNSIGNED NOT NULL,
  scanned_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, plant_id, season_id),
  CONSTRAINT fk_ss_user2   FOREIGN KEY (user_id)   REFERENCES users(id),
  CONSTRAINT fk_ss_plant2  FOREIGN KEY (plant_id)  REFERENCES plants(id),
  CONSTRAINT fk_ss_season2 FOREIGN KEY (season_id) REFERENCES seasons(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- GP, shops, redemptions

CREATE TABLE gp_ledger (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id     BIGINT UNSIGNED NOT NULL,
  delta       INT NOT NULL,
  reason      ENUM('checkin','play','explore','quiz','scan','complete_bonus','set_bonus','perfect_bonus',
                   'duel','redeem','refund_redeem','staff_adjust','expire','review') NOT NULL,
  ref_type    VARCHAR(30) NULL,
  ref_id      BIGINT UNSIGNED NULL,
  season_id   BIGINT UNSIGNED NULL COMMENT 'season the points belong to (expiry)',
  staff_id    BIGINT UNSIGNED NULL,
  note        VARCHAR(255) NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_ledger_user (user_id, created_at),
  KEY ix_ledger_reason (reason, created_at),
  CONSTRAINT fk_ledger_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='never UPDATE or DELETE; balance = SUM(delta)';

-- migration 019: the review after a run (one per run, 180 days, job sweep-run-reviews)
CREATE TABLE run_reviews (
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

CREATE TABLE shops (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  -- code / location_*: migration 003. code NULL = the API uses 'SHOP-' + 2-digit id.
  code       VARCHAR(20) NULL COMMENT 'shop code for ShopLogin (upper case)',
  name_th    VARCHAR(120) NOT NULL,
  name_en    VARCHAR(120) NULL,
  name_zh    VARCHAR(120) NULL,
  shop_kind  ENUM('drink','food','souvenir','plants','other') NOT NULL,
  location_th VARCHAR(160) NULL,
  location_en VARCHAR(160) NULL,
  location_zh VARCHAR(160) NULL,
  active     TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_shop_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE shop_staff (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  shop_id       BIGINT UNSIGNED NOT NULL,
  display_name  VARCHAR(100) NOT NULL,
  role          ENUM('lead','staff') NOT NULL DEFAULT 'staff' COMMENT 'label only',
  login         VARCHAR(60)  NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  active        TINYINT(1) NOT NULL DEFAULT 1,
  last_login_at DATETIME(3) NULL,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_shop_staff_login (login),
  CONSTRAINT fk_shop_staff_shop FOREIGN KEY (shop_id) REFERENCES shops(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE rewards (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name_th    VARCHAR(160) NOT NULL,
  name_en    VARCHAR(160) NULL,
  name_zh    VARCHAR(160) NULL,
  cost_gp    INT UNSIGNED NOT NULL,
  stock      INT UNSIGNED NULL COMMENT 'NULL = unlimited',
  kind       ENUM('wallpaper','drink','discount','seeds','card','gift','tree') NULL COMMENT 'tile icon; NULL = from the name',
  image_url  VARCHAR(255) NULL,
  file_url   VARCHAR(255) NULL COMMENT 'picture the player saves (kind wallpaper)',
  active     TINYINT(1) NOT NULL DEFAULT 1,
  sort_order SMALLINT NOT NULL DEFAULT 0,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  deleted_at DATETIME(3) NULL COMMENT 'hidden for good, history kept'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE redemptions (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id         BIGINT UNSIGNED NOT NULL,
  kind            ENUM('discount','item') NOT NULL,
  reward_id       BIGINT UNSIGNED NULL,
  file_url        VARCHAR(255) NULL COMMENT 'the wallpaper file at redeem time',
  tree_day        DATE NULL COMMENT 'the day a tree QR was issued for (migration 025)',
  gp_used         INT UNSIGNED NOT NULL,
  discount_baht   DECIMAL(10,2) NULL,
  bill_amount     DECIMAL(10,2) NULL,
  rate_at_redeem  JSON NOT NULL COMMENT 'gp_per_baht, min_gp, max_bill_pct at issue time',
  token           CHAR(43) NOT NULL,
  expires_at      DATETIME(3) NOT NULL COMMENT 'created_at + 5 minutes',
  status          ENUM('issued','redeemed','expired','cancelled') NOT NULL DEFAULT 'issued',
  shop_id         BIGINT UNSIGNED NULL,
  shop_staff_id   BIGINT UNSIGNED NULL,
  redeemed_at     DATETIME(3) NULL,
  created_at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_redeem_token (token),
  KEY ix_redeem_user (user_id, created_at),
  KEY ix_redeem_shop (shop_id, redeemed_at),
  KEY ix_redeem_status (status, redeemed_at),
  KEY ix_redeem_tree_day (tree_day, status),
  CONSTRAINT fk_red_user   FOREIGN KEY (user_id)       REFERENCES users(id),
  CONSTRAINT fk_red_reward FOREIGN KEY (reward_id)     REFERENCES rewards(id),
  CONSTRAINT fk_red_shop   FOREIGN KEY (shop_id)       REFERENCES shops(id),
  CONSTRAINT fk_red_staff  FOREIGN KEY (shop_staff_id) REFERENCES shop_staff(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tree_days (
  day        DATE NOT NULL PRIMARY KEY,
  quota      INT NOT NULL,
  price_gp   INT NOT NULL,
  given      INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- duels

CREATE TABLE decks (
  user_id    BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  card_ids   JSON NOT NULL COMMENT 'array of 5 user_cards ids; null = borrowed seedling (ATK 300)',
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_deck_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE matches (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  match_mode     ENUM('friend','random','bot') NOT NULL,
  room_code      CHAR(4) NULL,
  bot_level      ENUM('easy','medium','hard') NULL,
  p1_user_id     BIGINT UNSIGNED NOT NULL,
  p2_user_id     BIGINT UNSIGNED NULL COMMENT 'NULL for bot matches',
  p1_deck        JSON NOT NULL,
  p2_deck        JSON NOT NULL,
  habitat_bonus  TINYINT(1) NOT NULL DEFAULT 1,
  winner_user_id BIGINT UNSIGNED NULL,
  winner_side    ENUM('p1','p2','none') NULL,
  score          VARCHAR(7) NULL COMMENT 'e.g. 3-1',
  status         ENUM('waiting','playing','finished','abandoned') NOT NULL DEFAULT 'waiting',
  gp_awarded     TINYINT UNSIGNED NOT NULL DEFAULT 0,
  started_at     DATETIME(3) NULL,
  ended_at       DATETIME(3) NULL,
  created_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_match_p1 (p1_user_id, created_at),
  KEY ix_match_p2 (p2_user_id, created_at),
  KEY ix_match_board (status, match_mode, ended_at),
  CONSTRAINT fk_match_p1 FOREIGN KEY (p1_user_id) REFERENCES users(id),
  CONSTRAINT fk_match_p2 FOREIGN KEY (p2_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE match_turns (
  match_id      BIGINT UNSIGNED NOT NULL,
  turn_no       TINYINT UNSIGNED NOT NULL COMMENT '1-5, 6 = tiebreak',
  p1_card       BIGINT UNSIGNED NULL,
  p2_card       BIGINT UNSIGNED NULL,
  p1_atk_final  SMALLINT UNSIGNED NOT NULL,
  p2_atk_final  SMALLINT UNSIGNED NOT NULL,
  p1_random     TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'picked by the server after timeout',
  p2_random     TINYINT(1) NOT NULL DEFAULT 0,
  result        ENUM('p1','p2','draw') NOT NULL,
  revealed_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (match_id, turn_no),
  CONSTRAINT fk_turn_match FOREIGN KEY (match_id) REFERENCES matches(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- leaderboard and moderation

CREATE TABLE leaderboard_entries (
  board_kind    ENUM('solo','team','school') NOT NULL,
  entity_id     BIGINT UNSIGNED NOT NULL COMMENT 'runs.id for solo, player_groups.id for groups',
  user_id       BIGINT UNSIGNED NULL COMMENT 'solo only: one best run per player per period is picked at query time',
  display_name  VARCHAR(160) NOT NULL,
  score         INT UNSIGNED NOT NULL,
  play_mode     ENUM('easy','medium','hard') NOT NULL,
  play_date     DATE NOT NULL,
  season_id     BIGINT UNSIGNED NOT NULL,
  completed_at  DATETIME(3) NULL COMMENT 'tie-break: earlier finish ranks higher',
  hidden        TINYINT(1) NOT NULL DEFAULT 0,
  updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (board_kind, entity_id),
  KEY ix_lb_day (board_kind, play_date, score),
  KEY ix_lb_season (board_kind, season_id, score)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Reports of a player nickname (reported_user) or a team/school name (reported_group, migration 002).
CREATE TABLE name_reports (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  reported_user  BIGINT UNSIGNED NULL COMMENT 'set for a nickname report',
  reported_group BIGINT UNSIGNED NULL COMMENT 'set for a team/school name report',
  reported_by    BIGINT UNSIGNED NOT NULL,
  reason         VARCHAR(160) NULL,
  status         ENUM('pending','kept','replaced') NOT NULL DEFAULT 'pending',
  reviewed_by    BIGINT UNSIGNED NULL,
  reviewed_at    DATETIME(3) NULL,
  created_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_reports_status (status),
  KEY fk_rep_user (reported_user),
  KEY ix_reports_by (reported_by, created_at),
  KEY fk_rep_group (reported_group),
  CONSTRAINT fk_rep_user  FOREIGN KEY (reported_user)  REFERENCES users(id),
  CONSTRAINT fk_rep_by    FOREIGN KEY (reported_by)    REFERENCES users(id),
  CONSTRAINT fk_rep_group FOREIGN KEY (reported_group) REFERENCES player_groups(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE schema_version (
  version    VARCHAR(20) NOT NULL PRIMARY KEY,
  applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO schema_version (version) VALUES ('1.0.0');

SET FOREIGN_KEY_CHECKS = 1;
