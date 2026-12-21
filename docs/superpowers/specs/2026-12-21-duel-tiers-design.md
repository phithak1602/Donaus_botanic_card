# Duel tiers

**Intent:** the owner asked for ranks to climb in the duel, with an icon each, "like games do", and approved the five tiers, their numbers and the icons on 2026-12-21. For fun: no prize hangs on a tier.

| Tier | Counted wins this season | Icon |
|---|---:|---|
| เมล็ด | 1 | `rank_seed` |
| ต้นกล้า | 5 | `rank_sprout` |
| ไม้พุ่ม | 15 | `rank_bush` |
| ไม้ใหญ่ | 30 | `rank_tree` |
| ราชาแห่งพฤกษา | 60 | `rank_king` |

## Rules

- A win counts for the tier exactly when it counts for the duel ranking: a person, a played turn, at most 3 a Bangkok day over the same opponent.
- Losing never lowers a tier. A new season starts from zero.
- The numbers are the settings row `duel_tiers` (`{"wins":[1,5,15,30,60]}`, migration 022). Missing or broken: the same numbers from the code.
- The icon always shows this season's tier, also on the all-time board. No counted win this season: no icon, and the space stays.

## What the player sees

- `/duel/ranking`: the icon on the podium, in every row and in the own row.
- `/duel/rank` "ระดับของฉัน", opened from the duel lobby: icon, wins, progress to the next tier, the five tiers.
- After the win that reaches a tier: a full-screen "เลื่อนระดับแล้ว" over the result page, once per match in a tab.

## Approaches

1. **Work the tier out from the counted wins when asked (picked).** Past duels count, changing a number needs no repair, and the server can tell which match reached a tier.
2. Store the tier on the player. Needs a backfill, a season reset job and a repair for each change.
3. Let the page remember the last tier it showed. A new phone would announce an old tier as new.

## Parts

- `shared/src/rules/duel-tier.ts`: tier for a number of wins, next tier, reading the settings row.
- `GET /api/leaderboard/duel`: `tier` on each row and on `mine`.
- `GET /api/me/duel-rank?match=<id>`: the player's own wins, tier, next tier, and `promoted_to` for that match.

**Not included:** demotion, rewards per tier, a tier outside the duel pages, an admin form for the numbers.
