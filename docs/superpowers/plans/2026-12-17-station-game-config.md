# Versioned Per-Station Game Config Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each station (1-10) and the outdoor explorer game get a versioned game config (fallback game, difficulty, step rules) that staff edit as a draft, publish as an immutable version (now or at Bangkok midnight), roll back, and that every play is scored with the version it started on.

**Architecture:** A new backend module `game-config` owns two tables (`game_config_versions`, `game_config_drafts`) and one resolver `liveConfig()`. Play paths overlay the resolved config onto `Settings` with a shared pure function `withGameConfig()`, so the scoring code in `shared/src/rules` stays unchanged. A shared parameter spec drives validation on the server and the form in the admin page.

**Tech Stack:** TypeScript strict, Express + mysql2 (MariaDB 10.4+ / MySQL 8.0.16+), zod, React 19 + react-query, vitest + supertest.

**Spec:** `docs/superpowers/specs/2026-12-17-station-game-config-design.md` (read it first; this plan argues from it).

**Calls made in this plan that the spec leaves open:**
- Version 1 is created by the server on first read (`INSERT IGNORE` in `liveConfig`), not by SQL in the migration, because MariaDB (local tests) and MySQL 8 (production, CI) build JSON differently. The result is the same row the spec describes. Recorded in `DECISIONS.md`.
- New error codes `TARGET_NOT_FOUND`, `FALLBACK_MOVED`, `SETTINGS_KEY_MOVED` name the 404 and the two closed write paths.
- No `CHECK` constraint on `target`; the server validates targets (same MariaDB/MySQL reason).

## Global Constraints

- No comments in new or changed source code. Reasons worth keeping go to `docs/CODE_NOTES.md` (gitignored). Existing comments that become wrong are corrected or removed.
- Formatting: run `npx prettier --write <files>` on every touched file; `.prettierrc.json` governs (single quotes, semicolons, width 120). No `any`, no `@ts-ignore`, no unused locals.
- Migrations only add; never drop columns or settings keys. New migration `017_game_config.sql` must be safe to run twice (CI deletes the latest `schema_version` row and re-applies it) and ends with `INSERT INTO schema_version (version) VALUES ('1.0.16');`. Mirror every table/column in `database/schema.sql`.
- Targets are exactly: `station-1` … `station-10`, `explorer`. Explorer game id is `explorer_lens`; explorer `fallback_game` is `null`.
- Effective choices are exactly `'midnight'` (next 00:00 Asia/Bangkok, the default) and `'now'`.
- Error codes are exactly: `DRAFT_CHANGED`, `VERSION_CHANGED`, `PENDING_EXISTS`, `CONFIG_INVALID`, `NOT_PENDING`, `TARGET_NOT_FOUND`, `FALLBACK_MOVED`, `SETTINGS_KEY_MOVED`.
- Permissions: every endpoint of this feature checks `canManageGameConfig(role)` which returns `true` for both `'admin'` and `'staff'` (owner decision 2026-12-17).
- UI copy is Thai, plain, no "·", no emoji, no `uppercase`/letter-spacing, button text says what happens. No native `alert/confirm/prompt/select`; use `_shared/Choice`, `_shared/Dialog`, kit `Button`/`Field`/`Card`/`Pill`/`States`. No card inside a card. No layout shift (fixed widths for changing labels, same font-weight in every state). Dates in Buddhist Era via the project's existing admin date formatter. Numbers `tabular-nums`.
- Every data view has loading (skeleton same size), empty, error (Thai + retry), success states. Submit buttons lock while pending.
- Backend tests run on a local `botanic_card_quest_test` database (temporary MariaDB in the scratchpad, owner approved; shut it down and delete it when the plan is done). Never touch the production site or database.
- Commit messages: English, "Area: behaviour", no prefixes, no AI attribution, no Co-Authored-By.

## Review Focus

1. A version published with "now" while a player holds a check-in from the old version: the play must be scored and checked with the old version (Task 5 test `play keeps the check-in version`).
2. Two staff publish the same target from drafts based on the same version: the second gets 409 `VERSION_CHANGED` and nothing is written (Task 4 test `second publish on the same base is refused`).
3. Production values outside the spec bounds that nobody edited: saving a draft that keeps them succeeds with a warning; changing one to another out-of-bounds value fails (Task 1 test `grandfathers unchanged out-of-range values`, Task 3 test `bootstrap copies settings exactly`).
4. Explorer result with `client_started_at` days in the past (offline device with a wrong clock): resolved with the version live at `max(start, received − 2h)` (Task 5 test `explorer clamps old start time`).
5. Old plays with `config_version_id IS NULL` opened in AdminReview: theoretical max uses version 1 of that target (Task 5 test `review uses version 1 for pre-migration plays`).

---

## File Structure

| File | Responsibility |
|---|---|
| `shared/src/rules/gameConfig.ts` (new) | Targets, `GameConfig` type, param specs per game, locked params, `validateGameConfig`, `withGameConfig`, `defaultGameBlock`, `nextBangkokMidnight` |
| `shared/src/api-game-config.ts` (new) | REST types for the admin API |
| `shared/src/index.ts` | export the two new files |
| `database/migrations/017_game_config.sql` (new), `database/schema.sql` | tables + columns |
| `backend/src/modules/game-config/service.ts` (new) | `liveConfig`, `versionById`, bootstrap v1, draft/publish/reuse/cancel, stats, cache |
| `backend/src/modules/game-config/index.ts` (new) | admin router `/admin/game-config…`, `canManageGameConfig` |
| `backend/src/modules/admin/index.ts` | mount the router |
| `backend/src/modules/checkins/service.ts`, `stations/index.ts`, `stations/service.ts`, `plays/service.ts`, `explore/service.ts`, `admin-review/service.ts`, `admin-cards/seasons.ts`, `admin-cards/service.ts`, `admin/stations.ts`, `admin-finance/settings.ts` | consume the resolver / pinned version; close old write paths |
| `frontend/src/api/adminGameConfig.ts` (new) | react-query hooks |
| `frontend/src/pages/admin/AdminStationConfig/` (new: `index.tsx`, `ConfigForm.tsx`, `History.tsx`, `format.ts`) | the station page |
| `frontend/src/pages/admin/AdminStations/index.tsx`, `AdminSettings/index.tsx`, `app/routes.tsx`, `app/paths.ts` | links, read-only fallback column, remove difficulty card, fix subtitle |
| `DECISIONS.md`, `docs/DESIGN.md` | record decisions and load |

---

### Task 1: Shared game config model and validation

**Files:**
- Create: `shared/src/rules/gameConfig.ts`, `shared/src/__tests__/gameConfig.test.ts`
- Modify: `shared/src/index.ts`

**Interfaces:**
- Produces:
  - `export const CONFIG_TARGETS = ['station-1', …, 'station-10', 'explorer'] as const; export type ConfigTarget = (typeof CONFIG_TARGETS)[number];`
  - `export function stationIdOf(t: ConfigTarget): number | null` (`'explorer'` → `null`); `export function targetOfStation(id: number): ConfigTarget`
  - `export interface GameConfig { game: GameId; fallback_game: GameId | null; difficulty: Partial<Record<GameId, Record<Mode, DifficultyParams>>>; step_rules: Partial<Record<GameId, StepRule>>; }`
  - `export type ParamSpec = { key: string; label: string; unit?: string; nullable?: boolean; locked?: boolean } & ({ kind: 'number'; min: number; max: number; step: number } | { kind: 'choice'; options: { value: string; label: string }[] } | { kind: 'bool' });`
  - `export const PARAM_SPECS: Record<GameId, ParamSpec[]>`
  - `export interface ConfigIssue { path: string; code: 'out_of_range' | 'bad_type' | 'missing' | 'locked' | 'not_ascending' | 'unreachable' | 'bad_fallback'; message: string }`
  - `export function validateGameConfig(cfg: GameConfig, base: GameConfig, fallbackOptions: readonly GameId[]): { issues: ConfigIssue[]; warnings: ConfigIssue[] }`
  - `export function withGameConfig(s: Settings, cfg: GameConfig): Settings`
  - `export function defaultGameBlock(game: GameId): { difficulty: Record<Mode, DifficultyParams>; step_rule: StepRule }` (from `DEFAULT_SETTINGS`)
  - `export function nextBangkokMidnight(at: Date): Date`

- [ ] **Step 1: Write the failing tests** in `shared/src/__tests__/gameConfig.test.ts`:

```ts
const base: GameConfig = {
  game: 'leafseeker',
  fallback_game: 'fb_spotdiff',
  difficulty: { leafseeker: DEFAULT_SETTINGS.difficulty.leafseeker, fb_spotdiff: DEFAULT_SETTINGS.difficulty.fb_spotdiff },
  step_rules: { leafseeker: DEFAULT_SETTINGS.step_rules.leafseeker, fb_spotdiff: DEFAULT_SETTINGS.step_rules.fb_spotdiff },
};
it('every seed value of every game is inside its spec', () => {
  for (const [game, modes] of Object.entries(DEFAULT_SETTINGS.difficulty))
    for (const p of Object.values(modes)) for (const [k, v] of Object.entries(p)) expect(specAccepts(game as GameId, k, v)).toBe(true);
});
it('every seed param has a spec entry', () => { /* each key in DEFAULT_SETTINGS.difficulty[game][mode] exists in PARAM_SPECS[game] */ });
it('accepts the base unchanged', () => expect(validateGameConfig(base, base, ['fb_spotdiff', 'fb_quiz']).issues).toEqual([]));
it('rejects a changed number below min', () => { /* leafseeker easy seconds = 1 → issues[0] = { path: 'difficulty.leafseeker.easy.seconds', code: 'out_of_range', … } */ });
it('grandfathers unchanged out-of-range values', () => {
  /* base and cfg both have leafseeker easy seconds 5 → issues [] and warnings[0].code 'out_of_range';
     cfg changes it from 5 to 4 → issues[0].code 'out_of_range' */
});
it('rejects a change to a locked param', () => { /* leafseeker easy bugs 10 → 12 → code 'locked' */ });
it('rejects thresholds that are not ascending', () => { /* pitcher rule thresholds.easy swapped → 'not_ascending' */ });
it('rejects a count rule the difficulty cannot reach', () => { /* count max 10 with bugs locked 10 still passes; per_level 2 with levels 3 → 'unreachable' */ });
it('rejects a fallback outside the station options', () => { /* fallback_game 'fb_frog' with options ['fb_spotdiff'] → 'bad_fallback' */ });
it('withGameConfig overrides only the config games', () => {
  const s = withGameConfig(DEFAULT_SETTINGS, { ...base, difficulty: { ...base.difficulty, leafseeker: { ...base.difficulty.leafseeker!, easy: { ...base.difficulty.leafseeker!.easy, seconds: 100 } } } });
  expect(s.difficulty.leafseeker.easy.seconds).toBe(100);
  expect(s.difficulty.pitcher).toEqual(DEFAULT_SETTINGS.difficulty.pitcher);
});
it('next Bangkok midnight', () => {
  expect(nextBangkokMidnight(new Date('2026-12-17T16:59:59.000Z')).toISOString()).toBe('2026-12-17T17:00:00.000Z');
  expect(nextBangkokMidnight(new Date('2026-12-17T17:00:00.000Z')).toISOString()).toBe('2026-12-18T17:00:00.000Z');
});
```

(`specAccepts(game, key, value)` is a small exported helper the tests use; export it from `gameConfig.ts`.)

- [ ] **Step 2: Run** `npm test -w shared -- gameConfig` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement `gameConfig.ts`.** `PARAM_SPECS` covers every key that appears in `DEFAULT_SETTINGS.difficulty` for all 19 games (labels in Thai, units in Thai). Locked keys (spec, "ช่องที่ผูก…"): leafseeker `bugs`, rainforest_ar `pieces`, pollinator `flowers`, butterfly_ar `targets`, fb_quiz `questions`, folkswipe `items_for_max`, explorer_lens `shots`, pipes `levels`/`grid_from`/`grid_to`, lotuspuzzle `grid`, rootmaze `levels`, fb_spotdiff `differences`, fb_frog `target_pads`, fb_lotusload `target_items`, fb_planthome `plants`, fb_rainforest `items`, fb_orchidmatch `pairs`. Bounds: chosen per param so they include every seed value (the first test enforces this); seconds-type params 15–300 step 5 unless the seed needs wider. Step rules: only `thresholds` values are editable (ascending, first > 0, 10 values per mode); other rule types are copied as is and their fields are locked. `unreachable` is checked only for `count` (max ≤ locked count param) and `per_level` (per_level × levels ≥ 10). Grandfathering: a value equal to the same path in `base` never yields an issue, only a warning when it is outside the spec. `nextBangkokMidnight`: Bangkok is UTC+7 with no DST; compute with the existing `shared/src/time.ts` helpers if they fit, else `+7h`, floor to day, `+1 day`, `−7h`.
- [ ] **Step 4: Run** `npm test -w shared` — Expected: all pass; `npm run typecheck -w shared` clean.
- [ ] **Step 5: Commit** `Shared: game config model, parameter bounds and validation`

### Task 2: Migration and schema

**Files:**
- Create: `database/migrations/017_game_config.sql`
- Modify: `database/schema.sql` (append the two tables after `settings_history`; add `config_version_id` to `checkins` and `plays`), `backend/test/foundation.test.ts` (or the test that checks schema version)

**Interfaces:**
- Produces: tables `game_config_versions(id, target, version_no, config, effective_at, cancelled_at, cancelled_by, source_version_id, note, created_by, created_at)` with `UNIQUE uq_gcv_target_no (target, version_no)`, `KEY ix_gcv_live (target, effective_at)`; `game_config_drafts(target PK, config, base_version_no, revision, updated_by, updated_at)`; `checkins.config_version_id`, `plays.config_version_id` (BIGINT UNSIGNED NULL, FK `fk_ci_gcv`, `fk_play_gcv` → `game_config_versions(id)`), `KEY ix_plays_gcv (config_version_id)`; schema_version `1.0.16`.

- [ ] **Step 1: Write the failing test** in the existing foundation/schema test: `schema has game config tables and version 1.0.16` — query `information_schema.COLUMNS` for `checkins.config_version_id`, `plays.config_version_id`, and `SELECT version FROM schema_version WHERE version = '1.0.16'`.
- [ ] **Step 2: Run** after reloading the test DB from `schema.sql` + `seed.sql` — Expected: FAIL.
- [ ] **Step 3: Write the migration** with `CREATE TABLE IF NOT EXISTS` and the procedure pattern of `003_shops_admin.sql` (information_schema checks) for the two `ADD COLUMN`s, the FKs and the index. No `CHECK` on `target` (MariaDB 10.4 vs MySQL 8 differences); the server validates targets. Update `schema.sql` and its version row.
- [ ] **Step 4: Verify** (a) reload the test DB from schema+seed, run the test → PASS; (b) re-apply like CI: `DELETE FROM schema_version WHERE version = '1.0.16'` then `bash tools/apply-migrations.sh botanic_card_quest_test -h 127.0.0.1 -uroot` → exit 0; (c) build a DB from `git show origin/main:database/schema.sql` + seed and run `apply-migrations.sh` → exit 0 and the columns exist.
- [ ] **Step 5: Commit** `Database: tables for versioned game config, version id on check-ins and plays`

### Task 3: Backend config service

**Files:**
- Create: `backend/src/modules/game-config/service.ts`, `backend/test/game-config-service.test.ts`

**Interfaces:**
- Consumes: Task 1 (`GameConfig`, `ConfigTarget`, `validateGameConfig`, `defaultGameBlock`, `nextBangkokMidnight`, `stationIdOf`), `fallbackOptions(stationId)` from `stations/service.ts`, `settings()`, `tx/one/q/exec`, `audit`, `now()`.
- Produces:
  - `export interface ConfigVersion { id: number; target: ConfigTarget; version_no: number; config: GameConfig; effective_at: Date; cancelled_at: Date | null; source_version_id: number | null; note: string | null; created_by: number | null; created_at: Date }`
  - `export async function liveConfig(db: Db, target: ConfigTarget, at: Date): Promise<ConfigVersion>` (bootstraps v1 when the target has no row)
  - `export async function versionById(db: Db, id: number): Promise<ConfigVersion | null>`
  - `export async function firstVersion(db: Db, target: ConfigTarget): Promise<ConfigVersion>`
  - `export async function pendingVersion(db: Db, target: ConfigTarget, at: Date): Promise<ConfigVersion | null>`
  - `export async function saveDraft(target: ConfigTarget, cfg: GameConfig, revision: number | null, staffId: number, at: Date): Promise<DraftRow>` (`revision` null = create from latest; mismatch → 409 `DRAFT_CHANGED` with `{ draft }`; invalid → 400 `CONFIG_INVALID` with `{ issues }`)
  - `export async function publishDraft(target: ConfigTarget, baseVersionNo: number, effective: 'now' | 'midnight', note: string | null, staffId: number, at: Date): Promise<ConfigVersion>`
  - `export async function reuseVersion(target: ConfigTarget, versionNo: number, effective: 'now' | 'midnight', note: string | null, staffId: number, at: Date): Promise<ConfigVersion>`
  - `export async function cancelVersion(target: ConfigTarget, versionNo: number, staffId: number, at: Date): Promise<ConfigVersion>`
  - `export function clearConfigCache(): void`
  - `export interface DraftRow { target: ConfigTarget; config: GameConfig; base_version_no: number; revision: number; updated_by: number | null; updated_at: Date }`

- [ ] **Step 1: Write the failing tests** (DB, `resetStaffData` + truncate the two new tables in `beforeEach`; freeze time with `setBangkokTime`):
  - `bootstrap copies settings exactly` — set `settings.difficulty.leafseeker.easy.seconds = 7` (out of bounds) and `stations.fallback_game` of station 2 to a non-seed option; `liveConfig(db,'station-2',now())` → `version_no 1`, `config.fallback_game` equals the column, `config.difficulty.leafseeker.easy.seconds === 7`, `step_rules` equal the settings rules of both games; calling twice creates one row.
  - `explorer bootstrap has no fallback` — `config.game === 'explorer_lens'`, `fallback_game === null`.
  - `publish now becomes live at once` / `publish midnight stays pending until 00:00 Bangkok` — at 10:00 Bangkok publish midnight → `liveConfig(…, 23:59)` still v1, `liveConfig(…, next 00:00)` is v2.
  - `second publish on the same base is refused` — two drafts cannot exist, so simulate: publish v2 from base 1, then `publishDraft(target, 1, …)` with a new draft whose base is 1 → 409 `VERSION_CHANGED`, row count unchanged.
  - `draft revision mismatch is refused` → 409 `DRAFT_CHANGED`.
  - `only one pending version` → second midnight publish → 409 `PENDING_EXISTS`.
  - `cancel only before effective` — cancel pending → ok, `liveConfig` ignores it; cancel live → 409 `NOT_PENDING`.
  - `reuse copies config and keeps history` — reuse v1 after v2 → v3 with `source_version_id` = v1.id, `config` deep-equal v1, v1 row unchanged.
  - `invalid draft is refused` → 400 `CONFIG_INVALID` with `issues[0].path`.
  - `publish writes audit` — `audit_log` row `action 'game_config_publish'`, `target` = the target, payload `{ version_no, effective_at }`.
- [ ] **Step 2: Run** `npm test -w backend -- game-config-service` — Expected: FAIL.
- [ ] **Step 3: Implement.** Bootstrap: build from `await loadSettings(db)` (the DB value, not the cached `settings()`) and `stations` row; `INSERT IGNORE` v1 with `effective_at = at`, note `'ย้ายจากค่าเดิม'`, `created_by NULL`. Live query: `WHERE target = ? AND effective_at <= ? AND cancelled_at IS NULL ORDER BY version_no DESC LIMIT 1`. Publish in `tx`: `SELECT … FOR UPDATE` the latest version_no of the target; compare with draft base; validate with `validateGameConfig(draft, baseVersion.config, fallbackOptions(id) or [])`; INSERT `version_no + 1`; DELETE draft; `audit` with the connection. Cache: `Map<ConfigTarget, { version: ConfigVersion; until: number }>` where `until` = the pending version's `effective_at` or +60 s, cleared by `clearConfigCache()` after every write. Errors use `conflict`, `bad`, `notFound`, `forbidden` from `backend/src/lib/errors.ts` (409 bodies carry `details`).
- [ ] **Step 4: Run** backend tests for the file — PASS; then full `npm test -w backend` — all pass.
- [ ] **Step 5: Commit** `Game config: versions, drafts, publish, roll back and cancel on the server`

### Task 4: Admin API and closing the old write paths

**Files:**
- Create: `backend/src/modules/game-config/index.ts`, `shared/src/api-game-config.ts`, `backend/test/game-config-api.test.ts`
- Modify: `backend/src/modules/admin/index.ts` (mount), `shared/src/index.ts`, `backend/src/modules/admin/stations.ts` (reject `fallback_game`), `backend/src/modules/admin-finance/settings.ts` (reject `difficulty`, `step_rules` in PUT; drop `difficulty_stats` from the GET response and its type), `shared/src/api-admin-finance.ts`

**Interfaces:**
- Consumes: Task 3 service.
- Produces (shared types):
  - `AdminGameConfigListRow { target; name_th: string; game: GameId; fallback_game: GameId | null; live_version_no: number; pending: { version_no: number; effective_at: string } | null; has_draft: boolean; active: boolean; force_fallback: boolean }`
  - `AdminGameConfigDetail { target; name_th; live: AdminConfigVersion; pending: AdminConfigVersion | null; draft: AdminConfigDraft | null; specs: Record<string, ParamSpec[]>; fallback_options: GameId[]; stats: Record<number, Partial<Record<Mode, { plays: number; avg_step: number }>>> ; card: { template_id: number; plant_name_th: string; review_status: string } | null }` (stats keyed by version_no, for live and the version before it; card from the latest season's `season_stations`)
  - `AdminConfigVersion { version_no; config: GameConfig; effective_at: string; cancelled_at: string | null; note: string | null; created_by_name: string | null; created_at: string; source_version_no: number | null }`
  - `AdminConfigDraft { config: GameConfig; base_version_no: number; revision: number; updated_by_name: string | null; updated_at: string; warnings: ConfigIssue[] }`
  - `AdminConfigPublish { base_version_no: number; effective: 'now' | 'midnight'; note?: string }`
  - Router: `export function canManageGameConfig(role: 'admin' | 'staff'): boolean`; routes exactly as the spec's API table, behind `staffSession()` and then `canManageGameConfig`, else 403 `FORBIDDEN`. `GET …/versions?before=<version_no>&limit=<1..50, default 20>`.

- [ ] **Step 1: Write the failing tests** (supertest with `staffAgent(app, login, role)`):
  - `staff and admin can both publish` (role `'staff'` → 200).
  - `every route goes through canManageGameConfig` — `vi.spyOn` the exported function to return false → each of the 8 routes answers 403.
  - `list has 11 targets in order` (station-1…10, explorer).
  - `bad target → 404 TARGET_NOT_FOUND`.
  - `versions are paged` (create 25 versions via reuse; default 20, `before` works).
  - `PATCH /admin/stations/:id with fallback_game → 400 FALLBACK_MOVED`; `active`/`force_fallback` still 200.
  - `PUT /admin/settings with difficulty → 400 SETTINGS_KEY_MOVED`; other keys still save.
  - `publish answers 409 VERSION_CHANGED body` contains `{ error: { code: 'VERSION_CHANGED' } }` and no stack text.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** the router and shared types; validate params with zod (`target` in `CONFIG_TARGETS`, `no` positive int, body shapes). Names of staff come from `staff_users.display_name`. Stats: `SELECT config_version_id, play_mode, COUNT(*), AVG(step) FROM plays WHERE config_version_id IN (?, ?) AND review_status <> 'voided' GROUP BY …`.
- [ ] **Step 4: Run** full backend tests — PASS (update any existing test that sent `fallback_game` to PATCH stations or `difficulty` to PUT settings so it now expects the 400).
- [ ] **Step 5: Commit** `Game config: admin API, fallback and difficulty edits move off the old pages`

### Task 5: Pin versions on the play paths

**Files:**
- Modify: `backend/src/modules/checkins/service.ts` (insert `config_version_id`; `checkCheckin` returns it), `backend/src/modules/stations/index.ts` (brief), `backend/src/modules/stations/service.ts` (station views take `fallback_game` from `liveConfig`), `backend/src/modules/plays/service.ts`, `backend/src/modules/explore/service.ts`, `backend/src/modules/admin-review/service.ts`, `backend/src/modules/admin-cards/seasons.ts`, `backend/src/modules/admin-cards/service.ts`, `shared/src/api-walk.ts` (`StationBrief.config_version: number`)
- Test: `backend/test/game-config-pinning.test.ts`

**Interfaces:**
- Consumes: `liveConfig`, `versionById`, `firstVersion`, `withGameConfig`, `targetOfStation`.
- Produces: `StationBrief.config_version`; `plays.config_version_id` set on every new station and explorer play.

- [ ] **Step 1: Write the failing tests:**
  - `check-in stores the live version` — after `checkinToken`, `checkins.config_version_id` = v1.id.
  - `brief uses the check-in version` — publish v2 "now" with `leafseeker easy seconds` changed after check-in; brief `params.seconds` is the v1 value and `config_version` = 1; a new check-in then gets v2.
  - `play keeps the check-in version` — check in, publish v2 "now" whose pitcher thresholds make the same raw score a lower step; POST /plays → step from v1, `plays.config_version_id` = v1.id.
  - `fallback comes from the version` — v2 changes `fallback_game`; GET /stations shows the new fallback only after v2 is live (midnight case: still old at 23:59).
  - `fallback play checks the pinned fallback` — game mismatch decided with the check-in's version.
  - `explorer clamps old start time` — publish v2 now; explorer play with `client_started_at` 3 days ago → version live at `received − 2h` (v2 if published more than 2 h before, else v1); assert `plays.config_version_id`.
  - `review uses version 1 for pre-migration plays` — insert a play with `config_version_id NULL`; AdminReview detail theoretical max equals the one computed from v1.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Every scoring/plausibility call uses `withGameConfig(s, version.config)`; the brief resolves the latest unexpired check-in of this user/run/station (`ORDER BY id DESC LIMIT 1`), else `liveConfig`. Station views: one helper `withLiveFallback(rows)` in `stations/service.ts` used by every place that returns `fallback_game`. Explorer at-time = `max(min(start, received), received − 2h)`. Remove reads of `stations.fallback_game` for play logic (keep the column).
- [ ] **Step 4: Run** full backend tests — PASS.
- [ ] **Step 5: Commit** `Plays: score every result with the game config version it started on`

### Task 6: Frontend API hooks

**Files:**
- Create: `frontend/src/api/adminGameConfig.ts`, `frontend/src/api/fixtures/adminGameConfig.ts` (exports `routes: FixtureRoute[]` like `fixtures/adminShops.ts`; `fixtures/index.ts` picks it up automatically)
- Test: `frontend/src/api/adminGameConfig.test.tsx`

**Interfaces:**
- Produces: `ADMIN_GAME_CONFIG_KEY = ['admin', 'game-config'] as const`; `useGameConfigList()`, `useGameConfig(target)`, `useGameConfigVersions(target, before?)`, `useSaveDraft()`, `useDiscardDraft()`, `usePublish()`, `useReuseVersion()`, `useCancelVersion()`; every mutation invalidates the list and that target's detail.

- [ ] **Step 1: Test** `publish invalidates list and detail` and `save draft sends revision` with the `vi.mock('@/api/client')` pattern from `AdminShops/rewardsDialog.test.tsx`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** `npm test -w frontend -- adminGameConfig` — PASS.
- [ ] **Step 5: Commit** `Admin: data hooks for the station game config`

### Task 7: Station page, stations table, settings page

**Files:**
- Create: `frontend/src/pages/admin/AdminStationConfig/index.tsx`, `ConfigForm.tsx`, `History.tsx`, `format.ts`, `stationConfig.test.tsx`
- Modify: `frontend/src/app/routes.tsx` (`['/admin/stations/:target', 'admin/AdminStationConfig']` after `qr-print`), `frontend/src/app/paths.ts` (`adminStationConfig: (t: ConfigTarget) => \`/admin/stations/${t}\``), `frontend/src/pages/admin/AdminStations/index.tsx` (station name links; fallback column becomes text plus live version number and a "มีฉบับรอมีผล" pill; remove the fallback `Choice`), `frontend/src/pages/admin/AdminSettings/index.tsx` (remove the difficulty card and dialog, replace with one line + link "ค่าความยากย้ายไปอยู่ในหน้าจัดการแต่ละด่าน"; change `SUBTITLE` to `'แก้แล้วกดเผยแพร่ มีผลกับรอบที่ซื้อหลังจากนั้น'`), delete `AdminSettings/Difficulty.tsx` if nothing else imports it

**Interfaces:**
- Consumes: Task 6 hooks, Task 1 `PARAM_SPECS`/`validateGameConfig` (client-side pre-check, same messages).

Page sections in order (one `Card` each, stacked; nothing framed inside a card): header with emergency controls (reuse the existing close-with-reason and force-fallback behaviour from `AdminStations`), "ใช้อยู่", "ฉบับรอมีผล" (only when present), "ร่าง" (or a button "แก้ค่าเกม" that creates the draft), "ผลเล่นจริง", "การ์ดและพืช", "ประวัติ". Thai copy for errors: `DRAFT_CHANGED` → "มีคนบันทึกร่างนี้ไปก่อนแล้ว โหลดร่างล่าสุดมาให้แล้ว ตรวจแล้วบันทึกอีกครั้ง"; `VERSION_CHANGED` → "มีคนเผยแพร่ฉบับใหม่ไปก่อนแล้ว ร่างนี้สร้างจากฉบับเก่า เริ่มร่างใหม่จากฉบับล่าสุด"; `PENDING_EXISTS` → "มีฉบับที่รอมีผลอยู่แล้ว ยกเลิกฉบับนั้นก่อน"; `CONFIG_INVALID` → message under each field; `NOT_PENDING` → "ฉบับนี้มีผลไปแล้ว ยกเลิกไม่ได้ ใช้ปุ่มย้อนกลับแทน". Effective choice via `Choice` with labels "เที่ยงคืนนี้ (แนะนำ)" / "ทันที"; publishing "ทันที" opens a `Dialog` that names the station and says players who already scanned keep the old values. Diff vs live: changed fields show "เดิม 60 วินาที" next to the input in text (not colour only).

- [ ] **Step 1: Write the failing tests** (`stationConfig.test.tsx`, mocked client): renders four states; `creating a draft copies the live values`; `changed field shows the old value`; `out-of-range change shows the reason under the field and blocks publish`; `grandfathered value shows the warning and allows save`; `publish now asks for confirmation`; `409 VERSION_CHANGED shows the Thai message and keeps the form`; `history reuse calls reuse with the version number`; `buttons lock while pending`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** `npm test -w frontend` and `npm run typecheck`, `npx eslint frontend/src` — PASS / clean.
- [ ] **Step 5: Visual check** in Edge with `?fixture=design` at 1440×900: station page, a draft with one changed and one grandfathered field, stations table; measure bounding boxes before/after toggling the effective choice and pressing save (0 moved besides intended). Save screenshots to the scratchpad only.
- [ ] **Step 6: Commit** `Admin: station page to edit, publish and roll back game settings`

### Task 8: Docs and final verification

**Files:**
- Modify: `DECISIONS.md` (rows: per-station difficulty and step rules; midnight default; grandfathering; locked coupled params; staff = admin permission via `canManageGameConfig`; bootstrap in code instead of SQL), `docs/DESIGN.md` (data growth and cache numbers from the spec's load section)

- [ ] **Step 1:** Write the rows.
- [ ] **Step 2: Run everything:** `npm run typecheck`, `npx eslint .` (no new warnings), `npm test` (shared, backend on the test DB, frontend). Expected: all pass.
- [ ] **Step 3: Build** `npm run build`; check `frontend/dist/assets` has no `.map` and the admin chunk for the station page is lazy (its own file).
- [ ] **Step 4: Commit** `Docs: decisions and load for versioned game config`
