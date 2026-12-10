// Every page that is "done" in PROGRESS.md gets a row here (name = handoff/design/screenshots/<name>.webp).
// route is opened with ?fixture=design&visual=1&lang=th. kind: mobile 390×844, admin 1425 wide full page,
// element = compare only the element [data-visual-root] (components shown alone under /lab/design).
// New rows: add a file e2e/visual/rows/<Name>.json (one VisualPage object, or an array) instead of editing this
// list, so parallel work never overwrites someone else's row. They are added before StyleGuide, sorted by name.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
export interface VisualPage {
  name: string;
  route: string;
  kind?: 'mobile' | 'admin' | 'element' | 'custom';
  viewport?: { width: number; height: number };
  /** extra wait (ms) after fonts are ready, e.g. for images in a game */
  wait?: number;
  /** the design screenshot was taken before Prompt loaded: compare layout with the same fallback font */
  designFont?: 'fallback';
  /** time (s) to freeze SVG SMIL animations at: the design screenshots froze CSS animations only, so the
   *  rays behind StatusScreen were caught mid-turn. Found with tools/find-smil.mjs. Default 0.6. */
  smil?: number;
  /** the design screenshot was captured with animations off (resting state) instead of frozen at 0.6 s */
  anim?: 'off';
  /** extra rectangles (screenshot px) that cannot be compared */
  masks?: { x: number; y: number; width: number; height: number }[];
  /** shown in the report */
  note?: string;
}

const LISTED: VisualPage[] = [
  // phase 0
  { name: 'StatusScreen', route: '/lab/design/StatusScreen', smil: 22.615 },
  { name: 'ErrQR', route: '/err/qr', smil: 0.965 },
  { name: 'ErrReplay', route: '/err/replay', smil: 54.295 },
  { name: 'ErrRunExpired', route: '/err/run-expired', smil: 39.305 },
  { name: 'ErrOffline', route: '/err/offline', smil: 54.29 },
  { name: 'ErrStationClosed', route: '/err/station-closed', smil: 39.3 },
  { name: 'ErrCheckinExpired', route: '/err/checkin-expired', smil: 39.3 },
  { name: 'ErrGroupCode', route: '/join/invalid', smil: 10.985 },
  { name: 'ErrNotFound', route: '/404', smil: 39.3 },
  { name: 'PayFailed', route: '/start/pay/failed', smil: 54.29 },
  { name: 'GameHUD', route: '/lab/design/GameHUD', kind: 'element' },
  { name: 'TabBar', route: '/lab/design/TabBar', kind: 'element' },
  { name: 'GamePause', route: '/lab/design/GamePause' },
  { name: 'GamePauseWalk', route: '/lab/design/GamePauseWalk' },
  { name: 'GameTimeUp', route: '/lab/design/GameTimeUp' },
  { name: 'G5Pipes', route: '/lab/pipes?mode=medium', wait: 300 },
  // phase 1 (props from the design: ?kind= / ?mode= are read only in fixture mode)
  { name: 'Main', route: '/', anim: 'off', note: 'owner, 2026-12-08: a sound on/off button top left, the TH/EN/中文 buttons are one dropdown, "ไปกันเลย!" and the sign-in link are gone (sign-in is on Mode for signed-out players), so the header and the space under the buttons differ from the design; design screenshot = animations off (shine centred, mascot/cards not bobbing); rest = design font (not Prompt)' },
  { name: 'Login', route: '/login', masks: [{ x: 60, y: 778, width: 270, height: 42 }], note: 'mask = prototype chip (not built, docs/11); rest = design font (not Prompt)' },
  { name: 'LoginPick', route: '/login/pick', note: 'layout equal; rest = design font (not Prompt)' },
  { name: 'Mode', route: '/start/mode', masks: [{ x: 80, y: 778, width: 230, height: 42 }], note: 'mask = prototype chip (not built, docs/11); rest = design font (not Prompt, buttons fell back to serif)' },
  { name: 'Register', route: '/start/register', note: 'layout equal (input/OTP/age/consents/button edges within 1–5 px, the drift = label line heights); rest = design font (not Prompt: Thai fallback, buttons fell back to serif)' },
  { name: 'Payment', route: '/start/pay?kind=team', masks: [{ x: 98, y: 777, width: 194, height: 44 }], note: 'mask = prototype "ต้นแบบ:" link (not built, docs/11 A; its 38 px slot holds the status line); PromptPay QR masked in the page (data-visual-mask: real QR of the gateway payload); rest = design font (not Prompt)' },
  { name: 'PaySchool', route: '/start/pay?kind=school', masks: [{ x: 98, y: 777, width: 194, height: 44 }, { x: 60, y: 114, width: 270, height: 72 }], note: 'masks = prototype "ต้นแบบ:" link (docs/11 A) and the amount: the design sample shows 400 ฿ for a school of 30 while its own price is 60 ฿/seat (= 1,800 ฿, from settings); QR masked in the page; rest = design font (not Prompt)' },
  { name: 'PaySuccess', route: '/start/pay/success', note: 'invite QR masked in the page (data-visual-mask: real QR of <origin>/join?code=4K7Q2M, the design shows a placeholder); layout equal within 3–7 px (title line heights); rest = design font (not Prompt)' },
  { name: 'Tutorial', route: '/tutorial' },
  { name: 'Permissions', route: '/permissions' },
  { name: 'Preload', route: '/map?preload=1', anim: 'off', note: 'no page any more (owner, 2026-12-08): the same parts as a popup over the map, so this is far from the full-page design by design' },
  { name: 'JoinGroup', route: '/join?code=4K7Q2M', masks: [{ x: 100, y: 776, width: 190, height: 46 }], note: 'code prefilled from ?code= (real behaviour); masked: the design "ต้นแบบ:" link (not built, docs/11 A), its 34 px slot holds the error line' },
  { name: 'GroupHost', route: '/group/1', masks: [{ x: 256, y: 86, width: 108, height: 106 }], note: 'masked: invite QR (real QR of <origin>/join?code=…, the design draws a stylised 21×21 pattern)' },
  // phase 2 (agents tune route/smil/wait/masks/note of their rows)
  { name: 'MapScreen', route: '/map', anim: 'off', masks: [{ x: 205, y: 12, width: 118, height: 58 }], note: 'owner, 2026-12-09: the real glasshouse area drawn from OpenStreetMap (map_greenhouse, tools/greenhouse-map.mjs) instead of the design map, stations at their real lat/lng; one screen, no scrolling, a home button top left; the map fills its frame (zoomed so every station shows) and a tapped station opens a popup with a close cross instead of the card under the map, so it is far from the design by design; design screenshot = animations off (coin full width, spot squares unrotated, no ping halos); masked: GP pill (design sample 520 on this page vs the shared fixture 1,940); 3.78% until fixtures/auth.ts GET /me/run/current has stations 7, 8, 10 passed (2.50% measured with them); you-are-here dot = fixture position (design spot); rest = design font (not Prompt)' },
  { name: 'Scanner', route: '/scan', masks: [{ x: 16, y: 512, width: 358, height: 308 }, { x: 262, y: 14, width: 114, height: 56 }], note: 'owner, 2026-12-08: the frame takes the room left in the middle and its size follows the screen height (page not zoomed), so its place differs from the design; masked: the "ต้นแบบ: จำลองผลสแกน" panel (not built, docs/11 A; its 308 px slot holds the status line) and the torch button (shown only when the camera track supports torch; no camera in visual mode); camera off in visual mode = background photo as in the design; go button kept on screen (design font made the input push it 18 px past the edge); rest = design font (not Prompt)' },
  { name: 'Station', route: '/station/9', note: 'layout equal (header, hero, facts, tiles within 0–2 px, tiles 2 px shorter from line height); mystery card = PlantCard cover (masked); rest = design font (not Prompt: looped Thai, Arial digits)' },
  { name: 'GameIntro', route: '/station/9/intro', note: 'owner, 2026-12-08: no countdown circle on the page any more (it counts 3-2-1 over the page after เริ่ม!), no framed panel either (owner, 2026-12-08): the host stands in the middle with the tip in a bubble above it, so the middle differs from the design; pills, title, tiles and button as in the design; rest = design font (not Prompt)' },
  { name: 'Intro01', route: '/station/1/intro?mode=medium', anim: 'off', note: 'design screenshot = animations off (rays at 0°, no ping/pulse): 24.5% frozen at 0.6 s vs 5% with animation:none; rest = design font (Prompt is wider: tile 3 label wraps to 2 lines)' },
  { name: 'Intro02', route: '/station/2/intro?mode=medium', note: 'owner, 2026-12-08: no countdown circle on the page any more (it counts 3-2-1 over the page after เริ่ม!), no framed panel either (owner, 2026-12-08): the host stands in the middle with the tip in a bubble above it, so the middle differs from the design; pills, title, tiles and button as in the design; rest = design font (not Prompt)' },
  { name: 'Intro03', route: '/station/3/intro?mode=medium', note: 'owner, 2026-12-08: no countdown circle on the page any more (it counts 3-2-1 over the page after เริ่ม!), no framed panel either (owner, 2026-12-08): the host stands in the middle with the tip in a bubble above it, so the middle differs from the design; pills, title, tiles and button as in the design; rest = design font (not Prompt)' },
  { name: 'Intro04', route: '/station/4/intro?mode=medium', note: 'owner, 2026-12-08: no countdown circle on the page any more (it counts 3-2-1 over the page after เริ่ม!), no framed panel either (owner, 2026-12-08): the host stands in the middle with the tip in a bubble above it, so the middle differs from the design; pills, title, tiles and button as in the design; rest = design font (not Prompt)' },
  { name: 'Intro05', route: '/station/5/intro?mode=medium', note: 'owner, 2026-12-08: no countdown circle on the page any more (it counts 3-2-1 over the page after เริ่ม!), no framed panel either (owner, 2026-12-08): the host stands in the middle with the tip in a bubble above it, so the middle differs from the design; pills, title, tiles and button as in the design; rest = design font (not Prompt)' },
  { name: 'Intro06', route: '/station/6/intro?mode=medium', note: 'owner, 2026-12-08: no countdown circle on the page any more (it counts 3-2-1 over the page after เริ่ม!), no framed panel either (owner, 2026-12-08): the host stands in the middle with the tip in a bubble above it, so the middle differs from the design; pills, title, tiles and button as in the design; rest = design font (not Prompt)' },
  { name: 'Intro07', route: '/station/7/intro?mode=medium', note: 'owner, 2026-12-08: no countdown circle on the page any more (it counts 3-2-1 over the page after เริ่ม!), no framed panel either (owner, 2026-12-08): the host stands in the middle with the tip in a bubble above it, so the middle differs from the design; pills, title, tiles and button as in the design; rest = design font (not Prompt)' },
  { name: 'Intro08', route: '/station/8/intro?mode=medium', note: 'owner, 2026-12-08: no countdown circle on the page any more (it counts 3-2-1 over the page after เริ่ม!), no framed panel either (owner, 2026-12-08): the host stands in the middle with the tip in a bubble above it, so the middle differs from the design; pills, title, tiles and button as in the design; rest = design font (not Prompt)' },
  { name: 'Intro09', route: '/station/9/intro?mode=medium', note: 'owner, 2026-12-08: no countdown circle on the page any more (it counts 3-2-1 over the page after เริ่ม!), no framed panel either (owner, 2026-12-08): the host stands in the middle with the tip in a bubble above it, so the middle differs from the design; pills, title, tiles and button as in the design; rest = design font (not Prompt)' },
  { name: 'Intro10', route: '/station/10/intro?mode=medium', note: 'owner, 2026-12-08: no countdown circle on the page any more (it counts 3-2-1 over the page after เริ่ม!), no framed panel either (owner, 2026-12-08): the host stands in the middle with the tip in a bubble above it, so the middle differs from the design; pills, title, tiles and button as in the design; rest = design font (not Prompt)' },
  { name: 'SignScan', route: '/sign/9', note: 'plant 9 = ใบสีทอง (design sample)' },
  { name: 'AdminLogin', route: '/admin/login', kind: 'admin', note: 'the design 2FA field (รหัสยืนยัน 6 หลัก) is not built: the server has no 2FA, so the card is 84 px shorter and the button/footnote sit ~42 px off (≈2%); rest = title/labels/button in a serif fallback in the design (Prompt not loaded)' },
  { name: 'AdminStations', route: '/admin/stations', kind: 'admin', viewport: { width: 1425, height: 1000 }, masks: [{ x: 273, y: 821, width: 1100, height: 194 }, { x: 92, y: 338, width: 40, height: 28 }], note: 'masks = coordinate rows 2–6 (data: the design lists a sample of stations 1/7/10 + 3 outdoor spots, the page lists every station in order, then the 3 explorer spots) and the "ตรวจสอบ" queue badge (live count); rest = design headings/menu in a serif fallback (Prompt not loaded), body text Sarabun' },
  { name: 'AdminQRPrint', route: '/admin/stations/qr-print', kind: 'admin', viewport: { width: 794, height: 1123 }, note: 'QR masked in the page (data-visual-mask: real signed code, the design draws a placeholder); boxes equal (header line, cards, text column x); rest = headings in a serif fallback in the design (Prompt not loaded) + the screen-only date/print toolbar beside ‹ กลับ' },
  { name: 'FallbackNotice', route: '/station/8/fallback', anim: 'off' },
  { name: 'Result', route: '/station/9/result', masks: [{ x: 90, y: 778, width: 210, height: 44 }], note: 'masked: the design "ต้นแบบ:" link (not built, docs/11 A; its 38 px slot holds the run-complete button / flagged note); visual mode skips the staged reveal and shows the final card with the design animations (reveal/float/pop at 0.6 s); layout equal (title, steps, pills, buttons within 0–2 px); rest = design font (not Prompt: looped Thai, Arial digits/✦)' },
  { name: 'BonusQuiz', route: '/cards/9/quiz?pick=0', note: '?pick=0 (fixture only) answers the first choice = the design state (right answer, confetti); layout equal (header, question, options, result line, map button edges match); rest = design font (not Prompt; Prompt 3.82% is the best of tools/try-fonts)' },
  { name: 'Collection', route: '/cards', anim: 'off', note: 'design screenshot = animations off (holo frame at 0%, no glow, locks still): 8.5% frozen vs 4.35% off; the design desktop scrollbar under the tabs is drawn as a 15 px scroll indicator (phones have overlay scrollbars); tiles/borders within 0–1 px; rest = design font (not Prompt: tab labels fell back to serif, so tab/season pill widths differ)' },
  { name: 'CardDetail', route: '/cards/7' },
  { name: 'G7RootMaze', route: '/lab/rootmaze?mode=medium', wait: 300, note: 'preset = design maze, level 2/3, 2 hearts, 0:29, root drawn with the design draw animation, -1 ♥ mark; layout equal (HUD, frame, rocks, root, mark, bottom bar); rest = design font (not Prompt: Leelawadee 1.08%)' },
  { name: 'GameAR', route: '/lab/rainforest_ar?mode=medium', wait: 300, masks: [{ x: 0, y: 0, width: 200, height: 36 }], note: 'mask = prototype "ต้นแบบ: ถ้าเดินระหว่างเล่น" link (not built, docs/11); camera = the design photo in preset; rest = design font (Leelawadee, not Prompt): box edges equal' },
  { name: 'FBRainforest', route: '/lab/fb_rainforest?mode=medium', wait: 300, note: 'found rings, +1, magnifier, tiles equal; rest = the 4 hidden pictures still to find (drawn by the game, not in the design) + design font (not Prompt)' },
  { name: 'G4FolkSwipe', route: '/lab/folkswipe?mode=medium', wait: 300, note: 'box edges equal (HUD, card stack mid-swipe, bins, footer; HUD/footer pills differ only by text width); rest = design font (not Prompt: looped Thai, lighter weight)' },
  { name: 'G1Pitcher', route: '/lab/pitcher?mode=medium', wait: 300, smil: 0.967, note: 'smil = insect positions of the design (SMIL flight paths, tools/find-smil.mjs); layout equal (HUD, field, pot, badges, footer); rest = design font (not Prompt: HUD digits, badges, footer text, +40)' },
  { name: 'GamePollinator', route: '/lab/pollinator?mode=medium', wait: 300, note: 'preset = design state (4/10, 2 of 3 hearts, 0:38, 3 orchids, bee mid-flight, +1, pollen); frame, background, bottom bar edges equal (HUD row 78 px as in the design); 3.31%: HUD 1.25% = shared GameHUD vs this screen (pause 48 vs 54 px content-box, score 21 vs 22 px + other icon, timer without the beat, hearts 24 vs 26 px), orchid/bee sprites resample ~1 px differently, rest = design font (not Prompt)' },
  { name: 'G6LotusPuzzle', route: '/lab/lotuspuzzle?mode=medium', wait: 300, note: 'preset = design board (pieces 4/5 swapped, piece 7 sliding in, gap at cell 8), 24 moves, 1:48; board, tiles, checks, preview, buttons equal; rest = design font (not Prompt; no tried font matches, best Noto Sans Thai 2.90%) — box widths follow the text. HUD shows 5/8 (pieces actually in place) where the mock-up says 6/8' },
  // shop (Thai only) · fixtures: web/src/api/fixtures/shop.ts
  { name: 'ShopLogin', route: '/shop/login', note: 'layout equal (mascot, fields, button within 1–3 px); rest = design font (Prompt/Sarabun not loaded in the design screenshot: Thai fallback, serif digits)' },
  { name: 'ShopScan', route: '/shop/scan', masks: [{ x: 18, y: 768, width: 354, height: 56 }, { x: 236, y: 660, width: 138, height: 32 }], note: 'masks = the prototype "จำลอง: สแกนสำเร็จ" button and "จำลอง: สแกนไม่ผ่าน" link (docs/11 A, not built; the link slot holds ออกจากระบบ); camera off in visual mode; placeholder = real short-code format (7F3K-9Q2M); boxes equal; rest = design font (not Prompt/Sarabun)' },
  { name: 'ShopConfirm', route: '/shop/confirm/DEMO1500', note: 'the design 3 sample bill buttons (40/120/250) are one bill field of the same box (a real bill is any amount; fixture value 120); boxes equal (card, field, summary, buttons); rest = design font (not Prompt/Sarabun: serif digits)' },
  { name: 'ShopError', route: '/shop/confirm/EXP1RED0', note: 'fixture code EXP1RED0 = 410 REDEEM_EXPIRED; boxes equal (cards within 1–2 px); rest = design font (not Prompt/Sarabun)' },
  { name: 'ShopHistory', route: '/shop/history', note: 'fixture = the design day (4 ธ.ค., 23 รายการ, 690 ฿, the 7 rows drawn); rows/cards equal; date chip 6 px wider (Prompt); rest = design font (not Prompt/Sarabun)' },
  { name: 'G3CottonPlant', route: '/lab/cotton?mode=medium', wait: 300, note: 'preset = water stage (dig/sow done, 2/5, 1:22), gauge 62 % pouring, อีกนิด!; frame, can, drops, gauge, tabs, buttons equal; rest = design font (not Prompt): glyphs and text width of HUD pills' },
  { name: 'G3CottonCare', route: '/lab/cotton?mode=medium&phase=care', wait: 300, note: '&phase=care is read by the game only in fixture mode; preset = harvest stage (4/5, 0:41, fluff 3/6), design bolls/worm/weed/+1 ปุย; plant, bolls, chips, buttons equal; rest = design font (not Prompt)' },
  { name: 'Rewards', route: '/rewards', wait: 300, note: 'owner, 2026-12-08: "too big, fills the page": smaller balance strip, stepper and prize tiles (with names) under two small headings, so far from the design by design; rest = design font (not Prompt)' },
  { name: 'ShopList', route: '/rewards/shops', wait: 300, masks: [{ x: 262, y: 14, width: 114, height: 56 }], note: 'masked: GP pill (design sample 1,860 on this page vs 1,940 on Rewards/GPHistory from the same fixture); box edges equal (header, tiles, heading, rows within 0–1 px); rest = design font (not Prompt: looped Thai, Arial digits)' },
  { name: 'RedeemQR', route: '/rewards/redeem/K7Q2M4XPdesign0sample0token0for0visual0test', wait: 300, note: 'masked in the page (data-visual-mask): the real QR of the token + its XXXX-XXXX short code (the design shows a placeholder) and the live countdown text; rest = design font (not Prompt)' },
  { name: 'GPHistory', route: '/rewards/history', wait: 300, kind: 'custom', viewport: { width: 390, height: 844 }, note: 'design screenshot = the 390 px page cropped to 375×875 (cards cut at the right edge): compared at 390 wide, full page' },
  { name: 'RunComplete', route: '/run/complete', wait: 300, masks: [{ x: 90, y: 470, width: 210, height: 44 }], note: 'masked: the run-bonus chip (+200 all 10 stations; 02-screens row 42 asks for the bonuses, the design has no slot for them); layout equal (title, mascots, score card, GP row, buttons); rest = design font (not Prompt)' },
  { name: 'ARPhoto', route: '/run/photo', wait: 300, note: 'camera off in visual mode = the design still (bg_start); +/- sticker buttons added at left (pinch alternative, WCAG 2.5.1; not in the design, ~1% of the diff); layout equal (frame, back, hint pill, Pruk, badge, bar); rest = design font (not Prompt)' },
  { name: 'G10Butterfly', route: '/lab/butterfly_ar?mode=medium', wait: 300, smil: 0.95, note: 'preset = mission 2/3 orange, 5/10, 0:33, the 4 design butterflies with the design SMIL flight (frozen at 0.95 s, found with tools/find-smil.mjs), lock ring, +1; camera = the design photo; HUD, mission panel, sights, bubble, buttons equal; rest = design font (not Prompt: best Leelawadee 2.06%) — pill/button widths follow the text' },
  { name: 'StyleGuide', route: '/lab/design/StyleGuide', kind: 'custom', viewport: { width: 1200, height: 900 } },
];

const ROWS_DIR = join(fileURLToPath(new URL('.', import.meta.url)), 'rows');
function fileRows(): VisualPage[] {
  let files: string[];
  try {
    files = readdirSync(ROWS_DIR).filter((f) => f.endsWith('.json')).sort();
  } catch {
    return [];
  }
  return files.flatMap((f) => {
    const v = JSON.parse(readFileSync(join(ROWS_DIR, f), 'utf8')) as VisualPage | VisualPage[];
    return Array.isArray(v) ? v : [v];
  });
}

const extra = fileRows().filter((r) => !LISTED.some((l) => l.name === r.name));
const guide = LISTED.findIndex((r) => r.name === 'StyleGuide');
export const PAGES: VisualPage[] = guide < 0 ? [...LISTED, ...extra] : [...LISTED.slice(0, guide), ...extra, ...LISTED.slice(guide)];
