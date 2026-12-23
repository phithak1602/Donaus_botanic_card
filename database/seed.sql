-- Botanic Card Quest · starting data. Import after schema.sql.
-- Values marked "placeholder" in the note column must be confirmed by the garden before launch.
-- No staff or shop accounts are created here: run `npm run create-admin` on the server (see docs/13-deploy.md).

SET NAMES utf8mb4;
SET time_zone = '+00:00';

INSERT INTO settings (setting_key, setting_value, note) VALUES
  ('timezone', '"Asia/Bangkok"', NULL),
  ('max_players_per_phone', '5', 'children under 15 may register with a parent number (GDD v0.3 section 5)'),
  ('park_hours', '{"open":"08:30","close":"16:30","always_open":true}', 'always_open true = open 24 hours (runs and group codes last until midnight Bangkok); false = runs and group codes expire at close (hours are a placeholder)'),
  ('prices', '{"solo_adult":120,"solo_child":80,"team":100,"school":60}', 'placeholder prices (THB per person)'),
  ('group_sizes', '{"team":{"min":2,"max":6},"school":{"min":10,"max":null}}', 'placeholder'),
  ('atk_table', '{"steps":["0-4","5","6","7","8","9","10"],"easy":[300,500,700,900,1100,1300,1500],"medium":[400,750,1000,1250,1500,1750,2000],"hard":[500,1000,1300,1600,1900,2200,2500]}', 'GDD v0.3 section 3'),
  ('step_to_tier', '{"seedling":[0,4],"common":[5,6],"rare":[7,8],"epic":[9,9],"legend":[10,10]}', NULL),
  ('gp_sources', '{"checkin":20,"play_divisor":10,"explore_divisor":20,"explore_cap":100,"quiz":20,"scan":5,"complete_bonus":200,"set_bonus":100,"perfect_bonus":300,"duel_win":10,"duel_daily_cap":30,"review":20,"play_divisor_hard":3,"play_divisor_medium":8,"play_divisor_easy":8}', 'GDD v0.2 section 5'),
  ('gp_rate', '{"gp":100,"baht":2}', 'placeholder: 100 GP = 2 THB'),
  ('redeem', '{"min_gp":500,"step_gp":100,"max_bill_pct":50,"token_minutes":5}', 'placeholder'),
  ('gp_expiry', '{"rule":"season_end"}', 'proposal'),
  ('replays_per_day', '3', NULL),
  ('checkin_token_minutes', '30', NULL),
  ('qr_rotate_time', '"00:00"', 'Bangkok time'),
  ('explore_radius_m', '25', NULL),
  ('duel', '{"turns":5,"wins_needed":3,"pick_seconds":10,"habitat_bonus":true,"bonus_pct":20,"match_atk_band_pct":100,"borrowed_atk":300,"disconnect_turn_seconds":30}', NULL),
  ('languages', '{"enabled":["th","en","zh"],"default":"th","fallback":"en"}', NULL),
  ('difficulty', '{"pitcher":{"easy":{"seconds":75,"bug_speed":"slow","bees":0,"lid":false},"medium":{"seconds":60,"bug_speed":"normal","bees":"some","lid":false},"hard":{"seconds":60,"bug_speed":"fast","bees":"many","lid":true}},"leafseeker":{"easy":{"seconds":120,"bugs":10,"hint_after_s":20,"wrong_tap_penalty_s":5},"medium":{"seconds":90,"bugs":10,"hint_after_s":45,"wrong_tap_penalty_s":5},"hard":{"seconds":75,"bugs":10,"hint_after_s":null,"camouflage":"strong","wrong_tap_penalty_s":5}},"cottoncatch":{"easy":{"seconds":60,"fall_speed":"slow","worms":"few","green":"few","lives":5,"events":"none"},"medium":{"seconds":60,"fall_speed":"normal","worms":"some","green":"some","lives":3,"events":"some"},"hard":{"seconds":60,"fall_speed":"fast","worms":"many","green":"some","lives":3,"events":"many"}},"folkswipe":{"easy":{"seconds":90,"categories":3,"items_for_max":15},"medium":{"seconds":60,"categories":5,"items_for_max":15},"hard":{"seconds":45,"categories":5,"items_for_max":15}},"pipes":{"easy":{"seconds":90,"levels":5,"grid_from":3,"grid_to":3},"medium":{"seconds":60,"levels":5,"grid_from":3,"grid_to":4},"hard":{"seconds":60,"levels":5,"grid_from":4,"grid_to":5}},"lotuspuzzle":{"easy":{"seconds":180,"grid":3,"numbers":true},"medium":{"seconds":180,"grid":3,"numbers":false},"hard":{"seconds":180,"grid":4,"numbers":false}},"rootmaze":{"easy":{"seconds":60,"levels":3,"hearts":5,"guide_line":true},"medium":{"seconds":60,"levels":3,"hearts":3},"hard":{"seconds":45,"levels":3,"hearts":3,"moving_obstacles":true}},"rainforest_ar":{"easy":{"seconds":120,"pieces":10,"piece_size":"large","float":"long"},"medium":{"seconds":90,"pieces":10,"piece_size":"normal"},"hard":{"seconds":90,"pieces":10,"piece_size":"small","decoys":true}},"pollinator":{"easy":{"seconds":60,"flowers":10,"lives":5,"speed":"slow"},"medium":{"seconds":60,"flowers":10,"lives":3,"speed":"normal"},"hard":{"seconds":60,"flowers":10,"lives":3,"speed":"fast","moving_vines":true}},"butterfly_ar":{"easy":{"seconds":60,"targets":10,"species":2,"speed":"slow"},"medium":{"seconds":60,"targets":10,"species":3},"hard":{"seconds":60,"targets":10,"species":4,"erratic":true}},"explorer_lens":{"easy":{"frame":"wide","hold_s":1,"shots":3},"medium":{"frame":"standard","hold_s":2,"shots":3},"hard":{"frame":"narrow","hold_s":3,"shots":3}},"fb_quiz":{"easy":{"questions":10,"choices":3,"seconds_each":null},"medium":{"questions":10,"choices":4,"seconds_each":20},"hard":{"questions":10,"choices":4,"seconds_each":12}},"fb_spotdiff":{"easy":{"seconds":120,"differences":6},"medium":{"seconds":90,"differences":8},"hard":{"seconds":75,"differences":10}},"fb_frog":{"easy":{"seconds":60,"target_pads":12,"sink_speed":"slow"},"medium":{"seconds":60,"target_pads":15},"hard":{"seconds":60,"target_pads":18,"sink_speed":"fast"}},"fb_camwater":{"easy":{"seconds":60,"cycle_s":12},"medium":{"seconds":60,"cycle_s":9},"hard":{"seconds":60,"cycle_s":6}},"fb_rainforest":{"easy":{"seconds":120,"items":10,"hints":true},"medium":{"seconds":90,"items":10},"hard":{"seconds":75,"items":10,"decoys":true}},"fb_orchidmatch":{"easy":{"seconds":90,"pairs":6},"medium":{"seconds":75,"pairs":8},"hard":{"seconds":60,"pairs":10}},"fb_lotusload":{"easy":{"seconds":60,"target_items":8},"medium":{"seconds":60,"target_items":10},"hard":{"seconds":60,"target_items":12,"wind":true}},"fb_planthome":{"easy":{"seconds":90,"plants":8,"habitats":3},"medium":{"seconds":60,"plants":10,"habitats":4},"hard":{"seconds":45,"plants":10,"habitats":4}}}', 'first draft, tune after playtests; fb_* values are proposals'),
  ('step_rules', '{"pitcher":{"type":"thresholds","thresholds":{"easy":[200,400,600,800,1000,1200,1400,1600,1800,2000],"medium":[200,400,600,800,1000,1200,1400,1600,1800,2000],"hard":[200,400,600,800,1000,1200,1400,1600,1800,2000]},"note":"raw score needed for steps 1..10; placeholder until playtests"},"leafseeker":{"type":"count","max":10},"rainforest_ar":{"type":"count","max":10},"pollinator":{"type":"count","max":10},"butterfly_ar":{"type":"count","max":10},"folkswipe":{"type":"ratio","of":15},"pipes":{"type":"per_level","per_level":2},"cottoncatch":{"type":"thresholds","thresholds":{"easy":[100,200,300,400,550,700,850,1000,1200,1400],"medium":[100,200,300,400,550,700,850,1000,1200,1400],"hard":[100,200,300,400,550,700,850,1000,1200,1400]},"note":"raw score needed for steps 1..10; placeholder until playtests"},"lotuspuzzle":{"type":"moves_time","par_moves":{"3":40,"4":120},"par_seconds":120},"rootmaze":{"type":"levels_hearts_time","weights":{"levels":6,"hearts":2,"time":2}},"explorer_lens":{"type":"steadiness","shots":3},"fb_quiz":{"type":"count","max":10},"fb_rainforest":{"type":"count","max":10},"fb_spotdiff":{"type":"ratio_of_param","param":"differences"},"fb_frog":{"type":"ratio_of_param","param":"target_pads"},"fb_lotusload":{"type":"ratio_of_param","param":"target_items"},"fb_planthome":{"type":"ratio_of_param","param":"plants"},"fb_orchidmatch":{"type":"moves_time"},"fb_camwater":{"type":"in_range_ratio"}}', 'how each game turns its raw result into step 0-10; thresholds are placeholders'),
  ('rank_prizes', '[{"board":"daily","ranks":"1","gp":300,"item":"ของที่ระลึกสวน"},{"board":"season","ranks":"1","gp":2000,"item":"บัตรเข้าสวนครอบครัว"}]', 'optional, not required for launch'),
  -- added by migration 004 (legal_docs, receipt)
('legal_docs', '{
  "terms": {
    "version": "0.0-placeholder",
    "effective_date": "2026-12-01",
    "placeholder": true,
    "title": { "th": "ข้อตกลงการใช้งาน", "en": "Terms of use", "zh": "使用条款" },
    "body": {
      "th": "[ข้อความตัวอย่าง] รอข้อความจากฝ่ายกฎหมาย",
      "en": "[Placeholder] Waiting for the text from the legal team",
      "zh": "[占位文本] 等待法务部门提供文本"
    }
  },
  "privacy": {
    "version": "0.0-placeholder",
    "effective_date": "2026-12-01",
    "placeholder": true,
    "title": { "th": "นโยบายความเป็นส่วนตัว (PDPA)", "en": "Privacy notice (PDPA)", "zh": "隐私声明（PDPA）" },
    "body": {
      "th": "[ข้อความตัวอย่าง] รอข้อความจากฝ่ายกฎหมาย",
      "en": "[Placeholder] Waiting for the text from the legal team",
      "zh": "[占位文本] 等待法务部门提供文本"
    }
  }
}', 'ข้อตกลง/นโยบายความเป็นส่วนตัว ฉบับเต็ม 3 ภาษา (ข้อความตัวอย่าง รอฝ่ายกฎหมาย)'),
('receipt', '{
  "issuer_name": "องค์การสวนพฤกษศาสตร์",
  "issuer_address": "",
  "issuer_tax_id": "",
  "vat_registered": false,
  "vat_rate_pct": 7,
  "footer_note": "",
  "placeholder": true
}', 'ผู้ออกใบเสร็จและการแสดง VAT บนใบเสร็จ PDF (รอฝ่ายการเงินยืนยัน)'),
  -- added by migration 005 (duel_live)
('duel_live', '{"queue_wait_seconds":30,"reveal_seconds":3,"result_seconds":4,"room_ttl_minutes":10,"missed_turns_to_lose":2,"max_sudden_death_turns":3,"stickers":[1,2,3,4,5,6],"sticker_cooldown_ms":1500,"bot_think_seconds":[1,4],"bot_atk_pct":{"easy":85,"medium":100,"hard":110}}',
 'ดวลสด: เวลาคิว/เปิดการ์ด/ผลตา อายุห้อง หลุดกี่ตาแพ้ ตาตัดสินสูงสุด สติกเกอร์ บอท (ค่าเสนอ รอยืนยัน)'),
  -- added by migration 006 (admin, payment)
('admin', '{"busy_players":25,"bar_max_players":40,"camera_issue_pct":20,"camera_issue_min_plays":5,"gp_adjust_max":5000,"avg_step_min_plays":20,"avg_step_days":30}',
 'หลังบ้าน: เกณฑ์สถานีแน่น/กล้องมีปัญหา ความยาวแถบ เพดานปรับ GP ต่อครั้ง ขั้นเฉลี่ยจากผู้เล่นจริง (ค่าเสนอ)'),
('payment', '{"promptpay_qr_minutes":10,"card_pending_minutes":30,"free_play":true}',
 'อายุ QR พร้อมเพย์ / หน้าจ่ายบัตร ก่อนคำสั่งซื้อที่ยังไม่จ่ายเปลี่ยนเป็นไม่สำเร็จ (รอ gateway จริง)'),
  -- added by migration 015 (play_zone; payment.free_play above), margin_m 30 since migration 018
('play_zone', '{"enabled":true,"south":18.886315,"west":98.8611,"north":18.888385,"east":98.86285,"margin_m":30}',
 'เช็กอินสถานีได้เฉพาะในกลุ่มอาคารเรือนกระจก (กรอบเดียวกับแผนที่ในเกม) เผื่อ GPS คลาดเคลื่อน margin_m เมตร enabled false = ไม่ตรวจตำแหน่ง'),
  -- added by migration 022 (duel_tiers)
('duel_tiers', '{"wins":[1,5,15,30,60]}',
 'ระดับการดวลในฤดูกาล: ชนะกี่ครั้งถึงเมล็ด ต้นกล้า ไม้พุ่ม ไม้ใหญ่ ราชาแห่งพฤกษา (ห้าจำนวนเต็ม เรียงจากน้อยไปมาก)'),
  -- added by migration 024 (discount)
('discount', '{"enabled":true}',
 'เปิดให้ผู้เล่นใช้ GP ลดค่าบิลที่ร้านค้า false = ซ่อนส่วนลดในหน้ารางวัลและไม่ออก QR ส่วนลดใหม่ (พนักงานสวนเปิดปิดในหน้าร้านค้าและรางวัล)''),
  -- added by migration 025 (tree_exchange)
('tree_exchange', '{"enabled":false,"start_date":null,"total":100,"first_day":20,"per_day":10,"start_price":9000,"min_price":9000,"max_price":12000,"step_percent":10,"per_phone_per_day":1,"pickup":{"th":"","en":"","zh":""},"qr_minutes":15,"open_claim":true}',
 'แลกต้นไม้ด้วย GP: enabled เปิดปิดโครงการ, start_date วันแรก, total จำนวนต้นทั้งหมด, first_day และ per_day โควตาวันแรกและวันต่อไป, ราคา GP เริ่มต้นและช่วงต่ำสุดสูงสุด, step_percent ขึ้นลงต่อวัน, qr_minutes อายุ QR หลังกดแลก, open_claim ให้คนสแกนยืนยันรับต้นไม้เองได้');

-- name_en / name_zh left NULL where no checked translation exists yet: staff fill them in AdminCardEdit.

INSERT INTO plants (id, name_th, name_en, name_zh, scientific, family, status_iucn, cites, element, default_role, location_th) VALUES
  (1, 'กุหลาบควีนสิริกิติ์', 'Queen Sirikit rose', NULL, 'Rosa ''Queen Sirikit''', 'Rosaceae', NULL, NULL, NULL, 'heritage', 'แปลงกุหลาบ (กลางแจ้ง)'),
  (2, 'ดอนญ่าควีนสิริกิติ์', 'Queen Sirikit mussaenda', NULL, 'Mussaenda ''Queen Sirikit''', 'Rubiaceae', NULL, NULL, NULL, 'heritage', 'หน้าทางเข้าโรงเรือนควบคุมอุณหภูมิ'),
  (3, 'หญ้าต้น', 'Grass tree', '黄脂木', 'Xanthorrhoea glauca', 'Asphodelaceae', 'LC', NULL, 'dry', 'explorer', 'หน้าโรงเรือนพืชสมุนไพร (4)'),
  (4, 'ถังทอง', 'Golden barrel cactus', '金琥', 'Kroenleinia grusonii', 'Cactaceae', 'EN', 'II', 'dry', 'hero', 'สถานี 7 โรงเรือนพืชทนแล้ง'),
  (5, 'ต้นซิกแซก', 'Zigzag plant', NULL, 'Decarya madagascariensis', 'Didiereaceae', 'NT', 'II', NULL, 'knowledge', 'สถานี 7'),
  (6, 'กุหลาบพุกาม', 'Wax rose', NULL, 'Pereskia bleo', 'Cactaceae', 'LC', 'II', NULL, 'knowledge', 'สถานี 7'),
  (7, 'โมกราชินี', NULL, NULL, 'Wrightia sirikitiae', 'Apocynaceae', 'EN', NULL, NULL, 'heritage', 'สถานี 7'),
  (8, 'แคสันติสุข', NULL, NULL, 'Santisukia kerrii', 'Bignoniaceae', 'VU (TH)', NULL, NULL, 'knowledge', 'สถานี 7'),
  (9, 'ใบสีทอง', 'Golden-leaved bauhinia', '金叶羊蹄甲', 'Phanera aureifolia', 'Fabaceae', 'EN', NULL, NULL, 'knowledge', 'สถานี 8'),
  (10, 'ปาล์มบังสูรย์', 'Joey palm', NULL, 'Johannesteijsmannia altifrons', 'Arecaceae', 'VU (TH)', NULL, NULL, 'knowledge', 'สถานี 8'),
  (11, 'กล้วยศรีนรา', 'Sri Nara banana', NULL, 'Musa gracilis', 'Musaceae', 'LC', NULL, NULL, 'knowledge', 'สถานี 8'),
  (12, 'ปาล์มเจ้าเมืองถลาง', 'Kerriodoxa palm', '白象棕', 'Kerriodoxa elegans', 'Arecaceae', 'EN', NULL, 'forest', 'hero', 'สถานี 8 โรงเรือนป่าดิบชื้น'),
  (13, 'พลูช้าง', 'Siamese vanilla', '暹罗香荚兰', 'Vanilla siamensis', 'Orchidaceae', NULL, 'II', 'forest', 'hero', 'สถานี 9 โรงเรือนกล้วยไม้'),
  (14, 'ว่านกีบแรด', 'King fern', NULL, 'Angiopteris evecta', 'Marattiaceae', 'LC', NULL, NULL, 'secret', 'สถานี 9'),
  (15, 'ห่อข้าวสีดา', 'Crown staghorn fern', NULL, 'Platycerium coronarium', 'Polypodiaceae', 'LC', NULL, NULL, 'knowledge', 'สถานี 9'),
  (16, 'บัวกระด้ง', 'Giant water lily', '亚马逊王莲', 'Victoria amazonica', 'Nymphaeaceae', 'LC', NULL, 'water', 'hero', 'สถานี 10 โรงเรือนไม้น้ำและผีเสื้อ'),
  (17, 'ปรงทอง', 'Golden leather fern', NULL, 'Acrostichum aureum', 'Pteridaceae', 'LC', NULL, NULL, 'knowledge', 'สถานี 10'),
  (18, 'เตยด่าง', 'Variegated screw pine', NULL, 'Pandanus tectorius', 'Pandanaceae', 'LC', NULL, NULL, 'knowledge', 'สถานี 10'),
  (19, 'เสม็ดขาว', 'Cajeput tree', NULL, 'Melaleuca cajuputi', 'Myrtaceae', 'LC', NULL, 'water', 'explorer', 'บริเวณน้ำพุ'),
  (20, 'ปรงเขาชะเมา', 'Khao Chamao cycad', NULL, 'Cycas chamaoensis', 'Cycadaceae', 'EN', 'II', 'dry', 'explorer', 'บริเวณน้ำพุ'),
  (21, 'บัวควีนสิริกิติ์', 'Queen Sirikit water lily', '诗丽吉王后睡莲', 'Nymphaea ''Queen Sirikit''', 'Nymphaeaceae', NULL, NULL, NULL, 'heritage', 'สถานี 6 โรงเรือนบัว'),
  (22, 'กระแจะ (ทานาคา)', 'Thanaka', NULL, 'Naringi crenulata', 'Rutaceae', 'LC', NULL, 'forest', 'hero', 'สถานี 4 โรงเรือนพืชสมุนไพร'),
  (23, 'ฝ้าย', 'Cotton', '棉花', 'Gossypium herbaceum', 'Malvaceae', NULL, NULL, 'dry', 'hero', 'สถานี 3 โรงเรือนพฤกษศาสตร์พื้นบ้าน'),
  (24, 'หญ้าถอดบ้อง', 'Horsetail', NULL, 'Equisetum diffusum', 'Equisetaceae', 'LC', NULL, 'water', 'hero', 'สถานี 2 โรงเรือนไม้ใบ'),
  (25, 'เขนงนายพราน (หม้อข้าวหม้อแกงลิง)', 'Tropical pitcher plant', NULL, 'Nepenthes mirabilis', 'Nepenthaceae', 'LC', 'II', 'water', 'hero', 'สถานี 1 โรงเรือนพืชกินแมลง'),
  (26, 'สับปะรดสี', 'Bromeliad', '凤梨', 'Bromeliaceae (species to be chosen)', 'Bromeliaceae', NULL, NULL, 'forest', 'hero', 'สถานี 5 โรงเรือนวงศ์สับปะรด');

-- lat/lng and names = "สรุปโรงเรือนและพรรณไม้ กลุ่มอาคารเรือนกระจก" (2026-12-03, migration 013): the end of each house on the walkway. qr_secret is random per import; rotate it on the server.

INSERT INTO stations (id, house_name_th, house_name_en, house_name_zh, lat, lng, game_type, fallback_game, plant_change, qr_secret) VALUES
  (1, 'พืชกินแมลง', 'Carnivorous Plants', '食虫植物', 18.887038, 98.861859, 'pitcher', 'fb_quiz', 'fixed', SHA2(UUID(), 256)),
  (2, 'ไม้ใบ', 'Foliage Plants', '观叶植物', 18.887137, 98.861823, 'leafseeker', 'fb_spotdiff', 'fixed', SHA2(UUID(), 256)),
  (3, 'พฤกษศาสตร์พื้นบ้าน', 'Ethnobotany', '民族植物', 18.887255, 98.861785, 'cottoncatch', 'fb_quiz', 'needs_art', SHA2(UUID(), 256)),
  (4, 'พืชสมุนไพร', 'Medicinal Plants', '药用植物', 18.887360, 98.861740, 'folkswipe', 'fb_planthome', 'staff', SHA2(UUID(), 256)),
  (5, 'วงศ์สับปะรด', 'Bromeliads', '凤梨科', 18.887473, 98.861706, 'pipes', 'fb_planthome', 'fixed', SHA2(UUID(), 256)),
  (6, 'บัว', 'Lotuses & Water Lilies', '莲花', 18.887582, 98.861664, 'lotuspuzzle', 'fb_quiz', 'staff', SHA2(UUID(), 256)),
  (7, 'พืชทนแล้ง', 'Arid Plants', '耐旱植物', 18.887372, 98.862043, 'rootmaze', 'fb_camwater', 'needs_art', SHA2(UUID(), 256)),
  (8, 'ป่าดิบชื้น', 'Tropical Rainforest', '热带雨林', 18.887941, 98.862371, 'rainforest_ar', 'fb_rainforest', 'staff', SHA2(UUID(), 256)),
  (9, 'กล้วยไม้', 'Orchids', '兰花', 18.887850, 98.861904, 'pollinator', 'fb_orchidmatch', 'staff', SHA2(UUID(), 256)),
  (10, 'พรรณไม้น้ำและผีเสื้อ', 'Aquatic Plant & Butterfly', '水生植物与蝴蝶', 18.887962, 98.861781, 'butterfly_ar', 'fb_frog', 'needs_art', SHA2(UUID(), 256));

INSERT INTO explore_spots (plant_id, code, radius_m) VALUES
  (3, 'E1', 25),
  (20, 'E2', 25),
  (19, 'E3', 25);

INSERT INTO seasons (id, name_th, name_en, name_zh, starts_at, ends_at, status) VALUES
  (1, 'ฤดูกาล 1', 'Season 1', '第1赛季', '2026-11-30 17:00:00.000', '2027-03-31 16:59:59.999', 'draft');

-- Card templates for season 1. Content (back of card, quiz, 3 station facts, mascot lines, art) is filled by staff in AdminCardEdit.

INSERT INTO card_templates (id, season_id, plant_id, station_id, kind, card_no, content, station_facts, host_mascot, translation_status) VALUES
  (1, 1, 1, NULL, 'heritage', 'H1/04', NULL, NULL, NULL, '{"en":"pending","zh":"pending"}'),
  (2, 1, 2, NULL, 'heritage', 'H2/04', NULL, NULL, NULL, '{"en":"pending","zh":"pending"}'),
  (3, 1, 3, NULL, 'explorer', 'E1/03', '{"th":{"front_fact":"อายุยืนได้หลายร้อยปี ทนไฟป่า ชาวพื้นเมืองออสเตรเลียใช้ก้านช่อดอกทำด้ามหอก"}}', NULL, NULL, '{"en":"pending","zh":"pending"}'),
  (4, 1, 4, 7, 'hero', 'No.07/10', '{"th":{"front_fact":"มีสันนูน 21–37 สัน หนามสีเหลืองทอง ถิ่นเดิมในเม็กซิโกถูกทำลายจากการสร้างเขื่อน"}}', NULL, 'kulab', '{"en":"pending","zh":"pending"}'),
  (5, 1, 5, NULL, 'knowledge', 'K1/09', NULL, NULL, NULL, '{"en":"pending","zh":"pending"}'),
  (6, 1, 6, NULL, 'knowledge', 'K2/09', NULL, NULL, NULL, '{"en":"pending","zh":"pending"}'),
  (7, 1, 7, NULL, 'heritage', 'H3/04', NULL, NULL, NULL, '{"en":"pending","zh":"pending"}'),
  (8, 1, 8, NULL, 'knowledge', 'K3/09', NULL, NULL, NULL, '{"en":"pending","zh":"pending"}'),
  (9, 1, 9, NULL, 'knowledge', 'K4/09', NULL, NULL, NULL, '{"en":"pending","zh":"pending"}'),
  (10, 1, 10, NULL, 'knowledge', 'K5/09', NULL, NULL, NULL, '{"en":"pending","zh":"pending"}'),
  (11, 1, 11, NULL, 'knowledge', 'K6/09', NULL, NULL, NULL, '{"en":"pending","zh":"pending"}'),
  (12, 1, 12, 8, 'hero', 'No.08/10', '{"th":{"front_fact":"ปาล์มถิ่นเดียวของไทย ใต้ใบมีนวลขาวเงิน พบครั้งแรกที่เขาพระแทว ภูเก็ต"}}', NULL, 'pruk', '{"en":"pending","zh":"pending"}'),
  (13, 1, 13, 9, 'hero', 'No.09/10', '{"th":{"front_fact":"กล้วยไม้เถา ญาติในป่าของวานิลลาการค้า ใบใหญ่คล้ายใบพลู พบครั้งแรกที่ดอยสุเทพ"}}', '{"th":["กลีบปากกล้วยไม้เป็นที่เกาะของแมลง","วานิลลานอกถิ่นเดิมต้องผสมเกสรด้วยมือ","พลูช้างเป็นพืชคุ้มครองตาม CITES"],"en":["An orchid''s lip is a landing pad for insects","Vanilla grown far from home is hand-pollinated","Siamese vanilla is protected by CITES"],"zh":["兰花的唇瓣是昆虫的落脚点","原产地以外的香草需人工授粉","暹罗香荚兰受CITES保护"]}', 'cattleya', '{"en":"pending","zh":"pending"}'),
  (14, 1, 14, NULL, 'secret', 'S1/01', NULL, NULL, NULL, '{"en":"pending","zh":"pending"}'),
  (15, 1, 15, NULL, 'knowledge', 'K7/09', NULL, NULL, NULL, '{"en":"pending","zh":"pending"}'),
  (16, 1, 16, 10, 'hero', 'No.10/10', '{"th":{"front_fact":"ใบกว้าง 1.5–2 เมตร ใหญ่ที่สุดในโลกของบัว ใต้ใบสีแดงมีหนาม ดอกบานกลางคืน"}}', NULL, 'bua', '{"en":"pending","zh":"pending"}'),
  (17, 1, 17, NULL, 'knowledge', 'K8/09', NULL, NULL, NULL, '{"en":"pending","zh":"pending"}'),
  (18, 1, 18, NULL, 'knowledge', 'K9/09', NULL, NULL, NULL, '{"en":"pending","zh":"pending"}'),
  (19, 1, 19, NULL, 'explorer', 'E3/03', NULL, NULL, NULL, '{"en":"pending","zh":"pending"}'),
  (20, 1, 20, NULL, 'explorer', 'E2/03', '{"th":{"front_fact":"ปรงถิ่นเดียวของไทย ขึ้นบนหน้าผาหินแกรนิต อช.เขาชะเมา–เขาวง จ.ระยอง"}}', NULL, NULL, '{"en":"pending","zh":"pending"}'),
  (21, 1, 21, 6, 'heritage', 'No.06/10', '{"th":{"front_fact":"บัวลูกผสม ดอกสีม่วงอมฟ้า ได้รับพระราชทานนามเมื่อ พ.ศ. 2555"}}', NULL, 'bua', '{"en":"pending","zh":"pending"}'),
  (22, 1, 22, 4, 'hero', 'No.04/10', '{"th":{"front_fact":"เนื้อไม้และเปลือกบดเป็นแป้งทานาคา มีสารต้านอนุมูลอิสระ ช่วยป้องกันรังสียูวี"}}', NULL, 'cattleya', '{"en":"pending","zh":"pending"}'),
  (23, 1, 23, 3, 'hero', 'No.03/10', '{"th":{"front_fact":"ปุยเส้นใยสีขาวหุ้มเมล็ด เป็นพืชเส้นใยหลักของการทอผ้าพื้นเมืองภาคเหนือ"}}', NULL, 'cattleya', '{"en":"pending","zh":"pending"}'),
  (24, 1, 24, 2, 'hero', 'No.02/10', '{"th":{"front_fact":"พืชกลุ่มเฟินโบราณ ลำต้นกลวงมีข้อปล้องที่ดึงถอดออกได้ ผิวสากเพราะมีซิลิกา"}}', NULL, 'pruk', '{"en":"pending","zh":"pending"}'),
  (25, 1, 25, 1, 'hero', 'No.01/10', '{"th":{"front_fact":"ปลายเส้นกลางใบกลายเป็นหม้อที่มีน้ำย่อย ใช้ดักแมลงเพื่อเสริมธาตุอาหาร"}}', NULL, 'pruk', '{"en":"pending","zh":"pending"}'),
  (26, 1, 26, 5, 'hero', 'No.05/10', '{"th":{"front_fact":"หลายชนิดเก็บน้ำไว้ในแอ่งกลางกอใบ เป็นแหล่งน้ำของสัตว์ตัวเล็ก"}}', NULL, 'chompu', '{"en":"pending","zh":"pending"}');

INSERT INTO season_stations (season_id, station_id, plant_id, card_template_id, host_mascot) VALUES
  (1, 1, 25, 25, 'pruk'),
  (1, 2, 24, 24, 'pruk'),
  (1, 3, 23, 23, 'cattleya'),
  (1, 4, 22, 22, 'cattleya'),
  (1, 5, 26, 26, 'chompu'),
  (1, 6, 21, 21, 'bua'),
  (1, 7, 4, 4, 'kulab'),
  (1, 8, 12, 12, 'pruk'),
  (1, 9, 13, 13, 'cattleya'),
  (1, 10, 16, 16, 'bua');

-- GP prices and stock are placeholders.

INSERT INTO rewards (name_th, name_en, name_zh, cost_gp, stock, kind, sort_order) VALUES
  ('วอลเปเปอร์/สติกเกอร์การ์ด (ดิจิทัล)', 'Card wallpaper / stickers (digital)', '卡牌壁纸/贴纸（数字）', 400, NULL, 'wallpaper', 1),
  ('ส่วนลด 10% ร้านของที่ระลึก/ร้านต้นไม้', '10% off at the souvenir or plant shop', '纪念品店/植物店九折', 800, 200, NULL, 2),
  ('เครื่องดื่ม 1 แก้ว หรือส่วนลด 15%', 'One drink or 15% off', '饮料一杯或八五折', 1300, 150, NULL, 3),
  ('พิมพ์การ์ดจริง 1 ใบ หรือเข็มกลัด', 'One printed card or a pin', '实体卡一张或徽章', 1900, 300, NULL, 4),
  ('ชุดเมล็ดพันธุ์ / ต้นไม้เล็ก', 'Seed kit / small plant', '种子包/小盆栽', 2600, 112, NULL, 5),
  ('สิทธิ์ลุ้นรางวัลใหญ่ประจำงาน', 'Entry to the grand prize draw', '大奖抽奖资格', 3200, NULL, NULL, 6),
  ('ต้นไม้', 'A tree', '一棵树苗', 9000, NULL, 'tree', 7);

-- schema.sql already has the structure of migrations 002-007 and the settings rows above are the ones
-- 004-006 add: record them as applied so tools/apply-migrations.sh leaves a fresh install alone.
-- (Shops, staff and rewards' new columns need no data here; 003/007 only back-fill existing rows.)

-- card art that ships with the app (migration 010); staff uploads replace it
UPDATE card_templates t JOIN plants p ON p.id = t.plant_id
   SET t.art_url = CASE p.scientific
         WHEN 'Kroenleinia grusonii' THEN '/assets/images/card_golden_barrel.webp'
         WHEN 'Phanera aureifolia'   THEN '/assets/images/card_phanera_golden_leaf.webp'
         WHEN 'Kerriodoxa elegans'   THEN '/assets/images/card_kerriodoxa_palm.webp'
         WHEN 'Vanilla siamensis'    THEN '/assets/images/card_vanilla_siamensis.webp'
         WHEN 'Victoria amazonica'   THEN '/assets/images/card_victoria_lily.webp'
       END
 WHERE p.scientific IN ('Kroenleinia grusonii', 'Phanera aureifolia', 'Kerriodoxa elegans', 'Vanilla siamensis', 'Victoria amazonica');

-- card art of the station cards 1-6 (migration 011); staff uploads replace it
UPDATE card_templates t JOIN plants p ON p.id = t.plant_id
   SET t.art_url = CASE p.scientific
         WHEN 'Nepenthes mirabilis'                  THEN '/assets/images/card_s1_nepenthes.webp'
         WHEN 'Equisetum diffusum'                   THEN '/assets/images/card_s2_horsetail.webp'
         WHEN 'Gossypium herbaceum'                  THEN '/assets/images/card_s3_cotton.webp'
         WHEN 'Naringi crenulata'                    THEN '/assets/images/card_s4_thanaka.webp'
         WHEN 'Bromeliaceae (species to be chosen)'  THEN '/assets/images/card_s5_bromeliad.webp'
         WHEN 'Nymphaea ''Queen Sirikit'''           THEN '/assets/images/card_s6_waterlily.webp'
       END
 WHERE p.scientific IN ('Nepenthes mirabilis', 'Equisetum diffusum', 'Gossypium herbaceum', 'Naringi crenulata',
                        'Bromeliaceae (species to be chosen)', 'Nymphaea ''Queen Sirikit''');

INSERT INTO schema_version (version) VALUES ('1.0.1'), ('1.0.2'), ('1.0.3'), ('1.0.4'), ('1.0.5'), ('1.0.6'), ('1.0.7'), ('1.0.8'), ('1.0.9'), ('1.0.10'), ('1.0.11'), ('1.0.12'), ('1.0.13'), ('1.0.14'), ('1.0.15'), ('1.0.16'), ('1.0.17'), ('1.0.18'), ('1.0.19'), ('1.0.20'), ('1.0.21'), ('1.0.22'), ('1.0.23'), ('1.0.24');
