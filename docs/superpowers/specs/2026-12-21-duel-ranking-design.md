# Duel ranking

**Intent:** the owner asked for a ranking of duels ("อยากให้เพิ่ม ranking การดวล") with two periods, season and all time. It is for fun: no prize hangs on it.

## What the player sees

- A page `/duel/ranking`, opened from the duel lobby and from the header of `/leaderboard`.
- Two chips: ฤดูกาล (default) and ตลอดกาล. No split by difficulty: a duel has none.
- Podium for the top 3, rows 4 to 50 with "ชนะ 6 แพ้ 2", own row pinned at the bottom. Same look as `/leaderboard`.
- One line under the chips says what counts.
- Tapping another player's name reports it, as on `/leaderboard`.

## Rules

- Counted match: finished, against a person (friend or random), with a winner, and at least one turn where both sides played. Bots, draws and called-off matches do not count.
- A win over the same opponent counts at most 3 times per Bangkok day. The loser's loss counts only when the win does.
- Order: more wins, then fewer losses, then whoever reached that number of wins first. A full tie shares the rank.
- A player needs one counted win to be on the board.
- A reported name and a deleted account are left out. A reported player sees "รอเจ้าหน้าที่ตรวจ" in the own row.
- Season = matches that ended between the start and end of the current season.

## Approaches

1. **Compute from `matches` when asked, cached (picked).** Past duels count from day one, a rule change needs no data repair.
2. A running total per player, updated when a match ends. Faster to read, but needs a backfill and a repair for every rule change. Not needed at this size.
3. A fourth tab on `/leaderboard`. That page has day and difficulty chips that mean nothing for duels, and hiding them would make the page jump.

## Parts

- `shared/src/rules/duel-board.ts`: limit per pair, order, ranks.
- `GET /api/leaderboard/duel?period=season|all`: public, top 50 plus own row, cached 60 s, dropped when a name is reported or reviewed.
- Migration 021: index `matches (status, match_mode, ended_at)`.
- Page `frontend/src/pages/player/DuelRanking`, sharing the podium, rows, own-row bar and report dialog with `/leaderboard`.

**Not included:** prizes, a day board, seasons in the past, a rating (Elo).
