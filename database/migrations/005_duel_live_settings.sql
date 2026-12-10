-- 005 · live-duel settings (Socket.IO /duel, 03 §6, 04 §9). Numbers the duel needs that the seed `duel` row lacks:
--   queue_wait_seconds     DuelMatching: give up on the random queue and suggest a bot after this long
--   reveal_seconds         DuelReveal: 3-2-1 countdown after both cards are locked
--   result_seconds         DuelArena: how long a turn result stays before the next pick
--   room_ttl_minutes       DuelRoom: a 4-digit room code lives this long while nobody joins
--   missed_turns_to_lose   03 §6 "หลุดเกิน 2 ตา = แพ้แมตช์" (proposal): this many missed turns loses the match
--   max_sudden_death_turns tiebreak turns that may be drawn before the match ends as a draw (no GP)
--   stickers               sticker ids (labels: i18n duelarena_st1..6)
--   sticker_cooldown_ms    anti-spam gap between two stickers
--   bot_think_seconds      [min,max] bot "thinking" time before it locks a card
--   bot_atk_pct            bot deck mirrors the player's deck: ATK × pct / 100 per level
-- Values are proposals (not in the GDD); staff can change them in AdminSettings.
-- Data only (no structure change); INSERT IGNORE keeps values staff already edited.
-- Works on MariaDB 10.4+ and MySQL 8.0.16+.

INSERT IGNORE INTO settings (setting_key, setting_value, note) VALUES
('duel_live', '{"queue_wait_seconds":30,"reveal_seconds":3,"result_seconds":4,"room_ttl_minutes":10,"missed_turns_to_lose":2,"max_sudden_death_turns":3,"stickers":[1,2,3,4,5,6],"sticker_cooldown_ms":1500,"bot_think_seconds":[1,4],"bot_atk_pct":{"easy":85,"medium":100,"hard":110}}',
 'ดวลสด: เวลาคิว/เปิดการ์ด/ผลตา อายุห้อง หลุดกี่ตาแพ้ ตาตัดสินสูงสุด สติกเกอร์ บอท (ค่าเสนอ รอยืนยัน)');

INSERT IGNORE INTO schema_version (version) VALUES ('1.0.4');
