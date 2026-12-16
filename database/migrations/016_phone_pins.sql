-- 016: sign-in with phone number + PIN instead of SMS OTP (owner, 2026-12-16).
--   One row per phone: the PIN belongs to the phone, every player on it shares it.
--   failed_attempts / first_failed_at / locked_until: 20 wrong tries within an hour lock the phone for an hour.
--   temp_code_hash / temp_expires_at: a 6-digit code staff issue at the counter when a PIN is forgotten (15 minutes).
--   Only bcrypt hashes are stored. otp_codes stays (no longer written).
-- Safe to run again. Works on MariaDB 10.4+ and MySQL 8.0.16+.

CREATE TABLE IF NOT EXISTS phone_pins (
  phone            VARCHAR(20)  NOT NULL PRIMARY KEY,
  pin_hash         VARCHAR(255) NULL,
  failed_attempts  TINYINT UNSIGNED NOT NULL DEFAULT 0,
  first_failed_at  DATETIME(3) NULL,
  locked_until     DATETIME(3) NULL,
  temp_code_hash   VARCHAR(255) NULL,
  temp_expires_at  DATETIME(3) NULL,
  updated_at       DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO schema_version (version) VALUES ('1.0.15');
