# Back office "แบบ ข": light dashboard, daily stats and post-game review

Owner request (2026-12-18): build the back office to the chosen design "แบบ ข" (canvas
https://claude.ai/artifact/M8ySZGuWbnabM77gpGS51P), add daily player stats ("วันนี้คนเข้ากี่คน ชื่ออะไรบ้าง
คะแนนเท่าไหร่") and a review form after the game, from start to finish. Nothing merges to main without the owner.

## Goals

1. Every back-office page sits on the new frame: white sidebar (256 px) with icon menu in two groups,
   a top bar, slate-100 page ground, white panels with radius 24 and no border.
2. The overview shows today: players started, playing now, completed, run score total, average review stars,
   an hourly chart of starts, a donut of run outcomes, and the list of today's players (name, team, stations, score,
   status) with "แสดงเพิ่ม".
3. A player who finishes all 10 stations, or whose run ended, can answer a 3-question review
   (stars 1–5, favourite station, optional comment) and gets 20 GP once per run.
4. A new page "ความเห็นผู้เล่น" (/admin/feedback): average stars, response rate, star distribution,
   favourite stations, comments list, for today / 7 days / 30 days.
5. GP for the review is a setting ("ตอบแบบรีวิวหลังเล่นจบ", default 20) on the settings page.

## Non-goals

- No role split in the design (memory: one staff role). The existing admin-only menu filter stays as it is.
- No change to what the existing pages do; they only take the new frame and panel look.
- No new dependency (charts and icons are inline SVG).

## Rulings (owner had not answered; recorded here)

- When the form shows: a call-to-action on RunComplete (10 stations) and on the run-ended screen
  (/err/run-expired). It opens /run/review. Not auto-shown, so the celebration screen stays first.
- GP for answering: 20, setting `gp_sources.review`. Paid once per run, in the same transaction as the review.
- "อยากชวนเพื่อน 89%" and "ยากเกินไปมากที่สุด" are dropped from the feedback page: the form approved by the owner
  has no such question. The page shows response rate instead.
- Overview is today only (the 7/30-day switch in the mock is not built; the feedback page has the range).
- Top bar: phone search (goes to /admin/pins?phone=…) and the review bell with its count. The mock's
  "ส่งออกรายงาน" button is not in the top bar (CSV export stays on the finance page).

## Data

- New table `run_reviews` (migration 019): run_id PK, user_id, stars 1–5, fav_station_id NULL, comment
  VARCHAR(500) NULL with phone-like digit runs masked on write, created_at. Retention 180 days, removed by job
  `sweep-run-reviews` (daily). Rows per day ≈ answering players (≤ 1 per run); ~150 bytes per row.
- `gp_ledger.reason` gains `'review'`.
- Lists are bounded: today's players paged 20 per call by run id cursor; feedback comments paged 20 per call;
  feedback range at most 30 days.

## Constraints

House style: Sarabun, slate grey, emerald accent #047857, no yellow, no side stripes, no card inside card, no layout
shift, no native widgets, no emoji, no "·", Buddhist Era dates, tabular numbers, line-height ≥ 1.6. Sign-out always
visible. Player side keeps its own theme (Prompt, green/cream) and i18n th/en/zh.
