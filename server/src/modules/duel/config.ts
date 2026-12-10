// Duel numbers come from settings: `duel` (seed), `duel_live` (migration 005) and `gp_sources`.
// Timers run on milliseconds derived from them; tests may shorten them with setDuelTimingForTests().
import type { DuelLiveSettings, DuelRulesView, DuelSettings, GpSources, Settings } from '@bcq/shared';
import { ELEMENTS, duelLiveSettings, hasHabitatAdvantage } from '@bcq/shared';
import type { Element } from '@bcq/shared';
import { log } from '../../lib/log';

export interface DuelTiming {
  pickMs: number;
  revealMs: number;
  resultMs: number;
  /** disconnect grace per turn (duel.disconnect_turn_seconds) */
  graceMs: number;
  queueWaitMs: number;
  roomTtlMs: number;
  botThinkMs: [number, number];
  stickerCooldownMs: number;
}

export interface DuelConfig {
  duel: DuelSettings;
  live: DuelLiveSettings;
  gp: GpSources;
  ms: DuelTiming;
}

let testTiming: Partial<DuelTiming> | null = null;
/** Tests only: shorter timers (merged over the settings-derived ones). Pass null to reset. */
export function setDuelTimingForTests(t: Partial<DuelTiming> | null) {
  testTiming = t;
}

let warned = '';
export function duelConfig(s: Settings): DuelConfig {
  const { value: live, missing } = duelLiveSettings((s as unknown as Record<string, unknown>).duel_live);
  const key = missing.join(',');
  if (missing.length && warned !== key) {
    warned = key;
    log.warn({ missing }, 'settings.duel_live incomplete: using defaults (apply database/migrations/005_duel_live_settings.sql)');
  }
  const d = s.duel;
  const ms: DuelTiming = {
    pickMs: d.pick_seconds * 1000,
    revealMs: live.reveal_seconds * 1000,
    resultMs: live.result_seconds * 1000,
    graceMs: d.disconnect_turn_seconds * 1000,
    queueWaitMs: live.queue_wait_seconds * 1000,
    roomTtlMs: live.room_ttl_minutes * 60_000,
    botThinkMs: [live.bot_think_seconds[0] * 1000, live.bot_think_seconds[1] * 1000],
    stickerCooldownMs: live.sticker_cooldown_ms,
  };
  return { duel: d, live, gp: s.gp_sources, ms: { ...ms, ...(testTiming ?? {}) } };
}

export function rulesView(c: DuelConfig): DuelRulesView {
  return {
    turns: c.duel.turns,
    wins_needed: c.duel.wins_needed,
    pick_seconds: c.ms.pickMs / 1000,
    reveal_seconds: c.ms.revealMs / 1000,
    result_seconds: c.ms.resultMs / 1000,
    habitat_bonus: c.duel.habitat_bonus,
    bonus_pct: c.duel.bonus_pct,
    beats: Object.fromEntries(ELEMENTS.map((e) => [e, ELEMENTS.find((o) => hasHabitatAdvantage(e, o))!])) as Record<Element, Element>,
    match_atk_band_pct: c.duel.match_atk_band_pct,
    borrowed_atk: c.duel.borrowed_atk,
    queue_wait_seconds: c.ms.queueWaitMs / 1000,
    room_ttl_minutes: c.ms.roomTtlMs / 60_000,
    disconnect_turn_seconds: c.ms.graceMs / 1000,
    missed_turns_to_lose: c.live.missed_turns_to_lose,
    max_sudden_death_turns: c.live.max_sudden_death_turns,
    stickers: c.live.stickers,
    sticker_cooldown_ms: c.ms.stickerCooldownMs,
    duel_win_gp: c.gp.duel_win,
    duel_daily_cap: c.gp.duel_daily_cap,
  };
}
