# Rules: GP per station play

Source of truth is the code in `shared/src/rules/gp.ts` and `shared/src/rules/play.ts`. This page says what they do.

## GP per play (2026-12-23)

- GP from a station game = `roundTens(ATK / play_divisor_<mode>)`, rounded to the nearest ten. The divisors are in `settings.gp_sources`: hard 3, medium 8, easy 8 (`play_divisor_hard`, `play_divisor_medium`, `play_divisor_easy`). Examples: 2,500 / 3 = 833, paid 830; 1,250 / 8 = 156, paid 160; 500 / 8 = 62.5, paid 60.
- A divisor may have one decimal place (at least 1). Migration 026 boosts them for now to hard 1.7, medium 1.7, easy 1.9: 1,900 / 1.7 = 1,117.6, paid 1,120; 1,100 / 1.9 = 578.9, paid 580. The seed keeps 3/8/8.
- When a divisor key is missing, `playGp` falls back to `play_divisor` with rounding down, as before.
- Station 6 (heritage) has no ATK of its own and uses the same rule on the ATK of its mode row (`heritageStationGp`).
- Explorer cards keep their own rule: `min(explore_cap, floor(ATK / explore_divisor))`.

## Replays

- A replay at a station pays its full GP, even when lower than an earlier play that day. `replayDelta` is not used for station plays.
- A player can play a station up to `replays_per_day` times (3) per Bangkok day. The count is the rows of `plays` for that user, station and `play_date`; the fourth attempt is refused with `REPLAY_LIMIT`.
- Explorer spots keep the same daily limit but still pay only the difference over the best result so far (`replayDelta`).
- Unchanged: check-in GP (first check-in of a run), quiz, scan, run bonuses, duel GP. GP already earned is not rescaled.
