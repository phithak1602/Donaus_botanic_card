-- 022: duel tiers (owner, 2026-12-21): counted wins this season needed for each of the five tiers.
--   Data only: one settings row. INSERT IGNORE keeps numbers staff already edited.
-- Safe to run again. Works on MariaDB 10.4+ and MySQL 8.0.16+.

INSERT IGNORE INTO settings (setting_key, setting_value, note) VALUES
('duel_tiers', '{"wins":[1,5,15,30,60]}',
 'ระดับการดวลในฤดูกาล: ชนะกี่ครั้งถึงเมล็ด ต้นกล้า ไม้พุ่ม ไม้ใหญ่ ราชาแห่งพฤกษา (ห้าจำนวนเต็ม เรียงจากน้อยไปมาก)');

INSERT INTO schema_version (version) VALUES ('1.0.21');
