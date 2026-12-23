# GP boost with decimal divisors (2026-12-23)

## Intent
The owner wants more GP for now, so a tree (9,000 GP) is in reach sooner:
about 8 plays on hard, 10 on medium, and on easy a full round plus about half a round of replays.
Temporary: the tester sets the divisors back later in the Points tab.

## Approaches
- A. Whole-number divisors 2/2/2: no code change, only a settings edit. Needs 10, 12 and 16 plays, so it misses the target.
- B. Decimal divisors 1.7/1.7/1.9 (picked by the owner): hits 8, 10 and 15 plays. Needs the settings check in the
  backend and the Points tab to accept one decimal place on divisor keys.

## Design (B)
- `gp_sources.play_divisor`, `play_divisor_hard/medium/easy` and `explore_divisor` accept a number from 1 to 1,000,000
  with at most one decimal place. Every other `gp_sources` key stays a whole number.
- `playGp` already computes `roundTens(ATK ÷ divisor)`; no rule change.
- Migration 026 sets hard 1.7, medium 1.7, easy 1.9 only where the value is still 3/8/8, and writes a
  `settings_history` row so the change shows in the Points tab history. seed.sql keeps 3/8/8 as the default.
- Basis for the play counts: step 8 (ATK hard 1,900, medium 1,500, easy 1,100), check-in 20 per station,
  complete bonus 200 after 10 stations. Hard 1,120 GP a play, medium 880, easy 580.

## Non-goals
- No change to tree prices, replay limits, explorer cards or GP already paid.
- No automatic end date; reverting is a settings edit.
