// Fixture: public settings = the seed values (same numbers the design shows).
import { DEFAULT_SETTINGS, maxAtkByMode, validPlayZone } from '@bcq/shared';
import type { FixtureRoute } from './index';

const s = DEFAULT_SETTINGS;
export const routes: FixtureRoute[] = [
  [
    'GET',
    '/settings/public',
    () => ({
      prices: s.prices,
      group_sizes: s.group_sizes,
      atk_table: s.atk_table,
      gp_rate: s.gp_rate,
      redeem: s.redeem,
      languages: s.languages,
      park_hours: s.park_hours,
      replays_per_day: s.replays_per_day,
      duel: s.duel,
      checkin_token_minutes: s.checkin_token_minutes,
      max_atk: maxAtkByMode(s.atk_table),
      free_play: false,
      play_zone: validPlayZone(s.play_zone),
      gp_sources: { quiz: s.gp_sources.quiz, checkin: s.gp_sources.checkin, scan: s.gp_sources.scan, duel_win: s.gp_sources.duel_win, duel_daily_cap: s.gp_sources.duel_daily_cap },
    }),
  ],
];
