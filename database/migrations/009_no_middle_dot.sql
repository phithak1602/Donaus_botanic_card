-- 009: no "·" separator in player-facing text (owner's request, 2026-12-08: separators like "2.ใบไม้" or
--   "สถานี 7 · โรงเรือน…" look machine-made). Plant locations become "สถานี 7 โรงเรือนพืชทนแล้ง".
-- Data only (no structure change). Safe to run again. Works on MariaDB 10.4+ and MySQL 8.0.16+.

UPDATE plants SET location_th = REPLACE(location_th, ' · ', ' ') WHERE location_th LIKE '%·%';
UPDATE plants SET location_en = REPLACE(location_en, ' · ', ', ') WHERE location_en LIKE '%·%';
UPDATE plants SET location_zh = REPLACE(location_zh, ' · ', '，') WHERE location_zh LIKE '%·%';

INSERT INTO schema_version (version) VALUES ('1.0.8');
