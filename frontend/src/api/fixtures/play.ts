// Fixture: POST /plays (GamePlay → Result) with the design's sample result (Result.dc.html: step 8 of 10, ATK 1,500,
// +150 GP). The card is the station's card from the brief fixture, upgraded to that step. The same client_play_id
// answers the same result (like the server's idempotency). Error pages can be tried with
// sessionStorage['bcq.fixture.playError'] = CHECKIN_EXPIRED | REPLAY_LIMIT | RUN_EXPIRED | CHECKIN_INVALID.
import { DEFAULT_SETTINGS, tierForStep } from '@bcq/shared';
import type { PlayRequest, PlayResponse, StationBrief } from '@bcq/shared';
import { api, ApiError } from '../client';
import { quizOpenForCard } from './cards';
import type { FixtureRoute } from './index';

const DESIGN = { step: 8, atk: 1500, gp: 150, balance: 1940 + 150 };
const done = new Map<string, PlayResponse>();
let nextId = 101;

async function play(body: PlayRequest): Promise<PlayResponse> {
  const forced = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('bcq.fixture.playError') : null;
  if (forced) throw new ApiError(forced, forced === 'CHECKIN_INVALID' ? 400 : 409);
  if (!body?.checkin_token || !body.client_play_id) throw new ApiError('VALIDATION', 400);
  const prev = done.get(body.client_play_id);
  if (prev) return prev;
  const stationId = Number(/(\d+)$/.exec(body.checkin_token)?.[1] ?? 9);
  const brief = await api.get<StationBrief>(`/stations/${stationId}/brief`);
  const heritage = brief.card.kind === 'heritage';
  const tier = heritage ? 'heritage' : tierForStep(DESIGN.step, DEFAULT_SETTINGS.step_to_tier);
  const atk = heritage ? null : DESIGN.atk;
  const res: PlayResponse = {
    play_id: nextId++,
    station_id: stationId,
    step: DESIGN.step,
    atk,
    tier,
    card: { ...brief.card, tier, atk, step: DESIGN.step },
    upgraded: true,
    previous_step: null,
    gp_awarded: DESIGN.gp,
    gp_balance: DESIGN.balance,
    plays_left: Math.max(0, brief.progress.plays_left - 1),
    run_completed: false,
    bonuses: [],
    quiz_available: quizOpenForCard(stationId),
    flagged: false,
    flag_reason: null,
    run_just_completed: false,
    card_id: stationId,
  };
  done.set(body.client_play_id, res);
  return res;
}

export const routes: FixtureRoute[] = [['POST', '/plays', (_p, body: PlayRequest) => play(body)]];
