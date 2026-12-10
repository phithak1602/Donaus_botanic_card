-- Run on the XAMPP database BEFORE exporting it for the first server import.
-- Removes every test player, order, refund, play, card, point and duel, plus local staff/shop logins (create real ones on the server).
-- Keeps game content: settings, plants, stations, explore_spots, seasons, card_templates, season_stations, rewards, shops.
-- Never run this on the live server.
SET FOREIGN_KEY_CHECKS = 0;
TRUNCATE TABLE match_turns;
TRUNCATE TABLE matches;
TRUNCATE TABLE decks;
TRUNCATE TABLE redemptions;
TRUNCATE TABLE gp_ledger;
TRUNCATE TABLE sign_scans;
TRUNCATE TABLE quiz_answers;
TRUNCATE TABLE user_cards;
TRUNCATE TABLE plays;
TRUNCATE TABLE checkins;
TRUNCATE TABLE group_members;
TRUNCATE TABLE runs;
TRUNCATE TABLE player_groups;
TRUNCATE TABLE payment_events;
TRUNCATE TABLE order_refunds;
TRUNCATE TABLE orders;
TRUNCATE TABLE name_reports;
TRUNCATE TABLE leaderboard_entries;
TRUNCATE TABLE otp_codes;
TRUNCATE TABLE users;
TRUNCATE TABLE shop_staff;
TRUNCATE TABLE staff_users;
TRUNCATE TABLE settings_history;
TRUNCATE TABLE audit_log;
SET FOREIGN_KEY_CHECKS = 1;
-- New random QR keys so codes printed during testing stop working.
UPDATE stations SET qr_secret = SHA2(UUID(), 256);
-- Staff ids kept in content rows point at the local accounts removed above (no FK): clear them so the first
-- account created on the server is not shown as the approver/editor. Approval itself (approved_at, review_status) stays.
UPDATE card_templates SET approved_by = NULL WHERE approved_by IS NOT NULL;
UPDATE settings SET updated_by = NULL WHERE updated_by IS NOT NULL;
