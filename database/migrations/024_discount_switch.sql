-- 024: bill discount switch (owner, 2026-12-23): garden staff turn the GP bill discount at shops on and off
--   from the rewards tab. Data only: one settings row. INSERT IGNORE keeps a value staff already set.
-- Safe to run again. Works on MariaDB 10.4+ and MySQL 8.0.16+.

INSERT IGNORE INTO settings (setting_key, setting_value, note) VALUES
('discount', '{"enabled":true}',
 'เปิดให้ผู้เล่นใช้ GP ลดค่าบิลที่ร้านค้า false = ซ่อนส่วนลดในหน้ารางวัลและไม่ออก QR ส่วนลดใหม่ (พนักงานสวนเปิดปิดในหน้าร้านค้าและรางวัล)');

INSERT IGNORE INTO schema_version (version) VALUES ('1.0.23');
