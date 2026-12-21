# Back office rearranged Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build the approved back-office mockup in the product and deploy it.

**Architecture:** Task 1 changes the shared shell, UI kit, database and role rules by one hand. Tasks 2–7 are vertical slices (backend, shared types, page, tests) on disjoint pages and run in parallel in separate worktrees. Task 8 joins, reviews and ships.

**Tech Stack:** React 19, Vite, react-router, TanStack Query; Express, mysql2, zod; `@bcq/shared`; MySQL 8 / MariaDB 10.4; vitest, supertest.

**Spec:** `docs/superpowers/specs/2026-12-21-admin-rearrange-design.md`. Visual spec: the mockup folder named in the dispatch (`gen.py` holds all texts, sizes and colours; `shots1440/*.png`, `shots390/*.png` are the target).

## Global Constraints
- No comments in new source code. Prettier (`npx prettier --check --end-of-line auto`), single quotes, width 120. No `any`, no `@ts-ignore`. An old file that is not Prettier-clean gets its own "Style:" commit first.
- Commit messages in English "Area: behaviour"; no `feat:`; no AI attribution or co-author lines of any kind.
- UI Thai only in the back office; player texts in th, en and zh. No emoji, no "·", no native `<select>`, `alert`, `confirm`. No card inside a card. Nothing moves or resizes on hover, click, loading or selection; same font weight in every state. No Thai word broken in the middle. No yellow or gold and no coloured side stripes in the back office.
- Player pages: text at least 16 px, buttons at least 48 px, width at most 480 px, pictures through `frontend/src/assets/manifest.ts`.
- Every list is paged or bounded. Date filters are ranges (`col >= ? AND col < ?`). No timer polling added.
- Staff may do everything except `step_rules`, `gp_rate`, `redeem`, `gp_sources`, `atk_table`, prices and finance; enforced at the endpoint with 403 `ADMIN_ONLY`.
- Every GP change goes through `gp_ledger` in the same transaction; every staff change writes `audit_log` in the same transaction. Phone numbers leave the server masked only.
- Never print or commit `.env` or secrets.

## Review Focus
- Two devices redeem the last wallpaper or the same GP at the same moment: GP never goes below 0, stock never below 0.
- Staff delete a player who is in the middle of a run, a duel or a team: no error for the others.
- A station has no content row, or a language is empty: the built-in text shows, never a blank tile.
- A date range with no data, a range of one day and a range of a year: charts stay readable and do not scroll the page sideways.
- A season with an approved but incomplete card: publishing is refused and names the cards.

---

### Task 1: Foundation
**Files:** `frontend/src/pages/admin/_shared/**`, `frontend/src/app/{routes.tsx,paths.ts}`, `frontend/src/components/GuideTour.tsx`, `database/{schema.sql,seed.sql,migrations/023_admin_rearrange.sql}`, `backend/src/modules/**` (role checks only), `backend/test/admin-roles.test.ts`, every admin page (header and shell call only).

**Produces (kit, all exported from `_shared/kit`):**
- `AdminShell({ active, title, updatedAt?: number, back?: { to: string; label: string }, tour?: TourStep[], autoTour?: boolean, role?, children })` renders menu, header and help button; `AdminSection` gains `'stats'`. The review count is read by the shell itself (`useReviewCounts`), pages no longer pass it.
- `Panel({ title?, note?, actions?, label?, attached?: boolean, id?, children })`; `Card` becomes the same look so untouched pages change with it.
- `NumberStrip({ value, unit, label, items: { label, value, sub }[], loading? })`
- `Tabs({ label, tabs: { key, label, count?, to? }[], value, onChange? })` and `useTab<K>(keys, fallback)` that reads and writes `?tab=`.
- `DateRangePicker({ value: DateRange, onChange, today, seasonStart?, marked?: Set<string> })`, `interface DateRange { from: string; to: string }`, `presetRange(preset, today, seasonStart)`, `useDateRange()` that keeps `?from=&to=` in the address, `rangeText(range)`.
- `Pager({ page, pages, onPage })` with first, last, numbers and jump (`pageWindow(page, pages)` tested).
- `ManageMenu({ label, items: { label, icon, onSelect | to, danger? }[] })`: three-dot button, menu drawn in a layer above the table, never clipped, closes on Escape, outside press and scroll; arrow keys move.
- `ColumnChart({ label, items: { key, label, value, hot? }[] , format? })`, `BarRow({ label, value, share })`.
- `SearchField`, `CheckBox({ checked, some?, label, onChange })`, `Stars({ value, size })`, `ArrowButton` (green tint, round) and `tone: 'soft' | 'softDanger'` buttons, `Dialog` with `sub` line, round close button and `width`.
- Backend helper `staffSession()` unchanged; helper `isTester(req)`; helper `parseRange(query, { maxDays: 400 })` in `backend/src/lib/range.ts` returning `{ from, to, start: Date, end: Date }` in Bangkok days.

**Database (023, idempotent, schema 1.0.22):**
- `users.rename_notice_at DATETIME(3) NULL`; `rewards.file_url VARCHAR(255) NULL`, `rewards.deleted_at DATETIME(3) NULL`; `redemptions.file_url VARCHAR(255) NULL`; table `station_intro (station_id TINYINT UNSIGNED PRIMARY KEY, content JSON NOT NULL, revision INT UNSIGNED NOT NULL, updated_by BIGINT UNSIGNED NULL, updated_at DATETIME(3) NOT NULL)`; `UPDATE rewards SET kind='wallpaper' WHERE kind IS NULL AND name_th LIKE 'วอลเปเปอร์%'`.
- Indexes: `checkins (created_at)`, `plays (play_date, station_id)`, `redemptions (status, redeemed_at)`.

- [ ] Tests first for `pageWindow`, `presetRange`, `parseRange`, keyboard and clipping of `ManageMenu`, tabs in the address, role matrix (every admin endpoint × staff/admin), migration run twice.
- [ ] Implement; move every page to the new shell; full frontend and backend suites green; commit.

### Task 2: Overview and statistics
Pages `AdminDashboard`, new `AdminStats`; `admin-finance/dashboard.ts`, `today.ts`, new `admin/stats.ts` (`GET /admin/stats?from&to` → `AdminStats { from, to, days: {date, players}[], hours: {hour, runs}[], stations: {id, name, game, players, now, avg_step, plays, fallback_pct, busy, camera}[] }`); shared helper `liveByStation(db, at)` used by dashboard, stats and stations list.
- [ ] Tests: one person with live tokens at three stations is counted once, at the last; range edges in Bangkok time; empty range; staff allowed; dashboard order crowded, camera, scores, names.

### Task 3: Players and review
Pages `AdminPlayers`, `AdminReview`; player notice component mounted on home and map; `admin/players.ts`, `admin-finance/players.ts`, `admin-review/*`, `me`, `users`.
Endpoints: `GET /admin/players?scope=today|all&q=&page=` (20 rows, total, masked phone, last play, gp), `GET /admin/players/summary`, `POST /admin/players/:id/temp-pin`, `POST /admin/players/delete { ids (1–50), reason }`, `GET /admin/review/names/suggest`, name decision accepts the suggested name only when `isRandomNickname(name)`; `/me` returns `rename_notice: boolean`; `POST /me/rename-notice/ack`.
- [ ] Tests: search by phone digits and by nickname with `%`; paging edges; delete reuses the code of `DELETE /me`, writes one audit row per player with the reason, is all-or-nothing; a made-up name is refused; the notice shows once, waits for the end of a game, is cleared by a self rename.

### Task 4: Stations and games
Pages `AdminStations`, `AdminStationConfig`; player `Station`, `GameIntro` read the content; `stations/*`, `game-config/*`, new `admin/station-content.ts`: `GET/PUT /admin/stations/:id/content` (with `revision`, 409 on conflict), `POST /admin/stations/:id/content/images`; type `StationIntro { title, tip: I18nText; rules: { img: string; no: boolean; text: I18nText }[] }` in shared; `/stations/:id/brief` returns `intro: StationIntro | null`.
`parseLatLng(text)` in shared (port of `geo.py`): decimal pair, brackets, degrees-minutes-seconds, Google Maps link; swapped or single value → null.
- [ ] Tests: staff publish with changed `step_rules` → 403, unchanged → 200; missing language falls back to the built-in text; limits 20/24/40/30/60 characters; picture must be a known key or our own upload; all `geo.py` cases.

### Task 5: Cards and seasons
Pages `AdminCards`, `AdminCardEdit`, `SeasonDialogs`; `admin-cards/*`; `cardMissing(tpl): string[]` in shared as the only definition of complete.
- [ ] Tests: saving an incomplete card works; status follows the content; publish refused with the list of incomplete cards; approval endpoints and texts are gone; live season unaffected.

### Task 6: Shops, rewards, rank prizes, wallpaper
Pages `AdminShops/*`, player `Rewards/*`; `admin-shops/*`, `rewards`, `redemptions`. `GET /admin/shops/stats?from&to` (discount per day, top rewards); `POST /admin/rewards/:id/file`, `DELETE /admin/rewards/:id`; `POST /redemptions/wallpaper { reward_id }`; `GET /redemptions/:id/file` (owner only, `Content-Disposition: attachment`).
- [ ] Tests: concurrent redeem; no file → cannot switch on and not listed; other player gets 404; replaced and deleted files stay for old redemptions; landscape, wrong type and over 5 MB refused with Thai messages; staff may edit rewards.

### Task 7: Feedback and settings
Pages `AdminFeedback`, `AdminSettings/*`; `reviews/admin.ts` (`from,to,stars,sort,page`), `admin-finance/settings.ts` (staff read and write everything on the page except tester keys and prices; history without those keys).
- [ ] Tests: star filter and sort with paging; staff PUT of `gp_sources` → 403 and nothing else in the same request is saved; staff GET does not contain tester keys.

### Task 8: Join and ship
- [ ] Merge the slices, all suites, typecheck, lint, Prettier, build, bundle size, no source maps.
- [ ] Every screen at 1440 and 390 in Edge beside the mockup; menus, dialogs and tours used by hand.
- [ ] Whole-branch review (spec and backend security), one fix pass.
- [ ] `DECISIONS.md`, `docs/DESIGN.md` numbers; push, PR, merge, watch the pipeline, check the live site.
