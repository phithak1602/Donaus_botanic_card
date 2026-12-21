-- 021: the duel ranking (owner, 2026-12-21) reads finished matches against people, for one season or for all time.
--   An index only: no new column, matches already played count.
-- Safe to run again. Works on MariaDB 10.4+ and MySQL 8.0.16+.

DROP PROCEDURE IF EXISTS bcq_mig_021;
DELIMITER //
CREATE PROCEDURE bcq_mig_021()
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'matches' AND INDEX_NAME = 'ix_match_board') THEN
    ALTER TABLE matches ADD KEY ix_match_board (status, match_mode, ended_at);
  END IF;
END //
DELIMITER ;
CALL bcq_mig_021();
DROP PROCEDURE bcq_mig_021;

INSERT INTO schema_version (version) VALUES ('1.0.20');
