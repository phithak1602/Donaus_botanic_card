-- 002 · name reports for group names (team / school names are shown on the leaderboard too, 04 §6)
-- POST /reports/nickname takes {user_id} or {group_id}. A reported group name is hidden from the board until
-- staff review it (AdminReview, phase 6), like users.nickname_status for nicknames.
-- Works on MariaDB 10.4+ and MySQL 8.0.16+.

ALTER TABLE name_reports
  MODIFY reported_user BIGINT UNSIGNED NULL COMMENT 'set for a nickname report',
  ADD COLUMN reported_group BIGINT UNSIGNED NULL COMMENT 'set for a team/school name report' AFTER reported_user,
  ADD KEY ix_reports_by (reported_by, created_at),
  ADD CONSTRAINT fk_rep_group FOREIGN KEY (reported_group) REFERENCES player_groups(id);

ALTER TABLE player_groups
  ADD COLUMN name_status ENUM('ok','reported','replaced') NOT NULL DEFAULT 'ok' AFTER school_name;

INSERT INTO schema_version (version) VALUES ('1.0.1');
