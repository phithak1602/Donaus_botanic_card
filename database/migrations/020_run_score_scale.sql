-- 020: run scores on a round scale (owner, 2026-12-21): a full run is 8,000 easy / 9,000 medium / 10,000 hard instead of
--   18,000 / 24,000 / 30,000, rounded to the nearest 10. Same rule as runScore in shared/src/rules/leaderboard.ts.
-- Scores already stored are worked out again from the plays of the run, not scaled, so it is safe to run again:
--   run it once more after the API restarts if a play came in between (the old API writes the old scale).
-- Works on MariaDB 10.4+ and MySQL 8.0.16+.

UPDATE runs r
  JOIN (
    SELECT ranked.run_id, SUM(ranked.atk) AS atk_sum
      FROM (
        SELECT best.run_id, best.explorer, best.atk,
               ROW_NUMBER() OVER (PARTITION BY best.run_id, best.explorer ORDER BY best.atk DESC) AS pos
          FROM (
            SELECT run_id, station_id, spot_id, IF(spot_id IS NULL, 0, 1) AS explorer, MAX(atk) AS atk
              FROM plays
             WHERE atk IS NOT NULL AND review_status <> 'voided'
             GROUP BY run_id, station_id, spot_id
          ) best
      ) ranked
     WHERE ranked.pos <= IF(ranked.explorer = 1, 3, 9)
     GROUP BY ranked.run_id
  ) got ON got.run_id = r.id
  JOIN (
    SELECT 'easy' AS mode_name, 8000 AS full_score,
           12 * CAST(JSON_UNQUOTE(JSON_EXTRACT(setting_value, '$.easy[6]')) AS UNSIGNED) AS atk_top
      FROM settings WHERE setting_key = 'atk_table'
    UNION ALL
    SELECT 'medium', 9000, 12 * CAST(JSON_UNQUOTE(JSON_EXTRACT(setting_value, '$.medium[6]')) AS UNSIGNED)
      FROM settings WHERE setting_key = 'atk_table'
    UNION ALL
    SELECT 'hard', 10000, 12 * CAST(JSON_UNQUOTE(JSON_EXTRACT(setting_value, '$.hard[6]')) AS UNSIGNED)
      FROM settings WHERE setting_key = 'atk_table'
  ) scale ON scale.mode_name = r.play_mode AND scale.atk_top > 0
   SET r.run_score = ROUND(LEAST(got.atk_sum, scale.atk_top) * scale.full_score / (scale.atk_top * 10)) * 10;

INSERT IGNORE INTO schema_version (version) VALUES ('1.0.19');
