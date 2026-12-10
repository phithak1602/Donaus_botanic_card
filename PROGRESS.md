# PROGRESS · Botanic Card Quest

สถานะงานตาม `handoff/docs/12-build-plan.md` · ✅ เสร็จ · 🟡 ทำแล้วบางส่วน · ⬜ ยังไม่ทำ
คอลัมน์ "visual" = % พิกเซลต่างจาก `handoff/design/screenshots` (เกณฑ์ ≤ 3%) จาก `npm run visual` ล่าสุด

## ระยะ 0 · โครงโปรเจกต์

| งาน | สถานะ | หมายเหตุ |
|---|---|---|
| npm workspaces shared / web / server, ESLint, Prettier, Vitest, Playwright | ✅ | |
| `shared/src/rules` + unit test ทุกข้อใน 04 | ✅ | 51 tests |
| server: config (.env + zod), mysql2 pool UTC, `/api/health`, esbuild → `dist/server.js`, create-admin | ✅ | |
| ฐานข้อมูล XAMPP: `botanic_card_quest` + `_test` import schema+seed, server อ่าน settings | ✅ | |
| web: Vite, Router, i18next 3 ภาษา, ฟอนต์, tokens, keyframes, config.js | ✅ | |
| คอมโพเนนต์ GameButton, Panel, BackButton, GameImage, TabBar, GameHUD, StatusScreen, GamePause, GameTimeUp | ✅ | |
| PlantCard จาก template (6 ระดับ หน้า/หลัง/คว่ำ 3 ภาษา, `/lab/card`) | ✅ | ดู DECISIONS |
| Game Lab `/lab`, `/lab/:gameId`, `/lab/card`, `/lab/design/:name` + เกม pipes | ✅ | |
| คิวออฟไลน์ IndexedDB + OfflineSync | ✅ | ต่อกับ POST /plays ในระยะ 3 |
| ระบบ visual (fixture / visual mode, screens.spec, card.spec, report) | ✅ | |
| `npm run build` → web/dist + server/dist/server.js | ✅ | PWA sw.js + precache · rollup = wasm (DECISIONS) |
| pm2 บนเครื่อง dev | ✅ | `npx pm2 start server/ecosystem.config.cjs` → `/api/health` = `{ok:true, db:true}` |
| server test (vitest + supertest + ฐาน `_test`) | ✅ | 7 tests |
| e2e Game Lab: pipes เล่นจบ 3 ระดับ | ✅ | `npm run e2e` |
| e2e เส้นทางผู้เล่นระยะ 1 (คนเดียว th/en/zh, ทีม 4 คน, ที่นั่งเต็ม, โรงเรียนใบแจ้งหนี้, เด็ก <15, หลายผู้เล่นต่อเบอร์) | ✅ | `npm run e2e:flows` 7 passed |
| server integration tests | ✅ | 108 tests (ระยะ 1–3) |
| เกณฑ์ระยะ 6: เปลี่ยนพืชของสถานีผ่านหลังบ้าน → เกมใช้ภาพ/ข้อมูลใหม่ · เปลี่ยนอัตรา GP → แลกครั้งถัดไปใช้อัตราใหม่ QR เดิมคงอัตราเดิม | ✅ | `server/test/phase6-acceptance.test.ts` |
| e2e เกณฑ์ระยะ 4: รอบเต็ม 10 สถานี × 3 ระดับ กับ API + MySQL จริง (กล้องถูกปฏิเสธ → สลับเกมสำรองเอง, เล่นซ้ำ/เพดาน, โบนัสครบ/ขั้น 10/ชุด 25 ชนิด, GP = sum(gp_ledger)) | ✅ | `e2e/flows/fullrun.spec.ts` 3/3 · flows ทั้งชุด 11/11 |

## หน้า (route · ไฟล์ดีไซน์ · ระยะ · สถานะ · visual)

| ระยะ | หน้า | route | สถานะ | visual |
|---|---|---|---|---|
| 0 | StyleGuide | /lab/design/StyleGuide | ✅ | 12.23 ⚠ฟอนต์ในภาพดีไซน์เป็นตัวมีเชิง |
| 0 | StatusScreen | /lab/design/StatusScreen | ✅ | 2.26 |
| 0 | GameHUD | /lab/design/GameHUD | ✅ | 4.34 ⚠ฟอนต์ (Leelawadee 1.24) |
| 0 | TabBar | /lab/design/TabBar | ✅ | 6.39 ⚠ฟอนต์ |
| 0 | PlantCard | /lab/card | ✅ | card.spec |
| 1 | Main | / | ✅ | 6.7 ⚠ฟอนต์ |
| 1 | Login | /login | ✅ | 5.1 ⚠ฟอนต์ |
| 1 | LoginPick | /login/pick | ✅ | 4.4 ⚠ฟอนต์ |
| 1 | Mode | /start/mode | ✅ | 4.6 ⚠ฟอนต์ |
| 1 | Register | /start/register | ✅ | 9.5 ⚠ฟอนต์ |
| 1 | Payment (+PaySchool) | /start/pay | ✅ | 6.2 / 5.6 ⚠ฟอนต์ |
| 1 | PaySuccess | /start/pay/success | ✅ | 9.5 ⚠ฟอนต์ |
| 1 | PayFailed | /start/pay/failed | ✅ | 3.49 ⚠ฟอนต์ |
| 1 | Tutorial | /tutorial | ✅ | 1.95 |
| 1 | Permissions | /permissions | ✅ | 3.9 ⚠ฟอนต์ |
| 1 | Preload | /preload | ✅ | 4.4 ⚠ฟอนต์ |
| 1 | JoinGroup | /join | ✅ | 2.42 |
| 1 | GroupHost | /group/:groupId | ✅ | 5.9 ⚠ฟอนต์ |
| 1 | ErrGroupCode | /join/invalid | ✅ | 3.66 ⚠ฟอนต์ |
| 2 | MapScreen | /map | ✅ | 2.50 |
| 2 | Scanner | /scan | ✅ | 2.97 |
| 2 | Station | /station/:id | ✅ | 5.5 ⚠ฟอนต์ |
| 2 | GameIntro (Intro01–10) | /station/:id/intro | ✅ | GameIntro 3.4 · Intro03/05/07/08 ≤3 · อื่น 3.3–5.0 ⚠ฟอนต์ |
| 2 | SignScan | /sign/:plantId | ✅ | 2.97 |
| 2 | ErrQR, ErrReplay, ErrRunExpired, ErrOffline, ErrStationClosed, ErrCheckinExpired, ErrNotFound | /err/:kind, /404 | ✅ | QR 2.96 · Replay 3.03 · RunExpired 2.87 · Offline 2.08 · StationClosed 3.02 · CheckinExpired 3.47 · NotFound 2.72 |
| 2 | AdminLogin, AdminStations, AdminQRPrint | /admin/login, /admin/stations, /admin/stations/qr-print | ✅ | 3.11 / 3.68 / 4.51 ⚠ฟอนต์ในภาพดีไซน์เป็นตัวมีเชิง |
| 3 | GamePause / GamePauseWalk / GameTimeUp | overlay | ✅ | 4.41 / 9.42 ⚠ฟอนต์ / 2.96 |
| 3 | FallbackNotice | /station/:id/fallback | ⬜ | |
| 3 | Result | /station/:id/result | ✅ | visual 3.13 ⚠ฟอนต์ |
| 3 | BonusQuiz | /cards/:id/quiz | ✅ | visual 3.82 ⚠ฟอนต์ |
| 3 | Collection | /cards | ✅ | visual 4.35 ⚠ฟอนต์ |
| 3 | CardDetail | /cards/:id | ✅ | visual 0.44 |
| 4 | RunComplete | /run/complete | ✅ | visual 3.84 ⚠ฟอนต์ |
| 4 | ARPhoto | /run/photo | ✅ | visual 2.53 |
| 4 | ExplorerAlert / ExplorerAR | /explore/:spotId | ✅ | visual 2.52 / 2.88 · ผลแสดงในหน้า ExplorerAR |
| 5 | Rewards, ShopList, RedeemQR, GPHistory | /rewards… | ✅ | visual RedeemQR 2.59 · Rewards 3.82 · ShopList 5.06 · GPHistory 7.47 (⚠ฟอนต์ทั้งหมด ขอบกล่องตรง) |
| 5 | ShopLogin, ShopScan, ShopConfirm, ShopError, ShopHistory | /shop… | ✅ | visual 3.67–4.89 ⚠ฟอนต์ (ขอบกล่องตรง) · e2e flows shop ✅ |
| 5 | Leaderboard | /leaderboard | ✅ | visual 4.08 ⚠ฟอนต์ (ขอบกล่องตรง) |
| 5 | DuelLobby, DuelHistory, DuelRoom, DuelMatching, DeckBuilder, DuelPick, DuelReveal, DuelArena, DuelSuddenDeath, DuelResult, DuelLose | /duel… | ✅ | DuelLobby ⚠ 4.33 · DuelHistory ⚠ 4.33 · DeckBuilder ⚠ 3.47 (ฟอนต์ เส้นขอบตรงทุกจุด) · DuelRoom ✅ 2.90 · DuelMatching ✅ 2.54 · DuelReveal ✅ 0.95 · DuelArena ✅ 2.95 · DuelPick ⚠ 4.23 · DuelSuddenDeath ⚠ 3.86 · DuelLose ⚠ 4.18 · DuelResult ⚠ 6.27 (ฟอนต์ + อักษรย่อชื่อ fixture "นัก"/"ใบ" layout ตรง 1–2px) · e2e `e2e/flows/duel.spec.ts` บอท + ห้องเพื่อนสองเบราว์เซอร์ 2/2 · ไม่มีภาพดีไซน์ L10n EN/ZH ให้เทียบ (ตรวจในเบราว์เซอร์แล้ว) |
| 5 | Profile, RunHistory, Settings, Legal | /me… /legal/:doc | ✅ | visual Profile 3.90 · Settings 3.31 · RunHistory 5.54 · Legal 6.42 (⚠ฟอนต์ ขอบกล่องตรง) |
| 6 | AdminLogin, AdminDashboard, AdminCards, AdminCardEdit, AdminShops, AdminFinance, AdminReview, AdminSettings | /admin… | 🟡 | AdminShops ✅ visual 2.46 · AdminReview ✅ 2.19 · AdminCards ⚠ 4.70 · AdminCardEdit ⚠ 4.15 (ฟอนต์ แถวตรง ≤1px) · AdminDashboard ⚠ 4.21 · AdminFinance ⚠ 4.11 · AdminSettings ⚠ 4.67 (ฟอนต์ + ส่วนที่เพิ่ม ขอบ 0–1px) |

## มินิเกม 19 เกม (logic + test · Game Lab 3 ระดับ · visual · e2e)

| เกม | สถานี | logic+test | Lab 3 ระดับ | visual | e2e |
|---|---|---|---|---|---|
| pitcher | 1 | ✅ | ✅ | ✅ 2.00 | ✅ |
| leafseeker | 2 | ✅ | ✅ | ✅ 2.15 (พื้นที่ 3D mask) | ✅ |
| cottoncatch | 3 | ✅ | ✅ | ไม่มีภาพดีไซน์ (เกมใหม่ 2026-12-10) | ✅ |
| folkswipe | 4 | ✅ | ✅ | ⚠ 3.67 ฟอนต์ | ✅ |
| pipes | 5 | ✅ | ✅ | ✅ 1.27 | ✅ |
| lotuspuzzle | 6 | ✅ | ✅ | ⚠ 3.10 ฟอนต์ | ✅ |
| rootmaze | 7 | ✅ | ✅ | ✅ 1.42 | ✅ |
| rainforest_ar | 8 | ✅ | ✅ | ✅ 1.70 | ✅ |
| pollinator | 9 | ✅ | ✅ | ⚠ 3.31 (HUD ดีไซน์ต่างจาก GameHUD + ฟอนต์) | ✅ |
| butterfly_ar | 10 | ✅ | ✅ | ✅ 2.80 | ✅ |
| explorer_lens | ◇ | ✅ | ✅ | ✅ AR 2.88 · Alert 2.52 | ✅ |
| fb_quiz | สำรอง | ✅ | ✅ | ⚠ 3.58 ฟอนต์ | ✅ |
| fb_spotdiff | สำรอง | ✅ | ✅ | ✅ 1.83 | ✅ |
| fb_frog | สำรอง | ✅ | ✅ | ✅ 1.71 | ✅ |
| fb_camwater | สำรอง | ✅ | ✅ | ✅ 1.48 | ✅ |
| fb_rainforest | สำรอง | ✅ | ✅ | ✅ 2.68 | ✅ |
| fb_orchidmatch | สำรอง | ✅ | ✅ | ✅ 1.61 | ✅ |
| fb_lotusload | สำรอง | ✅ | ✅ | ✅ 1.08 | ✅ |
| fb_planthome | สำรอง | ✅ | ✅ | ✅ 2.76 | ✅ |

สูตรขั้นของทั้ง 19 เกมอยู่ใน `shared/src/rules/steps/` และมี unit test แล้ว

## API (handoff/docs/07-api.md)

| endpoint | ระยะ | สถานะ |
|---|---|---|
| GET /api/health | 0 | ✅ |
| GET /settings/public | 0 | ✅ |
| POST /auth/otp, /auth/verify, /auth/select-player | 1 | ✅ |
| POST /users · PATCH /me · DELETE /me | 1 | ✅ |
| POST /orders · GET /orders/:id · POST /webhooks/payment | 1 | ✅ |
| GET /groups/by-code/:code · POST /groups/:id/join · GET /groups/:id | 1 | ✅ |
| GET /me/run/current · GET /stations | 2 | ✅ |
| POST /checkins · GET /stations/:id/brief | 2 | ✅ |
| POST /plays · POST /explore/:spotId/plays (+GET /explore/spots) | 3, 4 | ✅ |
| GET /me/cards · GET /cards/:id · POST /cards/:id/quiz | 3 | ✅ |
| GET /me/gp-ledger · GET /rewards · GET /shops | 5 | ✅ |
| POST /redemptions · GET /redemptions/:token (+cancel, Socket.IO /redemptions) | 5 | ✅ |
| GET /leaderboard · POST /reports/nickname | 5 | ✅ (16 tests) |
| GET /me/runs · GET /me/runs/:id/receipt.pdf · GET /me/stats · GET /legal/:doc | 5 | ✅ (7 tests) |
| GET /share/card/:id.png · /share/run/:id.png (+หน้า og) · GET /me/runs/:id/summary | 4 | ✅ |
| PUT /me/deck · GET /me/duels · Socket.IO /duel (room/match/turn/sticker) | 5 | ✅ (12 tests + shared 17) |
| /shop/auth/login · /shop/redemptions/:token (+confirm) · /shop/history (+csv) | 5 | ✅ |
| /admin/* (dashboard, seasons, card_templates, uploads, stations, qr rotate, shops, orders/refunds, players, gp-adjust, review, settings, export CSV) | 2, 6 | ⬜ |

## งานตามเวลา (node-cron Asia/Bangkok)

| งาน | สถานะ |
|---|---|
| 00:00 หมุน QR สถานี | ✅ (QR รายวันตามวันที่ + job บันทึก) |
| เวลาปิดสวน: runs หมดอายุ · รหัสกลุ่มหมดอายุ | ✅ (ทุก 5 นาที + ตรวจตอนใช้) |
| ทุก 1 นาที: redemptions เกิน 5 นาที → expired | ✅ |
| สิ้นฤดูกาล: GP หมดอายุ · ปิด leaderboard ฤดูกาล | ⬜ |

## กติกาใน 04 (unit test ใน shared/src/__tests__/rules04.test.ts)

| ข้อ | ฟังก์ชัน | test | ใช้ใน server |
|---|---|---|---|
| §1 ความยาก | settings.difficulty | ✅ | ⬜ |
| §2 ขั้น → ATK → ความหายาก | atkFor, tierForStep | ✅ | ⬜ |
| §3 ประเภทการ์ด / อัปเกรด / เลขประจำการ์ด | scorePlay, shouldUpgrade, cardSerial | ✅ | ⬜ |
| §4 เล่นซ้ำ 3 ครั้ง / จ่ายส่วนต่าง | playsLeft, replayDelta | ✅ | ⬜ |
| §5 ที่มาของ GP + เพดาน + ปัดลง | playGp, exploreGp, capped, duelWinGp, runBonuses | ✅ | ⬜ |
| §6 คะแนนรอบ / อันดับ / ค่าเฉลี่ยกลุ่ม | runScore, groupAverage, rankBoard | ✅ | ⬜ |
| §7 ราคา / ขนาดกลุ่ม / เบอร์ | pricePerSeat, checkSeats | ✅ | ⬜ |
| §8 แลกส่วนลด | gpToBaht, discountFor, checkDiscountRequest | ✅ | ⬜ |
| §9 ดวล | resolveTurn, matchStatus, fillDeck, withinBand, botPick | ✅ | ⬜ |
| §10 กันโกง | parseQr, qrSignature, plausibilityFlags, checkNickname | ✅ | ⬜ |

## ระยะ 7 · ตรวจรวมก่อนขึ้น server (2026-12-07)

| ตรวจ | ผล |
|---|---|
| `npm run typecheck` (shared, server, web) | ✅ ไม่มี error |
| `npx eslint .` | ✅ 0 error (3 warning: eslint-disable ที่ไม่จำเป็น) |
| unit + integration (`npm test`) | ✅ shared 68 · server 241 (19 ไฟล์ ฐาน `_test`) · web 438 |
| server suite บนฐานติดตั้งใหม่จาก schema.sql + seed.sql (`_test_h`) | ✅ 240/240 (ก่อนเพิ่ม test seasonFor) |
| e2e Game Lab 19 เกม × 3 ระดับ + GamePlay (`npm run e2e`) | ✅ 94/94 |
| e2e เส้นทางผู้เล่น (`npm run e2e:flows`: ระยะ 1, ร้านค้า, รอบเต็ม 10 สถานี × 3 ระดับ, ดวลบอท + เพื่อน) | ✅ 13/13 กับ API + MySQL จริง |
| `npm run build` | ✅ web/dist + server/dist/server.js (5.5 MB) |
| visual 107 หน้า | 41 ผ่าน ≤ 3% · 66 เกิน: ทุกหน้าเท่าค่าที่บันทึกไว้ในตารางบน (ฟอนต์ในภาพดีไซน์ไม่ใช่ Prompt ขอบกล่องตรง) ไม่มีหน้าที่แย่ลง |
| ฐานข้อมูล | schema.sql + seed.sql = โครงสร้างหลัง migration 002–007 (เทียบ mysqldump ไม่ต่าง) · 008 แก้ข้อมูลอย่างเดียว (เปิดสวน 24 ชม.) อยู่ใน seed.sql แล้ว |
| สิ่งที่ทำบนเครื่อง dev ไม่ได้ | มือถือจริง iOS/Android, AR ในโรงเรือน, load test, HTTPS บน server → `DEPLOY-CHECKLIST.md` ข้อ 5–6 |

## งานค้างที่ต้องทำต่อ (รวบรวมจากรายงานระหว่างทาง)

- [x] server: API หลังบ้านของ explore_spots (พิกัด รัศมี เปิด/ปิด) + แถวแว่นขยายใน /admin/stations (ระยะ 6)
- [x] ร้าน: รีเซ็ตรหัสผ่านพนักงานร้านควรออกจากระบบเครื่องที่เข้าอยู่ด้วย (ตอนนี้กันแค่การเข้าใหม่ · ปิดบัญชี = ออกทันที)
- [x] deploy: server ต้องมี node_modules ของ sharp (external ใน bundle) + ฟอนต์ไทย/จีนบน Linux สำหรับภาพแชร์ → ใส่ใน DEPLOY-CHECKLIST (ระยะ 7)
- [x] deploy: รัน `tools/apply-migrations.sh botanic_card_quest -u <user> -p` บน server ก่อนอัป API ใหม่ (ใส่ใน DEPLOY-CHECKLIST)
- [x] AdminSettings: แก้ legal_docs (ข้อความเต็ม 3 ภาษา เวอร์ชัน วันที่ placeholder=false) และ receipt (ผู้ออกใบเสร็จ VAT)
- [x] database/schema.sql: รวมการเปลี่ยนจาก migrations 002–00x ให้ติดตั้งใหม่ได้โครงสร้างล่าสุด (README ข้อ 4) — ทำตอนจบระยะ 6 เมื่อ migration ครบ
- [ ] เนื้อหา: คำถามโบนัสของการ์ด (card_templates.quiz) ยังไม่มีเลย → เกมสำรอง fb_quiz ได้ขั้นสูงสุด = จำนวนคำถามที่มี (ต้องมี ≥ 10 ข้อในฤดูกาล)
- [x] AdminReview (ระยะ 6): ตรวจชื่อที่ถูกรายงาน (name_reports pending: reported_user/reported_group) คงชื่อ = ok, เปลี่ยน = replaced + ชื่อสุ่ม · เรียก clearLeaderboardCache() ทุกครั้งที่ตรวจ
- [x] AdminCardEdit (ระยะ 6): ช่อง game_assets.items (หมวดถิ่นอาศัย fb_planthome) และ slot spotdiff_original / spotdiff_edited / spotdiff_spots
- [x] ร้าน: คอลัมน์ shops.code (migration) ตรวจใน /shop/auth/login แทน "SHOP-" + id · AdminShops ต้องแสดงรหัสร้านให้พนักงานรู้ (ระยะ 6)
- [x] ร้าน/รางวัล: ShopView.location (migration shops.location_th/en/zh) · ไอคอน/ภาพ/ชนิดของรางวัล (migration rewards) · ชื่อพืชใน LedgerItem.detail ของแถว explore/sign ✅ — ทำพร้อม AdminShops (ระยะ 6)
- [x] API รายชื่อฤดูกาล (GET /seasons) ให้ตัวเลือกฤดูกาลใน Collection แสดงชื่อจริง (ตอนนี้แสดงเลขฤดูกาล 1..ปัจจุบัน)
- [x] CardDetail: ปุ่มแชร์การ์ด (ใช้ /share/card/:id ที่มีแล้ว) — ตอนนี้ซ่อนอยู่
- [x] หลังบ้าน AdminCardEdit: แก้รายการไอเท็มของเกม (card_templates.game_assets.items [{id,label{th,en,zh},image,category}]) สำหรับสถานี 4 ภูมิปัญญา (ระยะ 6)
- [x] server: `GET /admin/stations/qr-print` บันทึก audit ทุกครั้งที่เปิดหน้า AdminStations → บันทึกเฉพาะตอนสั่งพิมพ์ (ระยะ 6)
- [x] server: job เปลี่ยน order pending ที่เกินอายุ QR เป็น failed + รายงานการเงินไม่นับ pending (ระยะ 6)
- [x] web: `useRotateAllQr()` ใน api/walk.ts (หน้า AdminStations เรียก api.post ตรง)
- [ ] ปุ่ม "ครูไม่เล่น" (group_members.plays) ⚠ รอเจ้าของโปรเจกต์ยืนยัน
- [ ] 2FA พนักงาน ⚠ รอเจ้าของโปรเจกต์ยืนยัน
- [ ] จุดนักสำรวจ: เพิ่ม/ลบจุด แก้รหัสจุด ยังทำในหลังบ้านไม่ได้ (แก้พิกัด รัศมี เปิดปิด พืช ได้แล้ว)
- [ ] ภาษาที่ผู้เล่นบันทึกไว้ในบัญชี (server) ยังไม่ถูกใช้ตอนเปิดแอป (ใช้ค่าที่เลือกในเครื่อง)
- [ ] นับถอยหลัง QR PromptPay ยังใช้นาฬิกาเครื่อง (คำตอบ order ไม่มี server_now)
- [x] คำสั่งซื้อ: ส่ง promptpay_expires_at ในคำตอบ order (job หมดอายุใช้ settings.payment แล้ว)
- [x] web i18n อ่าน settings.languages (auto_detect / default / fallback)
- [ ] รางวัลอันดับ: ยังไม่มี job แจก/ลดสต็อก ⚠ รอเจ้าของกำหนดวิธีแจก
- [x] ดวล: ใส่ server_now ในคำตอบ room:create / queue (+ เวลาเริ่มคิว) / match:end ให้นับถอยหลังใช้นาฬิกา server (ตอนนี้ใช้นาฬิกาเครื่อง)
- [ ] โบนัสรอบ (ครบ 10 / ขั้น 10 ทุกสถานี): หลังพนักงาน void แล้วผู้เล่นเล่นใหม่ผ่านจริง ตัวตรวจโบนัสยังเห็นแถว ledger เดิม → ไม่ให้โบนัสซ้ำ ต้องนับการคืน (ref_type void_*) ด้วย
- [x] AdminShell: แสดงตัวเลขรอตรวจ (useAdminReviewCounts) ทุกหน้า ไม่ใช่แค่หน้า AdminReview
