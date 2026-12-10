-- 007 · back office: card review workflow (AdminCards / AdminCardEdit, docs/08, GDD v0.3 §8)
--   card_templates.review_status         draft (รอข้อมูล) → review (ส่งให้ผู้ตรวจ) → approved (อนุมัติ) | returned (ส่งกลับแก้).
--                                        approved_at / botanist_reviewer stay as in 1.0.0 (approved_at set = approved).
--   card_templates.review_note           comment of the reviewer ("ความเห็น"; required when sent back)
--   card_templates.translation_reviewer  who checked the EN / 中文 text ("ผู้ตรวจคำแปล EN / 中文")
--   card_templates.approved_by           staff_users.id of the back-office account that pressed "อนุมัติ"
-- Rows already approved (approved_at set) become review_status 'approved'.
-- Works on MariaDB 10.4+ and MySQL 8.0.16+. Safe to run again: every change checks information_schema first.

DROP PROCEDURE IF EXISTS bcq_mig_007;
DELIMITER //
CREATE PROCEDURE bcq_mig_007()
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'card_templates' AND COLUMN_NAME = 'review_status') THEN
    ALTER TABLE card_templates
      ADD COLUMN review_status ENUM('draft','review','approved','returned') NOT NULL DEFAULT 'draft' AFTER mascot_lines;
    UPDATE card_templates SET review_status = 'approved' WHERE approved_at IS NOT NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'card_templates' AND COLUMN_NAME = 'review_note') THEN
    ALTER TABLE card_templates ADD COLUMN review_note VARCHAR(500) NULL AFTER botanist_reviewer;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'card_templates' AND COLUMN_NAME = 'translation_reviewer') THEN
    ALTER TABLE card_templates ADD COLUMN translation_reviewer VARCHAR(100) NULL AFTER review_note;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'card_templates' AND COLUMN_NAME = 'approved_by') THEN
    ALTER TABLE card_templates ADD COLUMN approved_by BIGINT UNSIGNED NULL COMMENT 'staff_users.id' AFTER approved_at;
  END IF;
END //
DELIMITER ;

CALL bcq_mig_007();
DROP PROCEDURE bcq_mig_007;

INSERT IGNORE INTO schema_version (version) VALUES ('1.0.6');
