# Back office "แบบ ข" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Light back office (แบบ ข), today's player stats, and a post-game review with a feedback page.

**Architecture:** The frame lives in `AdminShell` and the kit, so restyling them restyles every page. New data comes
from the existing `/admin/dashboard` (extended) plus three bounded endpoints. Reviews are one table, one GP ledger row.

**Tech Stack:** React 19 + Vite + vitest/testing-library, Express + mysql2 + zod, shared types in `@bcq/shared`.

**Spec:** `docs/superpowers/specs/2026-12-18-admin-design-b-design.md`

## Global Constraints

- Prettier: singleQuote, printWidth 120, trailingComma all, semi. No comments in new source code. No `any`.
- No new npm dependency. Icons and charts are inline SVG in `frontend/src/pages/admin/_shared/icons.tsx` and the page.
- Colours only from `C` in `_shared/ui.ts`. Page ground `#F1F5F9`, panel white radius 24 no border, accent `#047857`.
- No yellow/gold, no side stripes, no card in card, no layout shift, no native select/alert/confirm, no emoji, no "·".
- Dates Buddhist Era via `thaiDate`; numbers `tabular-nums`.
- Commit messages English "Area: behaviour", no AI attribution, never commit `.claude/`.
- Every list endpoint bounded (limit ≤ 50, range ≤ 30 days).

## Review Focus

1. A player submits the review twice (double tap, two devices): one review row and one GP row only (409 on the second).
2. A review for a run that is not the caller's, or a refunded run: 404, no GP.
3. A comment holding a phone number ("โทร 0812345678"): stored and shown masked.
4. Today with no runs at all: overview shows zeros, empty chart and an empty-state line, not an error.
5. Narrow window (< 900 px): sidebar stacks above, sign-out still reachable, top bar wraps without overlap.

---

### Task 1: Frame and kit restyle

**Files:** Modify `frontend/src/pages/admin/_shared/{ui.ts,AdminShell.tsx,kit/Card.tsx,kit/StatTile.tsx}`,
`frontend/src/styles/base.css`; Create `frontend/src/pages/admin/_shared/icons.tsx`,
`frontend/src/pages/admin/_shared/AdminShell.test.tsx`.

**Interfaces — Produces:** `AdminSection` adds `'feedback'`; `Icon({ name, size? })` with names
`home, users, alert, chat, wallet, map, cards, store, gear, help, logout, search, bell, download, calendar`.

- [ ] Test `AdminShell.test.tsx`: menu shows groups "งานประจำวัน" and "ตั้งค่าเกม"; item "ความเห็นผู้เล่น" links
  `/admin/feedback`; "ออกจากระบบ" button present; typing `0812344521` in the top-bar search and pressing Enter
  navigates to `/admin/pins?phone=0812344521`; bell link to `/admin/review` labelled with the count.
- [ ] Run, see it fail. Implement: white sidebar, groups, icons, account box, top bar. `C.bg = '#F1F5F9'`, menu tokens
  light (`menuBg '#FFFFFF'`, text `#475569`, on bg `#ECFDF5` text `#047857`). Card/StatTile: no border, radius 24.
- [ ] Frontend tests + typecheck green. Commit `Admin: light frame with grouped icon menu and top bar`.

### Task 2: Review storage and player endpoints

**Files:** Create `database/migrations/019_run_reviews.sql`, `backend/src/modules/reviews/{index.ts,service.ts}`,
`backend/test/reviews.test.ts`, `shared/src/api-reviews.ts`; Modify `database/schema.sql`, `database/seed.sql`
(`gp_sources.review: 20`), `shared/src/index.ts`, `backend/src/lib/ledger.ts` (reason `'review'`),
`shared/src/api-rewards.ts`, `backend/src/modules/all.ts`, `backend/src/modules/admin-finance/settings.ts`
(`GP_KEYS` unchanged; `review` optional), `shared/src/defaults.generated.json` (`npm run gen -w shared`).

**Interfaces — Produces:**
`GET /me/runs/:id/review → RunReviewState { can_review: boolean; reviewed: boolean; gp: number; stations: { id: number; name: string }[] }`;
`POST /me/runs/:id/review` body `RunReviewRequest { stars: 1..5; fav_station_id: number | null; comment: string | null (≤500) }`
→ `RunReviewResult { gp_added: number; balance: number }`; errors 404 `RUN_NOT_FOUND`, 409 `ALREADY_REVIEWED`,
409 `RUN_NOT_ENDED` (run active and not completed); `maskPhones(text: string): string` in `reviews/service.ts`
(runs of 9–10 digits, spaces/dashes allowed, become `xxx-xxx-` + last 4).

- [ ] Tests: completed run → 200, gp_added 20, one ledger row reason review; second POST 409; other user's run 404;
  active run 409 RUN_NOT_ENDED; expired run allowed; stars 0 → 400; comment with `0812345678` stored masked;
  `maskPhones` unit cases.
- [ ] Implement; migration ends `INSERT INTO schema_version (version) VALUES ('1.0.18');`.
- [ ] Backend tests green. Commit `Reviews: players rate a finished run once for 20 GP`.

### Task 3: Today stats endpoints

**Files:** Modify `backend/src/modules/admin-finance/dashboard.ts`, `shared/src/api-admin-finance.ts`;
Create `backend/src/modules/admin-finance/today.ts`; Test `backend/test/admin-today.test.ts`.

**Interfaces — Produces:** `AdminDashboard.today: { started: number; playing: number; completed: number; stopped: number;
score_total: number; reviews: number; avg_stars: number | null }`, `AdminDashboard.hourly: { hour: number; n: number }[]`
(Bangkok hour of run start, only hours with n > 0);
`GET /admin/today-players?before=<run id>&limit=20 → AdminTodayPlayers { rows: AdminTodayPlayer[]; next: number | null }`,
`AdminTodayPlayer { run_id; nickname; group_name: string | null; started_at; stations: number; score: number; status: 'playing' | 'completed' | 'stopped' }`.

- [ ] Tests: counts with one completed, one active, one expired run; hourly bucket hour; paging returns `next` and
  no overlap; limit > 50 → 400.
- [ ] Implement with GROUP BY queries (no per-row subqueries).
- [ ] Commit `Dashboard: today's starts by hour, outcomes and the player list`.

### Task 4: Feedback endpoints and retention

**Files:** Create `backend/src/modules/reviews/admin.ts`, `backend/src/jobs/sweep-run-reviews.ts`; Modify
`backend/src/jobs/index.ts`; Test `backend/test/admin-feedback.test.ts`.

**Interfaces — Produces:** `GET /admin/feedback?days=1|7|30 → AdminFeedbackSummary { from; to; reviews; finished_runs;
avg_stars: number | null; stars: number[5] (index 0 = 1 star); fav: { station_id; name; n }[] }`;
`GET /admin/feedback/comments?days&filter=all|text|low&before=<run id> → { rows: AdminFeedbackComment[]; next: number | null }`
with `AdminFeedbackComment { run_id; nickname; stars; fav_station: string | null; stations: number; comment: string | null; created_at }`.
Job `sweep-run-reviews`, cron `23 3 * * *`, deletes rows older than 180 days.

- [ ] Tests for summary maths, filters, paging, days=5 → 400, sweep deletes 181-day row only.
- [ ] Commit `Feedback: review summary, comments and 180-day retention`.

### Task 5: Overview page

**Files:** Rewrite `frontend/src/pages/admin/AdminDashboard/index.tsx` (keep station density and attention panels);
Create `AdminDashboard/charts.tsx`, `AdminDashboard/dashboard.test.tsx`; Modify `frontend/src/api/adminFinance.ts`
(`useTodayPlayers` infinite query, no polling).

- [ ] Tests: renders greeting with display name, "412 คน" style figure from `today.started`, donut legend numbers,
  player table rows and "แสดงเพิ่ม" calling `before=<last run id>`; zero day shows the empty line.
- [ ] Commit `Overview: today's players, hourly chart and round outcomes`.

### Task 6: Feedback page

**Files:** Create `frontend/src/pages/admin/AdminFeedback/{index.tsx,feedback.test.tsx}`, `frontend/src/api/adminFeedback.ts`;
Modify `frontend/src/app/routes.tsx` (`/admin/feedback`).

- [ ] Tests: segmented range switches query `days`, stars bars, comments filter, empty state.
- [ ] Commit `Feedback page: stars, favourite stations and player comments`.

### Task 7: Player review screen and GP setting

**Files:** Create `frontend/src/pages/player/RunReview/{index.tsx,runReview.test.tsx}`, `frontend/src/api/review.ts`;
Modify `frontend/src/app/routes.tsx` (`/run/review`), `frontend/src/app/paths.ts`, `RunComplete/index.tsx`,
`Status/index.tsx` (run-expired CTA), `frontend/public/locales/{th,en,zh}.json`, GPHistory reason label,
`AdminSettings/index.tsx` (GP row "ตอบแบบรีวิวหลังเล่นจบ").

- [ ] Tests: submit disabled until stars chosen; submit posts body and shows "+20 GP"; 409 ALREADY_REVIEWED shows
  thank-you state; skip goes back; button locks while sending.
- [ ] Commit `Run review: three-question form after the run for 20 GP`.

### Task 8: Remaining pages, screenshots, docs

- [ ] Render every admin route in Edge at 1440 and 390 px with fixtures; fix spill, card-in-card, overlap.
- [ ] `docs/DESIGN.md`: run_reviews size and retention, new endpoints and their bounds, polling unchanged.
- [ ] Full test suites (shared, backend, frontend) and typecheck; commit `Admin: pages fit the light frame`.
