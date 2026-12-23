# Load and size notes

This file holds the numbers behind design choices that cost bandwidth, storage or server load. A change that moves one of these numbers updates it here.

## How-to-play video (`/howto`)

Reached from QR "01" on the Green Quest poster at the garden entrance.

| Item | Value |
|---|---|
| File | `frontend/src/assets/video/howto-th.mp4`, served as `/assets/howto-th-[hash].mp4` |
| Format | H.264 High, 720x1280, 25 fps, no audio, faststart |
| Length | 75 s |
| Size | 2.7 MB (about 286 kb/s) |
| Poster | `howto-th-poster.webp`, 13 KB |
| Cache | nginx `/assets/`: `public, max-age=31536000, immutable`. A phone that played it once does not download it again until the file changes (new hash). |
| Preload | `preload="none"`: opening the page costs the page and the 13 KB poster; the video downloads only when the visitor presses play. |
| Service worker | Not precached (workbox `globPatterns` does not include mp4), so installing the app does not pull the video. |

Bandwidth, worst case (every scan presses play and watches to the end, no repeat visitors):

| Scans per day | Per day | Per 30 days |
|---|---|---|
| 300 | 0.8 GB | 24 GB |
| 1,000 | 2.7 GB | 81 GB |
| 3,000 | 8.1 GB | 243 GB |

The owner chose to host the video on the game server (2026-12-15). If monthly transfer approaches the VPS quota, move the file to an external video host and change only the `src` of the video on `/howto`; the QR keeps pointing at `/howto`.

## Phone PINs (`phone_pins`, migration 016)

| Item | Value |
|---|---|
| Rows | One per phone number that ever set a PIN. Does not grow with plays or time. At 1,000 new phones a day, about 365,000 rows a year. |
| Row size | About 200 bytes (two bcrypt hashes of 60 characters, a phone, three timestamps): about 70 MB a year at that rate. |
| Personal data | The phone number only. PIN and temporary code are bcrypt hashes; the plain temporary code is shown once on the staff screen and never stored or logged. |
| Retention | The row is deleted in the same transaction as the phone's last player (DELETE /me), or by staff "ล้าง PIN" for a phone with no player. A row with no player (a sign-up left before the player was created) is removed by the `sweep-orphan-pins` job once it is 24 hours old. |
| Sweep job | `sweep-orphan-pins`, cron `17 * * * *` (24 runs a day): one `DELETE ... LEFT JOIN users` over `phone_pins`, using the `phone` primary key and `ix_users_phone`. |
| Lock state | Per phone in the row (20 wrong tries in an hour, 1 h lock). Per phone and IP in API memory (5 in 15 min, 15 min lock), bounded to 10,000 keys, oldest dropped first. |
| Cost per sign-in | One bcrypt compare (cost 10, about 60 ms of CPU). Rate limits above and `verifyPerIp` (30 per 10 min per IP) bound it. |
| Admin lookup | `GET /admin/phone-pins?phone=` returns one phone's players (one grouped query), never a list. |

## Game config versions (`game_config_versions`, `game_config_drafts`, migration 017)

| Item | Value |
|---|---|
| Writes | Staff only: saving a draft, publishing, cancelling, reusing a version. A few per week across all 11 stations. Players never write to these tables. |
| `game_config_versions` growth | At most a few rows a week, each a JSON config under 1 KB (measured: the 10 version-1 rows bootstrapped in the local test database, `LENGTH(config)` 499 to 884 bytes; the spec allows up to 4 KB): well under 1 MB a year. One row per (station, version number); versions are immutable once published. |
| `game_config_drafts` growth | At most 11 rows (one draft per station), each the same size as a version (under 1 KB measured). |
| `checkins` and `plays` | Each gains one 8-byte column holding the pinned version id. At 1,000 plays a day that is about 3 MB a year for each table. |
| Retention | Versions are kept forever: they are the audit trail of which rules a play was scored with, and they are small. A draft is deleted when it is published or discarded. |
| Personal data | None. The tables hold game rules and the id of the staff member who created the version. |
| Reads | `liveConfig` keeps one cache slot per target (station), valid for the version's effective window [from, until) and for 60 seconds. A read at the current time hits the slot and adds no query. A read at a past time outside the window always misses: it runs 2 queries (the version, then `MIN(effective_at)` of the next one) and overwrites the slot, so the next normal play on that target misses too. Reads at a past time are explorer results (at max(start, received - 2 h)), check-ins with no `config_version_id`, and AdminReview of old plays. Play paths also add one primary-key lookup: `POST /plays` and the check-in brief each do one `versionById` read, never cached. |
| Indexes | `uq_gcv_target_no` (station and version number, unique), `ix_gcv_live` (station and effective time, for the live and pending lookups), `ix_plays_gcv` (plays by version id). |
| Polling | None added. The staff page loads on open and refetches after its own actions. |

## Run reviews (`run_reviews`, migration 019) and today's numbers on the overview

| Item | Value |
|---|---|
| Writes | One row per run at most, written by the player after the run ends (`POST /me/runs/:id/review`), in one transaction with its +20 GP ledger row (`gp_sources.review`). A second send gets 409 `ALREADY_REVIEWED` from the primary key. |
| Growth | Assume 1,000 runs a day and 40% answering: about 400 rows a day. A row is about 60 bytes plus the comment (up to 500 characters; Thai is 3 bytes a character in utf8mb4, so at most 1.5 KB, about 150 bytes on average): about 60 KB a day. |
| Retention | 180 days, then the `sweep-run-reviews` job deletes the row (cron `23 3 * * *`, one `DELETE ... WHERE created_at < ?` on `ix_reviews_created`). At the rate above the table stays under about 72,000 rows and 11 MB. DELETE /me also deletes the player's reviews. The GP ledger row stays (it is the money trail). |
| Personal data | The player id and a free-text comment. Phone-like numbers in the comment are masked on write (`xxx-xxx-1234`), and the result is cut to 500 characters so masking never overflows the column. The staff list shows the nickname only, never the phone. |
| `GET /admin/feedback?days=1\|7\|30` | Three grouped queries over runs of the chosen window (`ix_runs_date`): star counts, finished runs, top 5 favourite stations. No row list. |
| `GET /admin/feedback/comments` | Newest review first, keyset paged on `(created_at, run_id)` with an opaque `before` cursor (`<ms>_<run id>`), `limit` at most 50, default 20, window at most 30 days. One query for the page, one for the three filter counts, one `IN (...)` query for stations played on the page's runs. |
| `GET /admin/today-players` | Today's runs only, keyset paged on run id, `limit` at most 50, default 20. Two queries a page (rows, then stations played for those runs). No phone in the response. |
| `GET /admin/dashboard` | Gains three queries: today's run totals by status, today's review count and average, starts per hour. All filter `play_date` with an equality on `ix_runs_date`. |
| Player reads | `/run/complete` adds one `GET /me/runs/:id/review` to decide whether to show the review button. `/err/run-expired` adds `GET /me/runs` plus that one review read. Neither polls. |
| Polling | No new timer. The overview keeps its 60 s poll (1,440 calls a day per open staff screen). The today's-players list refetches only when that poll returns a new `generated_at`, so in practice once a minute while the overview is open: 1,440 more calls a day per screen, 2 queries each. The feedback page loads on open and on range or filter change only. |

## Duel ranking (`GET /leaderboard/duel`, migration 021)

| Item | Value |
|---|---|
| Source | `matches` and `match_turns`, computed when asked. No new table, no new personal data. |
| Growth assumed | 1,000 players a day with 2 duels each against people: 1,000 matches a day, 365,000 a year. |
| Query | One query per board: finished friend and random matches (`ix_match_board (status, match_mode, ended_at)`), an `EXISTS` on the `match_turns` primary key, at most 3 wins per pair and Bangkok day. The season board reads the season's date range only; the all-time board reads every counted match. |
| Cache | 60 s in memory per board (season, all): at most 2 queries a minute whatever the number of players. Dropped when a name is reported or reviewed. |
| Response | Top 50 rows plus the player's own row: nickname, wins, losses. |
| Polling | None. The page loads on open, on a period change and when the player comes back to it after 60 s. |
| Measured (2026-12-21, MySQL 8.0 on a dev PC) | 200,000 matches between 20,000 players: season board 0.7 s, all-time board 2 s. Paid at most once a minute, by the first reader after the cache expires. |
| When to change it | Around 200,000 matches (about 200 days at the assumed rate), keep a running total per player for the all-time board. |

## Duel tiers (`GET /me/duel-rank`, `settings.duel_tiers`, migration 022)

| Item | Value |
|---|---|
| Source | The same counted wins as the duel ranking, this season only. No new table, no new personal data. |
| Query | One query for one player: that player's finished matches in the season's date range (`ix_match_p1`, `ix_match_p2`), with the same rule of 3 wins per pair and Bangkok day. |
| When it is called | On opening the duel page, the "my rank" page and the result page after a win. No polling. Limit 60 requests a minute per player. |
| All-time board | Shows this season's icons, so it also reads the cached season board. The limit of 2 board queries a minute stays the same. |
| Images | Five icons in two sizes: 193 KB (512 px, my rank and tier-up pages) and 41 KB (144 px, lists). All are precached, so installing the app downloads about 234 KB more. |

## Back office pages (migration 023)

| Item | Value |
|---|---|
| Polling | No new timer. The overview keeps its 60 s refresh and the menu badge its 120 s one (1,440 and 720 calls a day per open staff screen, both paused while the tab is hidden). The players tab under it refetches when that answer changes. All other pages load on open and patch or refetch after their own actions. |
| `GET /admin/dashboard` | The old completion query, which read the whole `checkins` table on every refresh, is gone. People at a station come from `ix_checkins_created` (live window only). |
| `GET /admin/stats?from&to` | On demand, at most 400 days, 7 queries. EXPLAIN on MySQL 8.0 with 5,777 runs and 37,438 plays: range scans on `ix_runs_date`, `ix_plays_day`, `ix_checkins_created`; no full scan of the large tables. |
| `GET /admin/ranking?mode&season&page` | On demand, no timer. Uses the same board as the player leaderboard, which the server keeps for 30 s for each level and season, so opening it again within that time only reads the season, the list of seasons (at most 50) and the phone numbers of the 20 rows shown. |
| `GET /admin/bill-discount`, `PUT /admin/bill-discount` | On demand from the rewards tab, no timer. Reads the cached settings; a change writes one settings row, one history row and one audit row, then reloads the settings cache. |
| `GET /admin/players` | 20 rows a page. Measured on MySQL 8.0 with 50,000 users and 100,000 runs: first page 0.13 s, offset 49,000 0.12 s, nickname search 0.08 s, summary 0.18 s. The "all" list scans `users`, so it grows with the number of players; look again at 200,000 players. |
| `GET /admin/shops/stats?from&to` | On demand, at most 400 days, uses `ix_redeem_status`. |
| Feedback | 5 queries when the page opens, 2 per filter or page turn, at most 400 days and 50 rows a page. |
| Other lists | Review 20 a page, history paged (2 queries), seasons at most 100. |
| New indexes | `ix_checkins_created`, `ix_plays_day`, `ix_redeem_status`, `ix_audit_action`. |
| `station_intro` | At most 10 rows of about 1.3 KB, written by staff only, no growth. The player's station brief reads it by primary key (one more read per station). |
| Station pictures | Uploads are resized to 320 px WebP: median 14 KB, largest 44 KB over the repo's own 233 pictures. Old files are kept, there is no sweep. |
| `audit_log` | One row per deleted player and per staff change. A name review keeps the old nickname in the payload after that player is deleted; its retention is not decided yet. |

## Wallpaper files (`PRIVATE_DIR`, `redemptions.file_url`)

| Item | Value |
|---|---|
| Upload | PNG or JPG, portrait, at most 5 MB and 16 million pixels, re-encoded (camera data removed). nginx allows 6 MB per request. Needs `sharp` on the server. |
| Storage | One file per version of a reward. A replaced file stays only while a redemption points to it. 20 rewards with 5 versions each: at most 500 MB. |
| Download | Through the API, owner of the redemption only, 20 a minute. 300 downloads a day of 5 MB: 1.5 GB a day, 45 GB a month at the very most. Staff should upload files of about 1 MB. |
| Retention | Kept as long as a redemption points to the file. |
| Backup | `PRIVATE_DIR` must be in the server backup: players paid points for these files. Default is `private-files` in the folder the API runs from; it must be outside `UPLOAD_DIR`. |

## Tree giveaway (`tree_exchange`, `tree_days`, migration 025)

GP boost (migration 026, 2026-12-23): game divisors hard 1.7, medium 1.7, easy 1.9, so a 9,000 GP tree takes about 8 plays on hard, 10 on medium, 15 on easy. More GP per play means more trees asked for early; the daily quota in `tree_days` still caps them. No new query or table.

| Item | Value |
|---|---|
| People and volume | 100 trees in all, about 10 to 20 tree redemptions a day, one tree per phone number per Bangkok day. |
| `GET /rewards` | One more small query: today's `tree_days` row (primary key). The first visit of a day also makes that row inside a transaction (`INSERT IGNORE`, then `SELECT ... FOR UPDATE`); no morning job, no timer. |
| `/trees/claim/*` | About 20 calls a day (one read when the page opens, one press), no login, rate limited per IP. No poll: the player's own QR screen updates through the realtime channel it already uses. |
| `GET /admin/tree`, `PUT /admin/tree` | On demand from the rewards tab, no timer. A change writes one settings row, one history row and one audit row. |
| Table `tree_days` | 1 row a day (`day`, `quota`, `price_gp`, `given`, `created_at`), at most a few dozen rows over the whole giveaway. No retention job needed. |
| `redemptions.tree_day` | One nullable date column, set only on tree redemptions (at most 100 rows). Quota and phone checks read it with the existing redemption indexes. |
| Personal data | The claim page shows the nickname and the last 4 digits of the phone to anyone holding the QR link for 15 minutes. `audit_log` keeps the IP and browser string of each hand-over (`tree_claim`), at most 100 rows. |
