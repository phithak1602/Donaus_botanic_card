-- 015: free play and the greenhouse play zone (owner, 2026-12-15).
--   orders.method gains 'free': while settings.payment.free_play is true, POST /orders takes only method 'free'
--     (price 0, fulfilled at once as paid, so the run and the team/school group code are made as for a paid order).
--     The prices stay in settings.prices; turning free_play off brings PromptPay / card / invoice back.
--   settings.play_zone: a station check-in counts only inside the greenhouse complex, the same area as the in-game
--     map (MAP_BOUNDS in frontend/src/pages/player/MapScreen/mapGeo.ts) plus margin_m for GPS error.
-- Safe to run again. Works on MariaDB 10.4+ and MySQL 8.0.16+.

ALTER TABLE orders MODIFY COLUMN method ENUM('promptpay','card','invoice','free') NOT NULL;

INSERT IGNORE INTO settings (setting_key, setting_value, note) VALUES
('payment', '{"promptpay_qr_minutes":10,"card_pending_minutes":30}',
 'อายุ QR พร้อมเพย์ / หน้าจ่ายบัตร ก่อนคำสั่งซื้อที่ยังไม่จ่ายเปลี่ยนเป็นไม่สำเร็จ (รอ gateway จริง)');

UPDATE settings
   SET setting_value = JSON_SET(setting_value, '$.free_play', JSON_EXTRACT('true', '$'))
 WHERE setting_key = 'payment';

INSERT IGNORE INTO settings (setting_key, setting_value, note) VALUES
('play_zone', '{"enabled":true,"south":18.886315,"west":98.8611,"north":18.888385,"east":98.86285,"margin_m":50}',
 'เช็กอินสถานีได้เฉพาะในกลุ่มอาคารเรือนกระจก (กรอบเดียวกับแผนที่ในเกม) เผื่อ GPS คลาดเคลื่อน margin_m เมตร enabled false = ไม่ตรวจตำแหน่ง');

INSERT INTO schema_version (version) VALUES ('1.0.14');
