-- 014: station 3 game changes from the cotton growing game to Cotton Catch (cottoncatch): drag a basket to catch
--   falling cotton puffs, dodge worms, skip green bolls; medium and hard add timed events (score x2, worm swarm,
--   cotton burst, wind, big basket), easy has none. Moves the difficulty and step rule to the new id.
-- Data only (no structure change). Safe to run again. Works on MariaDB 10.4+ and MySQL 8.0.16+.

UPDATE stations SET game_type = 'cottoncatch' WHERE game_type = 'cotton';

UPDATE settings
   SET setting_value = JSON_SET(
         JSON_REMOVE(setting_value, '$.cotton'),
         '$.cottoncatch',
         JSON_OBJECT(
           'easy',   JSON_OBJECT('seconds', 60, 'fall_speed', 'slow',   'worms', 'few',  'green', 'few',  'lives', 5, 'events', 'none'),
           'medium', JSON_OBJECT('seconds', 60, 'fall_speed', 'normal', 'worms', 'some', 'green', 'some', 'lives', 3, 'events', 'some'),
           'hard',   JSON_OBJECT('seconds', 60, 'fall_speed', 'fast',   'worms', 'many', 'green', 'some', 'lives', 3, 'events', 'many')))
 WHERE setting_key = 'difficulty';

UPDATE settings
   SET setting_value = JSON_SET(
         JSON_REMOVE(setting_value, '$.cotton'),
         '$.cottoncatch',
         JSON_OBJECT(
           'type', 'thresholds',
           'thresholds', JSON_OBJECT(
             'easy',   JSON_ARRAY(100, 200, 300, 400, 550, 700, 850, 1000, 1200, 1400),
             'medium', JSON_ARRAY(100, 200, 300, 400, 550, 700, 850, 1000, 1200, 1400),
             'hard',   JSON_ARRAY(100, 200, 300, 400, 550, 700, 850, 1000, 1200, 1400)),
           'note', 'raw score needed for steps 1..10; placeholder until playtests'))
 WHERE setting_key = 'step_rules';

INSERT INTO schema_version (version) VALUES ('1.0.13');
