-- 011: card art for the station cards 1-6 (owner, 2026-12-08: "the reward cards of the games still look the same":
--   stations 1-6 had no art, so every one showed the same placeholder). Pictures that ship with the app
--   (web/public/assets/images/card_s1..s6_*.webp: the game's plant pictures on the card paper, the water lily from the
--   lotus game's painting) become the art of those 6 plants while staff have uploaded none.
--   Only rows with no art yet: an upload from AdminCardEdit always wins. Matched on the scientific name (as 010), so
--   a station whose plant staff changed keeps its own art.
-- Data only (no structure change). Safe to run again. Works on MariaDB 10.4+ and MySQL 8.0.16+.

UPDATE card_templates t
  JOIN plants p ON p.id = t.plant_id
   SET t.art_url = CASE p.scientific
         WHEN 'Nepenthes mirabilis'                  THEN '/assets/images/card_s1_nepenthes.webp'
         WHEN 'Equisetum diffusum'                   THEN '/assets/images/card_s2_horsetail.webp'
         WHEN 'Gossypium herbaceum'                  THEN '/assets/images/card_s3_cotton.webp'
         WHEN 'Naringi crenulata'                    THEN '/assets/images/card_s4_thanaka.webp'
         WHEN 'Bromeliaceae (species to be chosen)'  THEN '/assets/images/card_s5_bromeliad.webp'
         WHEN 'Nymphaea ''Queen Sirikit'''           THEN '/assets/images/card_s6_waterlily.webp'
       END
 WHERE (t.art_url IS NULL OR t.art_url = '')
   AND p.scientific IN ('Nepenthes mirabilis', 'Equisetum diffusum', 'Gossypium herbaceum', 'Naringi crenulata',
                        'Bromeliaceae (species to be chosen)', 'Nymphaea ''Queen Sirikit''');

INSERT INTO schema_version (version) VALUES ('1.0.10');
