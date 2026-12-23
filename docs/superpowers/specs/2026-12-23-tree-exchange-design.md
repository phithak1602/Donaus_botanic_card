# Trees for GP

**Intent:** the garden gives away 100 real trees to players who collect enough GP. The owner wants a tree to cost about 1–2 full passes on hard, 4–5 on medium and 6–7 on easy (at step 8), so playing well matters and every mode can reach it. Launch is free play, so nothing here mentions buying a round. The proposal PDF the owner read is `D:\Intern\Botanic\สูตรแลกต้นไม้ด้วยแต้ม.pdf`.

## Decided by the owner (2026-12-23)

1. Trees use the same GP as the shop discount and the other rewards. There is no separate point.
2. A replay pays full GP, at most 3 plays per station per Bangkok day (`replays_per_day` stays 3).
3. The price starts at 9,000 GP and changes by itself each day: if yesterday's trees ran out, +10% rounded to hundreds, at most 12,000; if trees were left, −10%, at least 9,000.
4. Day 1 has 20 trees. Every later day adds 10 plus whatever was left. 100 trees in all.
5. One phone number gets at most 1 tree a Bangkok day. It can get another on a later day if it has the GP.
6. The garden sets the shop discount rate and the other reward prices itself. The GP-to-baht rate is set by a tester once the garden decides.
7. A player with a play still waiting for staff review cannot redeem a tree until staff have decided it (owner chose this over no check). Flagged plays keep giving GP and cards as they do now; only the tree waits.
8. **Any phone can hand a tree over** (owner, 2026-12-23, "จะได้ง่ายช่วงต้น"). The tree QR opens a page on whatever phone scans it, asking whether the tree was handed over. Pressing the button uses the QR for good. A tree QR lasts 15 minutes from the moment the player presses redeem.

Still open: where trees are picked up. The design makes the place a setting, so the build does not wait for it.

## Goals, non-goals, anti-goals

- Goals: a player sees today's price, how many trees are left today and where to collect one. They redeem with the same QR flow as other rewards. Staff at the pickup point confirm by scanning the QR with any phone, or with the shop scanner.
- Non-goals: choosing a species, delivery, booking for a later day, a separate tree point, changing duel or explorer GP.
- Anti-goals: more than 100 trees given, more than the day's quota given, one phone getting two trees in a day, a price outside 9,000–12,000, a player losing GP without getting a tree.

## Approaches

1. **The tree is one row in `rewards`, with its price and daily quota kept in a new `tree_days` table (picked).** The QR, the 5-minute expiry, the shop confirm, the GP ledger and the history all work as they do now. Only the issue and confirm steps get a tree check. Cost: the generic redemption code gains one branch for the tree.
2. A separate tree module with its own QR and confirm pages. Clean, but it copies the QR, expiry, shop scanner and ledger code that already work, and staff would learn a second scanner.
3. Use the plain reward row and have staff edit price and stock by hand each morning. Nothing to build, but the garden asked for the price to move by itself, and a missed morning breaks the quota.

## The new GP per station play (part of decision 2)

- GP from a station game = ATK ÷ divisor of the mode, **rounded to the nearest ten** (the PDF table does this: 2,500 ÷ 3 = 833 → 830, 1,250 ÷ 8 = 156 → 160, 500 ÷ 8 = 62.5 → 60).
- Divisors: hard 3, medium 8, easy 8. They live in `settings.gp_sources` as `play_divisor_hard: 3`, `play_divisor_medium: 8`, `play_divisor_easy: 8` (flat keys, because `gp_sources` holds numbers only); when a key is missing, `play_divisor` with rounding down is used as today.
- Station 6 (heritage) uses the same rule on its mode row, as today.
- A replay pays its full GP. `replayDelta` is no longer used for station plays; the 3-a-day limit stays where it is (`plays` count per user, station and Bangkok date).
- Unchanged: check-in GP (first check-in of a run only), explorer GP (still its own divisor, cap and replay difference), quiz, scan, run bonuses, duel GP.
- GP already earned stays as it is. No rescale of balances.

## Tree day rules

A new settings row `tree_exchange`:

```json
{"enabled":false,"start_date":null,"total":100,"first_day":20,"per_day":10,
 "start_price":9000,"min_price":9000,"max_price":12000,"step_percent":10,"per_phone_per_day":1,
 "pickup":{"th":"","en":"","zh":""},"qr_minutes":15,"open_claim":true}
```

A new table `tree_days`: `day DATE PRIMARY KEY` (Bangkok date), `quota INT`, `price_gp INT`, `given INT DEFAULT 0`, `created_at`.

- Today's row is made the first time anyone needs it (the rewards page, issuing a QR, the admin tab), inside a transaction: `INSERT IGNORE`, then `SELECT … FOR UPDATE`. No morning job, so a server restart at midnight or a closed day cannot skip the change.
- The values come from one pure function in `shared/src/rules/trees.ts`, `nextTreeDay(prev, givenSoFar, cfg)`:
  - No earlier row: quota = `first_day`, price = `start_price`.
  - Otherwise, from the latest earlier row (days with no row, such as a closed day, are skipped): left = prev.quota − prev.given; quota = min(`per_day` + left, `total` − givenSoFar); price = prev.given ≥ prev.quota ? min(max, round to hundreds of prev.price × 1.1) : max(min, round to hundreds of prev.price × 0.9).
  - Quota is never below 0. Once `total` trees are given, every later day has quota 0.
- Trees count as given when the shop confirms, not when the QR is issued.
- Before `start_date`, or while `enabled` is false, the tree is not shown and cannot be redeemed.

## Redeeming a tree

- The tree is a `rewards` row with a new kind `tree` (an `ALTER` of the enum in a migration). Its `cost_gp` and `stock` are not used: price and quota come from today's `tree_days` row.
- Issuing a QR (`POST /redemptions`, kind `item`) for the tree also checks, in the same transaction, in this order:
  1. the tree is on and today is on or after `start_date`; else `REWARD_NOT_FOUND`;
  2. today's given + issued tree QRs that have not expired < quota; else `TREE_SOLD_OUT_TODAY` (or `TREE_ALL_GIVEN` once `total` is reached);
  3. no tree QR issued (not expired) or redeemed today for any player on this phone number; else `TREE_PHONE_LIMIT`. The phone's player rows are locked with `FOR UPDATE`, the pattern signup uses, so two players on one phone cannot both pass;
  4. the player has no play with `review_status = 'pending'`; else `TREE_REVIEW_PENDING`;
  5. the player has enough available GP at today's price; else `GP_NOT_ENOUGH`.
  The price is stored on the redemption (`gp_used`) when it is issued, and the Bangkok issue day in a new column `redemptions.tree_day DATE NULL` (null for everything that is not a tree), which the quota and phone counts use.
- Handing over (below) locks the `tree_days` row of the day the QR was issued, checks given < quota, adds 1 to `given`, deducts the stored price through `gp_ledger` (reason `redeem`) and marks the QR redeemed, all in one transaction. The rewards `stock` is not touched.
- A tree QR expires 15 minutes after it is issued (`tree_exchange.qr_minutes: 15`). Other rewards and the discount keep `redeem.token_minutes` (5).

## Handing a tree over (decision 8)

- The tree QR holds a link, `https://<site>/t/<token>` with the full 43-character token, instead of the bare token. Any phone camera opens it. The short 8-character code is never accepted on this page, because it could be guessed.
- `/t/<token>` needs no login. It shows the tree's name, the player's nickname, the last 4 digits of the player's phone (`xxx-xxx-1234`), the time the QR was made and the minutes left, and one button "ส่งต้นไม้ให้ผู้เล่นแล้ว". The page is Thai only, like the shop pages.
- Pressing it calls `POST /trees/claim/:token` (no login, rate limited per IP), which does the confirm described above in one transaction. The button locks on the first press.
- Afterwards the page says, in large text, that the tree was handed over and when. A second scan of the same QR says it was already used and when, so staff never hand over twice. An expired QR says it expired and the player can make a new one.
- The player's QR screen changes to "รับต้นไม้แล้ว" by itself, through the realtime update it already uses.
- The shop scanner also accepts the tree QR: it reads the link and takes the token from it. A pickup point with a shop login can keep using it.
- Audit: each hand-over writes `audit` with action `tree_claim`, the IP and the browser string, since no staff account is known. `redemptions.shop_id` and `shop_staff_id` stay null for a hand-over from an unknown phone.

What this trades, and how the design limits it:
- Whoever holds the QR can press the button. The player pressing it on a second phone only spends their own GP and slot, and the staff phone then shows "used". So staff hand a tree over only after the success screen on **their own** phone.
- Someone photographing another player's QR could use it up within 15 minutes. The nickname and phone digits on the page let staff check the person in front of them.
- There is no record of which staff member handed over a tree. When the garden has staff accounts at the pickup point, the setting `tree_exchange.open_claim` (default `true`) can be set to `false`, and then only the shop scanner works.

### Calls made after the builder check (mine, not the owner's)

- **The issue day owns the QR.** A QR issued at 23:58 and confirmed at 00:02 counts on the row, the phone limit and the price of the day it was issued.
- **Confirm re-checks the 100.** Besides given < quota on the issue-day row, confirm checks that `SUM(given)` over all rows is still below `total`. An old QR therefore cannot push the giveaway past 100.
- **Confirm honours a live QR.** Turning the tree off or changing the numbers stops new QRs only. A QR already issued is confirmed at its stored price while it lasts. The existing balance check at confirm still applies. A refused confirm rolls back and leaves the QR `issued` until it expires.
- **"Left today" is quota − given − tree QRs still live**, on the player tile and in the admin row. It is the same count the issue check uses, so the tile never says trees are left when a QR would be refused.
- **Phone = `users.phone`**, already normalised to 10 digits by `normalisePhone` at signup. Every player on that number counts.
- **`redemptions.kind` stays `item`.** Tree branches look at the reward's kind.
- **One tree row.** The migration seeds the tree `rewards` row and the `tree_exchange` setting (`enabled: false`). The reward editor cannot create or delete a `tree` kind.
- **A day with no row is skipped.** The row is made by the first visit to the rewards page that day. A day without one is a day nobody opened rewards, in practice a closed day.
- **Replays 2 and 3 pay their own full GP**, even when lower than the first. This is decision 2, applied to station plays only.

## What the player sees (rewards page)

The tree is a tile among the rewards, with today's price, "วันนี้เหลือ X ต้น", and the pickup place from the setting. When it cannot be redeemed, the tile says why and what to do, in plain Thai, English and Chinese:

- not enough GP: how many GP are missing;
- the phone already got a tree today: come back tomorrow;
- a play is waiting for staff review: staff will check it, then the tree can be redeemed;
- today's trees are gone: tomorrow adds more;
- all 100 given: the giveaway has ended.

Trees given today are counted live from the server each time the page loads; nothing polls.

## What staff see

- Back office, rewards tab: the tree row shows today's price, quota, given, left and the total given out of 100, a switch to open or close it, and the pickup text in three languages. Staff can change the pickup text and the switch. The numbers in `tree_exchange` (quota, prices, step) are tester-only, like the other points settings.
- Review queue: unchanged. Because a pending play now holds a tree back, staff should clear the queue each day; the existing pending count in the back office shows it.
- Pickup: any phone, through `/t/<token>` (decision 8), or the shop scanner where a shop login exists.

## Load

About 10–20 tree redemptions a day. One extra small query on `GET /rewards` and one row a day in `tree_days`. No new poll, no job.

## Left to the builder

- Error copy wording within the rules above, and the tile layout within the current rewards page style.
- Whether the rounding helper is shared with other GP rounding.
- Test data for `nextTreeDay`, which must cover: day 1, sold out, trees left, a skipped day, the 12,000 and 9,000 bounds, the last day when fewer than `per_day` trees remain, and quota 0 after 100.
