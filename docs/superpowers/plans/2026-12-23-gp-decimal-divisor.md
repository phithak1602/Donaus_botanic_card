# GP decimal divisors Implementation Plan

**Goal:** Divisor keys in `gp_sources` take one decimal place; migration 026 sets 1.7/1.7/1.9.

**Spec:** docs/superpowers/specs/2026-12-23-gp-decimal-divisor-design.md

## Global Constraints
- Divisor keys: `play_divisor`, `play_divisor_hard`, `play_divisor_medium`, `play_divisor_easy`, `explore_divisor`. Range 1 to 1,000,000, at most one decimal place.
- Other `gp_sources` keys stay whole numbers from 0.
- Migration touches a value only when it is still 3 (hard), 8 (medium), 8 (easy).

## Review Focus
- Float noise: 1.7 typed in the admin must pass the one-decimal check (`1.7 * 10` is 17.000000000000004).
- A non-divisor key with a decimal (checkin 1.5) is still refused by backend and Points tab.
- Migration run twice changes nothing and writes one history row only.
- A divisor staff already changed (e.g. hard 4) is left alone by the migration.

### Task 1: shared rule pins the new numbers
- [ ] `rules04.test.ts`: `it('decimal divisors pay the boosted GP')` with hard 1.7, medium 1.7, easy 1.9: `playGp(1900,g,'hard')===1120`, `playGp(1500,g,'medium')===880`, `playGp(1100,g,'easy')===580`. Passes with today's code (characterisation).

### Task 2: backend accepts one decimal on divisors
- [ ] `admin-finance.test.ts`: PUT with hard 1.7, medium 1.7, easy 1.9 → 200 and stored; `play_divisor_hard: 1.75` → 400; `play_divisor_easy: 0.9` → 400; `checkin: 1.5` → 400. Watch it fail.
- [ ] `settings.ts`: per-key schema, `tenth(1, 1_000_000)` for divisor keys, `int(0, 1_000_000)` otherwise.

### Task 3: Points tab accepts one decimal on divisors
- [ ] `checks.test.ts`: `play_divisor_hard: 1.7` no problem; `1.75` and `0.9` problem "ใส่ตัวเลขตั้งแต่ 1 ทศนิยมได้ 1 ตำแหน่ง"; `checkin: 1.5` still "ใส่จำนวนเต็มตั้งแต่ 0".
- [ ] `checks.ts`: divisor check uses a one-decimal test.

### Task 4: migration 026
- [ ] `migration-026.test.ts`: with 3/8/8 → 1.7/1.7/1.9 after two runs, one history row, schema_version 1.0.25; with hard already 4 → hard stays 4.
- [ ] `026_gp_boost.sql`.

### Task 5: docs
- [ ] DECISIONS.md row, docs/04-rules.md divisor line, docs/DESIGN.md note.
