-- 013: the map page shows the real glasshouse area (owner, 2026-12-09: map drawn from OpenStreetMap, style B), so
--   the 10 stations get their real positions and the house names of "สรุปโรงเรือนและพรรณไม้ กลุ่มอาคารเรือน
--   กระจก" (2026-12-03). lat/lng = the end of each house on the walkway, as in that document. Chinese names are
--   not in the document and stay as they are. Staff can still correct any of this in the admin (Stations).
-- Data only (no structure change). Safe to run again. Works on MariaDB 10.4+ and MySQL 8.0.16+.

UPDATE stations SET lat = 18.887038, lng = 98.861859, house_name_th = 'พืชกินแมลง',         house_name_en = 'Carnivorous Plants'        WHERE id = 1;
UPDATE stations SET lat = 18.887137, lng = 98.861823, house_name_th = 'ไม้ใบ',              house_name_en = 'Foliage Plants'            WHERE id = 2;
UPDATE stations SET lat = 18.887255, lng = 98.861785, house_name_th = 'พฤกษศาสตร์พื้นบ้าน',  house_name_en = 'Ethnobotany'               WHERE id = 3;
UPDATE stations SET lat = 18.887360, lng = 98.861740, house_name_th = 'พืชสมุนไพร',          house_name_en = 'Medicinal Plants'          WHERE id = 4;
UPDATE stations SET lat = 18.887473, lng = 98.861706, house_name_th = 'วงศ์สับปะรด',          house_name_en = 'Bromeliads'                WHERE id = 5;
UPDATE stations SET lat = 18.887582, lng = 98.861664, house_name_th = 'บัว',                house_name_en = 'Lotuses & Water Lilies'    WHERE id = 6;
UPDATE stations SET lat = 18.887372, lng = 98.862043, house_name_th = 'พืชทนแล้ง',           house_name_en = 'Arid Plants'               WHERE id = 7;
UPDATE stations SET lat = 18.887941, lng = 98.862371, house_name_th = 'ป่าดิบชื้น',           house_name_en = 'Tropical Rainforest'       WHERE id = 8;
UPDATE stations SET lat = 18.887850, lng = 98.861904, house_name_th = 'กล้วยไม้',            house_name_en = 'Orchids'                   WHERE id = 9;
UPDATE stations SET lat = 18.887962, lng = 98.861781, house_name_th = 'พรรณไม้น้ำและผีเสื้อ', house_name_en = 'Aquatic Plant & Butterfly' WHERE id = 10;

INSERT INTO schema_version (version) VALUES ('1.0.12');
