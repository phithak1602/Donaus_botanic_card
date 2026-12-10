-- 010: first card art (owner's request, 2026-12-08: the first page shows real cards next to the mascot).
--   The five card pictures that ship with the app (web/public/assets/images, ASSETS-STATUS.md) become the art of
--   their cards while staff have not uploaded any: ถังทอง, ใบสีทอง, ปาล์มเจ้าเมืองถลาง, พลูช้าง, บัวกระด้ง.
--   Only rows with no art yet: an upload from AdminCardEdit always wins. Other cards keep the placeholder.
-- Data only (no structure change). Safe to run again. Works on MariaDB 10.4+ and MySQL 8.0.16+.

UPDATE card_templates t
  JOIN plants p ON p.id = t.plant_id
   SET t.art_url = CASE p.scientific
         WHEN 'Kroenleinia grusonii' THEN '/assets/images/card_golden_barrel.webp'
         WHEN 'Phanera aureifolia'   THEN '/assets/images/card_phanera_golden_leaf.webp'
         WHEN 'Kerriodoxa elegans'   THEN '/assets/images/card_kerriodoxa_palm.webp'
         WHEN 'Vanilla siamensis'    THEN '/assets/images/card_vanilla_siamensis.webp'
         WHEN 'Victoria amazonica'   THEN '/assets/images/card_victoria_lily.webp'
       END
 WHERE (t.art_url IS NULL OR t.art_url = '')
   AND p.scientific IN ('Kroenleinia grusonii', 'Phanera aureifolia', 'Kerriodoxa elegans', 'Vanilla siamensis', 'Victoria amazonica');

INSERT INTO schema_version (version) VALUES ('1.0.9');
