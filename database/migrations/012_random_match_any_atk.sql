-- 012: random duel matching pairs any two players (owner, 2026-12-08: "random match never finds anyone": the
--   GDD's ±15 % deck-ATK band left the few players in the park waiting alone, e.g. a 6,600 ATK deck and a 1,500
--   one). settings.duel.match_atk_band_pct = 100: every deck is within 100 % of the stronger one, so whoever
--   searches at the same time meets. The band stays a setting: put 15 back to pair near decks only.
-- Data only (no structure change). Safe to run again. Works on MariaDB 10.4+ and MySQL 8.0.16+.

UPDATE settings
   SET setting_value = JSON_SET(setting_value, '$.match_atk_band_pct', 100)
 WHERE setting_key = 'duel';

INSERT INTO schema_version (version) VALUES ('1.0.11');
