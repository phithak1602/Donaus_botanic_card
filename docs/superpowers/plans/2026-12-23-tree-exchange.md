# Trees for GP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Players redeem one of 100 real trees with GP at a daily price and quota, and any phone that scans the tree QR can hand the tree over; station plays pay the new per-mode GP and full GP on replays.

**Architecture:** The tree is one seeded `rewards` row (kind `tree`). A pure rule module in `shared/` computes each day's quota and price. A backend `trees` module keeps one `tree_days` row per Bangkok day, made lazily, and hooks into the existing issue (`createRedemption`) and confirm (`confirmRedemption`) of the redemption flow. A public, login-free claim page `/t/:token` confirms a tree QR.

**Tech Stack:** TypeScript, Express + mysql2 (backend), React + react-query + i18next (frontend), Vitest, MySQL 8 / MariaDB 10.4.

**Spec:** `docs/superpowers/specs/2026-12-23-tree-exchange-design.md` (approved by the owner 2026-12-23). Read it before Task 1.

## Global Constraints

- No comments in new source code. Prettier (singleQuote, printWidth 120, trailingComma all, semi): `npx prettier --check --end-of-line auto <files>`. No `any`, no unused locals. An old file that is not prettier-clean gets its own `Style: <file>` commit before the behaviour change.
- Commit messages English, `Area: behaviour sentence`, no `feat:`/`fix:`, no Co-Authored-By or any AI attribution.
- Migrations: one file `database/migrations/025_tree_exchange.sql`, idempotent (safe to run twice), MariaDB 10.4+ and MySQL 8.0.16+, ends with `INSERT IGNORE INTO schema_version (version) VALUES ('1.0.24');`. Conditional `ALTER` uses the procedure pattern of `023_admin_rearrange.sql`. Mirror every change in `database/schema.sql` and `database/seed.sql` (add `'1.0.24'` to its schema_version list), then run `node shared/scripts/gen-defaults.mjs`.
- Every GP change goes through `addGp` (`gp_ledger`) inside the same transaction. "Today" is the Bangkok date (`today(s, at)` from `backend/src/lib/time.ts`).
- Player UI text only from `frontend/src/i18n/extra/*.json` (arrays `[th, en, zh]`), then `node frontend/scripts/build-locales.mjs`. Back office, shop and the claim page are Thai only.
- UI: no emoji, no native `alert/confirm/select`, no `·`, no card inside a card, no layout shift (reserve space; same font weight in every state), Thai words never break mid-word (wrap Thai in `KeepWords`), no letter-spacing or uppercase on Thai, line-height ≥ 1.6, `tabular-nums` on numbers, times as `HH:MM น.`.
- New admin endpoints get a row in the ACCESS table of `backend/test/admin-roles.test.ts`.
- Backend tests need MySQL: `docker run -d --name bcq-tree-mysql -e MYSQL_ROOT_PASSWORD=test -p 3307:3306 mysql:8.0`, load `database/schema.sql` + `database/seed.sql`, then `TEST_DB_PORT=3307 npm test -w backend`. Remove the container and image when finished.
- Codes and numbers from the spec, verbatim: `tree_exchange` = `{"enabled":false,"start_date":null,"total":100,"first_day":20,"per_day":10,"start_price":9000,"min_price":9000,"max_price":12000,"step_percent":10,"per_phone_per_day":1,"pickup":{"th":"","en":"","zh":""},"qr_minutes":15,"open_claim":true}`; divisors `play_divisor_hard: 3`, `play_divisor_medium: 8`, `play_divisor_easy: 8`; error codes `TREE_SOLD_OUT_TODAY`, `TREE_ALL_GIVEN`, `TREE_PHONE_LIMIT`, `TREE_REVIEW_PENDING`, `TREE_CLAIM_CLOSED`.

## Review Focus

1. Two players on the same phone press redeem at the same moment: exactly one gets a QR, the other `TREE_PHONE_LIMIT` (Task 4, concurrent test).
2. A tree QR issued at 23:58 and confirmed at 00:02 counts on the issue day's row; the same phone can get a new QR the next day (Task 5, clock-offset test).
3. One tree left and one live QR: the tile says 0 left and a second player gets `TREE_SOLD_OUT_TODAY` (Task 4).
4. A QR from yesterday confirmed after today's row was made cannot push the total past `total` (Task 5).
5. Two phones press "ส่งต้นไม้ให้ผู้เล่นแล้ว" on the same QR at once: one succeeds, the other gets `REDEEM_USED`; GP is deducted once (Task 5, concurrent test).

---

### Task 1: Migration 025 and settings

**Files:**
- Create: `database/migrations/025_tree_exchange.sql`, `backend/test/migration-025.test.ts`
- Modify: `database/schema.sql`, `database/seed.sql`, `shared/src/defaults.generated.json` (generated), `shared/src/types.ts`, `shared/src/api-rewards.ts` (`REWARD_KINDS`)

**Interfaces:**
- Produces: table `tree_days (day DATE PRIMARY KEY, quota INT NOT NULL, price_gp INT NOT NULL, given INT NOT NULL DEFAULT 0, created_at DATETIME(3) NOT NULL)`; column `redemptions.tree_day DATE NULL` with key `ix_redeem_tree_day (tree_day, status)`; `rewards.kind` enum gains `'tree'`; settings row `tree_exchange` (value above); `gp_sources` gains `play_divisor_hard/medium/easy` only where absent (`JSON_SET … WHERE JSON_EXTRACT(setting_value,'$.play_divisor_hard') IS NULL`); one rewards row `kind='tree'`, names `ต้นไม้` / `A tree` / `一棵树苗`, `cost_gp 9000`, `stock NULL`, `active 1`, inserted only when no `kind='tree'` row exists.
- Produces (types): `Settings.tree_exchange?: TreeExchangeSetting` in `shared/src/types.ts` with exactly the fields of the JSON above (`pickup: { th: string; en: string; zh: string }`, `start_date: string | null`); `'tree'` added to `REWARD_KINDS`.

- [ ] **Step 1:** Write `migration-025.test.ts` following `migration-023.test.ts`: run the file twice on the test DB; assert `tree_days` exists, `redemptions.tree_day` exists, exactly one `rewards` row with `kind='tree'`, `settings.tree_exchange.enabled === false`, `gp_sources.play_divisor_hard === 3`, and that a `gp_sources.play_divisor_hard` already set to 4 stays 4 after a second run.
- [ ] **Step 2:** Run `TEST_DB_PORT=3307 npx vitest run test/migration-025.test.ts` in `backend/`. Expected: FAIL (file missing).
- [ ] **Step 3:** Write the migration, mirror it in schema.sql and seed.sql, add the types, run gen-defaults.
- [ ] **Step 4:** Run the test again. Expected: PASS. Then `npm run typecheck`.
- [ ] **Step 5:** Commit `Database: trees table, tree QR day and tree settings (migration 025)`.

### Task 2: GP per mode and full GP on replays

**Files:**
- Modify: `shared/src/rules/gp.ts`, `shared/src/rules/play.ts`, `backend/src/modules/plays/service.ts:162-167`, `backend/src/modules/admin-finance/settings.ts:138` (refine)
- Test: `shared/src/__tests__/rules04.test.ts`, `backend/test/plays.test.ts`

**Interfaces:**
- Produces: `playGp(atk: number, gp: GpSources, mode?: Mode): number` — with `mode` and a `gp[`play_divisor_${mode}`] >= 1`, returns `roundTens(atk / divisor)`; otherwise `floor(atk / gp.play_divisor)` as today. `export const roundTens = (n: number) => Math.round(n / 10) * 10`. `heritageStationGp` and `scorePlay` pass `mode`. `exploreGp` unchanged. `replayDelta` stays exported (explorer uses it).

- [ ] **Step 1:** In `rules04.test.ts` add `it('GP per mode is ATK ÷ the mode divisor rounded to the nearest ten')` with gp_sources `{...S.gp_sources, play_divisor_hard: 3, play_divisor_medium: 8, play_divisor_easy: 8}`: `playGp(2500,g,'hard')===830`, `playGp(500,g,'hard')===170`, `playGp(1250,g,'medium')===160`, `playGp(1000,g,'medium')===130`, `playGp(500,g,'easy')===60`, `playGp(1500,g,'easy')===190`; and without the keys `playGp(1250, S.gp_sources, 'medium')===125`.
- [ ] **Step 2:** Run `npm test -w shared`. Expected: FAIL on the new test.
- [ ] **Step 3:** Implement in gp.ts and play.ts; in the admin `gp_sources` refine, also require each present `play_divisor_<mode>` to be ≥ 1.
- [ ] **Step 4:** In `plays.test.ts` replace the replay test with `it('every replay pays its own full GP, a lower replay too, 4th play → REPLAY_LIMIT')` (first 3 plays each pay their own `gp_awarded`, ledger sum equals the three, 4th play 409 `REPLAY_LIMIT`), and update the expected `gp_awarded` numbers of the existing tests to the seeded divisors (e.g. medium step 10 ATK 2000 → 250, hard step 10 ATK 2500 → 830, heritage medium step 10 → 250). Run; expected FAIL.
- [ ] **Step 5:** In `plays/service.ts` drop the `SUM(gp_awarded)` query and use `outcome.gpValue` directly. Run the backend suite. Expected: PASS (fix every other test whose numbers came from ÷10 plays; explorer tests must not change).
- [ ] **Step 6:** Commit `Plays: GP per mode rounded to tens, and every replay pays full GP`.

### Task 3: Tree day rules (shared)

**Files:**
- Create: `shared/src/rules/trees.ts`, `shared/src/__tests__/trees.test.ts`
- Modify: `shared/src/index.ts` (export)

**Interfaces:**
- Produces:
  - `type TreeConfig = Required<TreeExchangeSetting>`; `treeConfigOf(s: Partial<Pick<Settings, 'tree_exchange'>>): TreeConfig` (missing or broken fields fall back to the Task 1 defaults).
  - `roundHundreds(n: number): number` (`Math.round(n / 100) * 100`).
  - `nextTreeDay(prev: { quota: number; given: number; price_gp: number } | null, givenSoFar: number, cfg: TreeConfig): { quota: number; price_gp: number }` — rules exactly as the spec's "Tree day rules".
  - `treeLeft(day: { quota: number; given: number }, live: number): number` = `max(0, quota − given − live)`.
  - `type TreeBlock = 'TREE_ALL_GIVEN' | 'TREE_SOLD_OUT_TODAY' | 'TREE_PHONE_LIMIT' | 'TREE_REVIEW_PENDING' | 'GP_NOT_ENOUGH'`; `treeBlock(i: { left: number; allGiven: boolean; phoneUsedToday: number; perPhone: number; reviewPending: boolean; available: number; price: number }): TreeBlock | null`, checked in that order (all given, sold out, phone, review, GP).

- [ ] **Step 1:** Write `trees.test.ts` with these cases for `nextTreeDay` (cfg = defaults): first day → `{quota:20, price_gp:9000}`; prev `{20,20,9000}` given 20 → `{10, 9900}`; prev `{10,10,9900}` → `{10, 10900}`; prev `{10,10,10900}` → `{10, 12000}`; prev `{10,10,12000}` → `{10,12000}`; prev `{10,4,10900}` → `{16, 9800}`; prev `{10,4,9000}` → `{16,9000}`; givenSoFar 95, prev `{10,10,9000}` → quota 5; givenSoFar 100 → quota 0. `treeLeft({quota:10,given:9},1)===0`. `treeBlock` returns each code when only its condition fails and respects the order; `treeConfigOf({})` equals the defaults.
- [ ] **Step 2:** `npm test -w shared` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test -w shared` → PASS.
- [ ] **Step 5:** Commit `Trees: daily quota and price rules`.

### Task 4: Tree day state, the rewards view and issuing a tree QR

**Files:**
- Create: `backend/src/modules/trees/service.ts`, `backend/test/trees.test.ts`
- Modify: `backend/src/modules/redemptions/service.ts` (`createRedemption`), `backend/src/modules/rewards/index.ts`, `shared/src/api-rewards.ts`

**Interfaces:**
- Consumes: Task 3 functions; Task 1 tables.
- Produces (`trees/service.ts`):
  - `interface TreeDayRow { day: string; quota: number; price_gp: number; given: number }`
  - `ensureTreeDay(conn: PoolConnection, s: Settings, at: Date): Promise<TreeDayRow | null>` — null when `start_date` is null or today < `start_date`; else `INSERT IGNORE` today's row from `nextTreeDay(latest earlier row, SUM(given) of earlier rows, cfg)` and return it.
  - `liveTreeQrs(db: Db, day: string, at: Date): Promise<number>` — `status='issued' AND expires_at > at AND tree_day = day`.
  - `phoneTreesToday(db: Db, userId: number, day: string, at: Date): Promise<number>` — redemptions on any player with the same `users.phone`, `tree_day = day`, redeemed or issued-unexpired.
  - `lockPhone(conn: PoolConnection, userId: number): Promise<void>` — `SELECT id FROM users WHERE phone = (SELECT phone FROM users WHERE id = ?) ORDER BY id FOR UPDATE`.
  - `treeView(conn: PoolConnection, userId: number, s: Settings, at: Date, available: number): Promise<TreeView | null>` — null when disabled or not started.
- Produces (`shared/src/api-rewards.ts`): `interface TreeView { reward_id: number; name: I18nText; price_gp: number; left_today: number; total: number; given_total: number; pickup: I18nText; block: TreeBlock | null; missing_gp: number }`; `RewardsResponse.tree: TreeView | null`. `GET /rewards` items exclude `kind='tree'`.
- `createRedemption`: for an item whose reward kind is `tree`: `lockPhone` before `lockUser`; `ensureTreeDay` then `SELECT … FROM tree_days WHERE day=? FOR UPDATE`; disabled/not started → `REWARD_NOT_FOUND`; then the `treeBlock` checks, throwing the code as `conflict(code)` (`GP_NOT_ENOUGH` keeps `{available}`); price = row `price_gp`; insert with `tree_day = day` and `expires_at = at + cfg.qr_minutes`.

- [ ] **Step 1:** Write `trees.test.ts` (enable trees with `start_date` = today through a settings update + `reloadSettings()`, reset in `afterAll`): `GET /rewards` shows `tree.price_gp 9000, left_today 20` and no tree in `items`; redeem → 201 with `expires_at` 15 min ahead and `tree_day` set; a second player on the same phone → 409 `TREE_PHONE_LIMIT`; **two players on one phone redeeming concurrently (`Promise.all`) → exactly one 201**; a player with a `review_status='pending'` play → 409 `TREE_REVIEW_PENDING`; GP short → 409 `GP_NOT_ENOUGH`; with quota 1 (set `tree_exchange.first_day` 1) and one live QR, another player's `GET /rewards` shows `left_today 0, block 'TREE_SOLD_OUT_TODAY'` and redeem → 409 `TREE_SOLD_OUT_TODAY`; `enabled:false` → `tree: null` and redeem → 404 `REWARD_NOT_FOUND`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the whole backend suite → PASS.
- [ ] **Step 5:** Commit `Rewards: a tree QR checks the day's quota, the phone, pending reviews and GP`.

### Task 5: Handing a tree over (confirm, claim endpoints, shop view)

**Files:**
- Create: `backend/src/modules/trees/claim.ts` (router `treeClaimRouter`, register it in `backend/src/modules/index.ts`)
- Modify: `backend/src/modules/redemptions/service.ts` (`confirmRedemption`), `backend/src/modules/shop/index.ts` (view), `shared/src/api-rewards.ts`
- Test: `backend/test/trees.test.ts`

**Interfaces:**
- `ConfirmInput` becomes `{ shopId: number | null; staffId: number | null; billAmount?: number; discountBaht?: number; via?: 'shop' | 'claim' }`. For a reward of kind `tree`: lock order redemption → `lockUser(owner)` → `tree_days` row of `r.tree_day` `FOR UPDATE`; require `given < quota` (`TREE_SOLD_OUT_TODAY`) and `SUM(given)` over all rows `< cfg.total` (`TREE_ALL_GIVEN`); `UPDATE tree_days SET given = given + 1`; no `rewards.stock` change. Audit: `via 'claim'` → `actorType 'system'`, `action 'tree_claim'`, payload with `ip` and `ua`; shop → as today.
- `takeTree` logic lives in `trees/service.ts`: `takeTree(conn: PoolConnection, day: string, s: Settings): Promise<void>`.
- Public routes (no login, `limiter({ windowMs: 60_000, limit: 30 })`), token must match `/^[A-Za-z0-9_-]{43}$/` else 404 `REDEEM_NOT_FOUND`:
  - `GET /trees/claim/:token` → `TreeClaimView { status: RedemptionStatusCode; reward_name: string; nickname: string; phone_last4: string; created_at: string; expires_at: string; redeemed_at: string | null; seconds_left: number }`. A QR whose reward is not `tree` → 404 `REDEEM_NOT_FOUND`. `open_claim:false` → 403 `TREE_CLAIM_CLOSED`.
  - `POST /trees/claim/:token` → `confirmRedemption(..., { shopId: null, staffId: null, via: 'claim' })` in one transaction, then `notifyRedemption(token)`; returns `TreeClaimView`. Used → 409 `REDEEM_USED`, expired → 409 `REDEEM_EXPIRED`.
- `ShopRedemptionView.reward` and `RedemptionStatus.reward` gain `kind: RewardKind | null`.

- [ ] **Step 1:** Add tests: claim confirms, deducts the price once, `given` +1, audit `tree_claim`; a second claim → 409 `REDEEM_USED`; **two concurrent claims → one 200, one 409, ledger has one `redeem` row**; a discount QR token → 404; **switching the tree off after a QR was issued still lets that QR be claimed at its stored price**; a short code → 404; `open_claim:false` → 403 on both routes, while `POST /shop/redemptions/:token/confirm` still confirms the tree; **QR issued at 23:58 (use `setClockOffsetForTests`) and claimed at 00:02 → yesterday's row `given` +1, and the same phone can redeem again today**; **with `total` 1 and a live QR from yesterday, after today's row exists, claiming yesterday's QR succeeds only if the sum is below total, else 409 `TREE_ALL_GIVEN`**.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Whole backend suite → PASS.
- [ ] **Step 5:** Commit `Trees: any phone can hand a tree over through the QR link`.

### Task 6: Back office API for trees

**Files:**
- Create: `backend/src/modules/admin-shops/trees.ts` (register like `rewards.ts`)
- Modify: `backend/src/modules/admin-finance/settings.ts` (zod for `tree_exchange`, not in STAFF_KEYS), `backend/src/modules/admin-shops/rewards.ts` (list excludes `tree`; create/update refuse `kind:'tree'` with 400 `VALIDATION`; delete of the tree row → 409 `TREE_REWARD_FIXED`), `backend/test/admin-roles.test.ts`, `shared/src/api-rewards.ts`
- Test: `backend/test/admin-shops.test.ts`

**Interfaces:**
- `AdminTreeView { enabled: boolean; open_claim: boolean; start_date: string | null; today: { quota: number; given: number; live: number; left: number; price_gp: number } | null; given_total: number; total: number; pickup: I18nText }`.
- `GET /admin/tree` (staffSession) → `AdminTreeView`. `PUT /admin/tree` (staffSession) body `{ enabled: boolean; pickup: { th: string; en: string; zh: string } }` (each pickup ≤ 120 chars, th required when enabled) → updates only those two fields of `tree_exchange` in one transaction with `settings_history` and audit `tree_update` (`{before, after}`), then `reloadSettings()`; returns `AdminTreeView`. Same pattern as `/admin/bill-discount`.
- ACCESS rows: `'GET /admin/tree': 'everyone'`, `'PUT /admin/tree': 'everyone'`.

- [ ] **Step 1:** Tests: staff GET shows today's numbers after one redemption (`given 0, live 1, left 19`); PUT changes `enabled` and `pickup`, writes audit, and keeps the tester-only numbers; a non-tester `PUT /admin/settings/tree_exchange` → 403; the reward list has no tree row; creating `kind:'tree'` → 400; deleting the tree row → 409.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Whole backend suite → PASS.
- [ ] **Step 5:** Commit `Back office: tree switch, pickup place and today's tree numbers`.

### Task 7: Player rewards page and QR screen

**Files:**
- Create: `frontend/src/pages/player/Rewards/TreeTile.tsx`, `frontend/src/pages/player/Rewards/tree.test.tsx`
- Modify: `frontend/src/pages/player/Rewards/index.tsx`, `frontend/src/pages/player/RedeemQR/index.tsx`, `frontend/src/i18n/extra/rewards.json`, `frontend/src/api/fixtures/rewards.ts`

**Interfaces:**
- Consumes: `RewardsResponse.tree`, `RedemptionStatus.reward.kind`.
- `TreeTile({ tree, onRedeem }: { tree: TreeView; onRedeem: () => void })` — sits first in the rewards section, in the same tile style as other rewards (not inside another card). Shows name, `price_gp` GP, `rewards_tree_left`, pickup line (hidden when the pickup text is empty, space kept), and when `block` is set the block text instead of the redeem button (reserved height, no layout shift). Redeem uses the existing item confirm sheet and `POST /redemptions {kind:'item', reward_id}`.
- RedeemQR: when `reward.kind === 'tree'` the QR value is `${window.location.origin}/t/${token}`, the hint is `redeem_tree_hint`, and a redeemed status shows `redeem_tree_done`.
- i18n keys (exact copy):
  - `rewards_tree_left`: `["วันนี้เหลือ {{n}} ต้น", "{{n}} left today", "今天还剩 {{n}} 棵"]`
  - `rewards_tree_pickup`: `["รับที่ {{place}}", "Pick up at {{place}}", "领取地点：{{place}}"]`
  - `rewards_tree_block_GP_NOT_ENOUGH`: `["ขาดอีก {{gp}} GP", "{{gp}} GP short", "还差 {{gp}} GP"]`
  - `rewards_tree_block_TREE_PHONE_LIMIT`: `["เบอร์นี้รับต้นไม้วันนี้แล้ว มารับใหม่พรุ่งนี้", "This phone number already got a tree today. Come back tomorrow.", "这个手机号今天已领过树苗，明天再来吧。"]`
  - `rewards_tree_block_TREE_SOLD_OUT_TODAY`: `["ต้นไม้วันนี้หมดแล้ว พรุ่งนี้มีเพิ่ม", "Today's trees are gone. More tomorrow.", "今天的树苗已领完，明天会再增加。"]`
  - `rewards_tree_block_TREE_ALL_GIVEN`: `["แจกต้นไม้ครบ {{total}} ต้นแล้ว", "All {{total}} trees have been given out.", "{{total}} 棵树苗已全部送出。"]`
  - `rewards_tree_block_TREE_REVIEW_PENDING`: `["ผลการเล่นบางรอบรอเจ้าหน้าที่ตรวจ ตรวจเสร็จแล้วจึงแลกต้นไม้ได้", "Some of your plays are waiting for a staff check. You can redeem a tree once it is done.", "你的部分成绩正在等待工作人员审核，审核完成后即可兑换树苗。"]`
  - `redeem_tree_hint`: `["ให้เจ้าหน้าที่ที่จุดรับต้นไม้สแกน QR นี้", "Show this QR to the staff at the pickup point", "请把此二维码出示给领取点的工作人员"]`
  - `redeem_tree_done`: `["รับต้นไม้แล้ว", "Tree received", "已领取树苗"]`
  - The POST error map (`ERR_KEYS`) maps the five tree codes to the block keys.

- [ ] **Step 1:** `tree.test.tsx`: tile shows `9,000 GP` and `วันนี้เหลือ 20 ต้น`; each `block` shows its sentence and no redeem button; `tree: null` shows no tile; the QR for a tree encodes `${window.location.origin}/t/<token>` (assert the `value` prop through the existing QrImage mock or rendered data attribute) and shows `ให้เจ้าหน้าที่ที่จุดรับต้นไม้สแกน QR นี้`; a non-tree QR still encodes the bare token.
- [ ] **Step 2:** Run `npx vitest run src/pages/player` in `frontend/` → FAIL. **Step 3:** Implement, rebuild locales. **Step 4:** Full frontend suite, `npx tsc -b --noEmit`, eslint → PASS.
- [ ] **Step 5:** Commit `Rewards: tree tile with today's price, trees left and why it cannot be redeemed`.

### Task 8: Claim page `/t/:token`

**Files:**
- Create: `frontend/src/pages/shop/TreeClaim/index.tsx`, `frontend/src/pages/shop/TreeClaim/treeClaim.test.tsx`, `frontend/src/api/treeClaim.ts`
- Modify: `frontend/src/app/routes.tsx` (shop group: `['/t/:token', 'shop/TreeClaim']`, no `RequireShop`), `frontend/src/api/fixtures/*` (claim routes for `?fixture=design`)

**Interfaces:**
- Consumes: `GET/POST /trees/claim/:token`, `TreeClaimView`.
- Copy (Thai, exact): title `ส่งต้นไม้ให้ผู้เล่น`; rows `ชื่อเล่น`, `เบอร์ลงท้าย {{last4}}`, `สร้าง QR เมื่อ {{HH:MM}} น.`, `เหลือเวลา {{m}} นาที`; button `ส่งต้นไม้ให้ผู้เล่นแล้ว` (fixed width, locks on first press, spinner overlaid); success `ส่งต้นไม้แล้ว` + `เมื่อ {{HH:MM}} น.` + `ให้ต้นไม้ผู้เล่นได้เลย`; used `QR นี้ใช้ไปแล้ว` + `ส่งต้นไม้ไปเมื่อ {{HH:MM}} น. ห้ามส่งซ้ำ`; expired `QR หมดอายุแล้ว` + `ให้ผู้เล่นกดแลกต้นไม้ใหม่ในหน้ารางวัล`; not found `ไม่พบ QR ต้นไม้นี้` + `ให้ผู้เล่นเปิด QR จากหน้ารางวัลอีกครั้ง`; closed `จุดนี้ต้องสแกนด้วยเครื่องของร้าน` + `เข้าสู่ระบบร้านค้า แล้วสแกนจากหน้าสแกน`; confirm errors: `TREE_SOLD_OUT_TODAY`/`TREE_ALL_GIVEN` → `ต้นไม้ของวันนี้หมดแล้ว ห้ามส่งต้นไม้`, `GP_NOT_ENOUGH` → `ผู้เล่นมี GP ไม่พอแล้ว ห้ามส่งต้นไม้`, other → `ยืนยันไม่สำเร็จ ลองกดอีกครั้ง ถ้ายังไม่ได้ ห้ามส่งต้นไม้`. Loading state is a skeleton the size of the content.
- Also: the shop scanner already reads a token from a URL (`redeemCodeFrom`); add one test in `frontend/src/pages/shop` that `redeemCodeFrom('https://x/t/<43-char token>')` returns the token. `ShopConfirm` shows `ส่งต้นไม้ 1 ต้น หัก {{gp}} GP` instead of the stock line when `reward.kind === 'tree'`.

- [ ] **Step 1:** Tests: issued view shows nickname, `เบอร์ลงท้าย 1234` and the button; pressing it twice quickly sends one POST and shows `ส่งต้นไม้แล้ว`; used, expired, not found, closed each show their two lines; `TREE_SOLD_OUT_TODAY` shows its sentence; the button's bounding box is the same before and while sending.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Full frontend suite, tsc, eslint → PASS.
- [ ] **Step 5:** Commit `Trees: claim page any phone opens from the tree QR`.

### Task 9: Back office tree row, docs, and look check

**Files:**
- Modify: `frontend/src/pages/admin/AdminShops/RewardsTab.tsx`, `frontend/src/pages/admin/AdminShops/adminShops.test.tsx`, `frontend/src/api/adminShops.ts` (`useTree`, `useSetTree`), `frontend/src/api/fixtures/adminShops.ts`, `DECISIONS.md`, `docs/DESIGN.md`, `docs/04-rules.md` (GP per play and replays)

**Interfaces:**
- Consumes: `GET/PUT /admin/tree`, `AdminTreeView`.
- The tree is the second fixed row of the rewards table (after the bill discount): name `ต้นไม้`, Facts `ราคาวันนี้ {{price}} GP`, `วันนี้แจก {{given}} จาก {{quota}} ต้น`, `เหลือ {{left}} ต้น`, `รวม {{given_total}} จาก {{total}} ต้น`; a Switch labelled `เปิดให้แลก ต้นไม้`; a button `แก้จุดรับต้นไม้` opening the existing dialog component with three labelled fields (ไทย / English / 中文) and the save button `บันทึกจุดรับต้นไม้`. Before `start_date`: Facts show `ยังไม่ถึงวันเริ่มแจก` (or `ยังไม่ได้กำหนดวันเริ่มแจก` when null). Toasts `เปิดแลก ต้นไม้ แล้ว` / `ปิดแลก ต้นไม้ แล้ว` / `บันทึกจุดรับต้นไม้แล้ว`; errors through `shopErrorText`.
- DECISIONS.md rows (dated 2026-12-23): per-mode GP and full replays; tree giveaway rules; pending review holds the tree; any-phone hand-over and its trade-offs. DESIGN.md: rows for `GET /rewards` (+1 query), `/trees/claim/*` (about 20 a day), `/admin/tree`, table `tree_days` (1 row a day).

- [ ] **Step 1:** Tests: the row shows today's numbers from the fixture; switch off/on with a failed save putting it back; editing pickup saves and toasts; the switch's bounding box does not change on click.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement and write the docs. **Step 4:** Full suites (shared, backend, frontend), typecheck, eslint, prettier → PASS.
- [ ] **Step 5:** Screenshots in Edge through `?fixture=design`: player rewards with the tree tile (available, each block), the tree QR screen, the claim page (issued, success, used), the back-office row. Check no card inside a card, no layout shift, Thai not broken mid-word. Remove the dev server and screenshots afterwards.
- [ ] **Step 6:** Commit `Back office: tree row in the rewards tab`, then `Docs: tree giveaway decisions and load`.
