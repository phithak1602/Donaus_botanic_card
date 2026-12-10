// In-memory stand-in for the /duel Socket.IO namespace (?fixture=design / ?visual=1 in lab builds only, see
// duelSocket.ts). It answers every client → server event of shared/src/api-duel.ts with the design's sample data
// and plays a scripted match with the shared rules (turnOutcome / afterTurn), so the pages can be clicked through
// without the API. With ?visual=1 nothing moves on its own (no timers): the page stays in the requested state.
//
// ?state= (read only here, i.e. only in fixture / visual mode):
//   /duel/play/<any>?state=pick|reveal|arena|sudden   turn 4 pick · its 3-2-1 · its result · the tiebreak intro
//   /duel/play/<any>/result?state=win|lose|draw        fakeDuelDetail() (DuelOutcome without navigation state)
//   /duel/match?state=timeout                          the queue gives up at once (bot suggestion)
import {
  DUEL_BOTS,
  DUEL_C2S,
  DUEL_S2C,
  afterTurn,
  autoPickSlot,
  pickableSlots,
  turnOutcome,
  type BotLevel,
  type DuelHandCard,
  type DuelMatchDetail,
  type DuelMode,
  type DuelOutcome,
  type DuelRulesView,
  type DuelSlotCard,
  type DuelTurnView,
  type MatchEndEvent,
  type MatchStartEvent,
  type MatchStateSnapshot,
} from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { VISUAL_MODE } from '@/app/env';
import type { DuelTransport } from './duelSocket';

export const FAKE_MATCH_ID = 7;
export const FAKE_ROOM_CODE = '7249';

export const FAKE_RULES: DuelRulesView = {
  turns: 5,
  wins_needed: 3,
  pick_seconds: 10,
  reveal_seconds: 3,
  result_seconds: 4,
  habitat_bonus: true,
  bonus_pct: 20,
  beats: { forest: 'water', water: 'dry', dry: 'forest' },
  match_atk_band_pct: 15,
  borrowed_atk: 300,
  queue_wait_seconds: 30,
  room_ttl_minutes: 10,
  disconnect_turn_seconds: 30,
  missed_turns_to_lose: 2,
  max_sudden_death_turns: 3,
  stickers: [1, 2, 3, 4, 5, 6],
  sticker_cooldown_ms: 1500,
  duel_win_gp: 10,
  duel_daily_cap: 30,
};

type CardSpec = [th: string, en: string, zh: string, sci: string, no: string, art: string | null, tier: DuelSlotCard['tier'], atk: number, element: DuelSlotCard['element']];

const card = (slot: number, s: CardSpec | null, own: boolean): DuelSlotCard =>
  s
    ? {
        slot,
        card_id: own ? 100 + slot : null,
        seedling: false,
        template_id: 10 + slot,
        kind: 'hero',
        name: { th: s[0], en: s[1], zh: s[2] },
        sci: s[3],
        no: s[4],
        art: s[5],
        tier: s[6],
        atk: s[7],
        element: s[8],
      }
    : { slot, card_id: null, seedling: true, template_id: null, kind: null, name: null, sci: null, no: null, art: null, tier: null, atk: 300, element: null };

/** the design's hand (DuelPick.dc.html): turn i plays slot i */
const MINE: (CardSpec | null)[] = [
  ['พลูช้าง', 'Siamese vanilla', '暹罗香荚兰', 'Vanilla siamensis', 'No.09/10', IMG.card_vanilla_siamensis, 'rare', 1500, 'forest'],
  null,
  ['หญ้าต้น', 'Grass tree', '黄脂木', 'Xanthorrhoea sp.', 'No.07/10', IMG.grasstree, 'common', 1000, 'dry'],
  ['ปาล์มเจ้าเมืองถลาง', 'Kerriodoxa palm', '白象棕', 'Kerriodoxa elegans', 'No.08/10', IMG.card_kerriodoxa_palm, 'legend', 2000, 'forest'],
  ['ถังทอง', 'Golden barrel cactus', '金琥', 'Echinocactus grusonii', 'No.07/10', IMG.card_golden_barrel, 'epic', 1750, 'dry'],
];
const THEIRS: CardSpec[] = [
  ['ชงโคใบสีทอง', 'Golden-leaf bauhinia', '金叶羊蹄甲', 'Phanera aureifolia', 'No.09/10', IMG.card_phanera_golden_leaf, 'epic', 1750, 'forest'],
  ['สับปะรดสี', 'Bromeliad', '凤梨', 'Bromeliaceae', 'No.05/10', IMG.bromeliad, 'epic', 2200, 'forest'],
  ['เฟิน', 'Fern', '蕨', 'Polypodiopsida', 'E1/03', IMG.fern, 'common', 700, 'forest'],
  ['บัวกระด้ง', 'Giant water lily', '亚马逊王莲', 'Victoria amazonica', 'No.10/10', IMG.card_victoria_lily, 'rare', 1900, 'water'],
  ['กระบองเพชร', 'Cactus', '仙人掌', 'Cactaceae', 'No.07/10', IMG.cactus, 'rare', 1750, 'dry'],
];

const iso = (ms: number) => new Date(ms).toISOString();
const sleepMs = (a: number, b: number) => a + Math.random() * (b - a);

interface Cur {
  no: number;
  sudden: boolean;
  deadline: number;
  revealAt: number | null;
  you: { slot: number; random: boolean } | null;
  opp: { slot: number; random: boolean } | null;
}

class FakeMatch {
  readonly id = FAKE_MATCH_ID;
  readonly mine = MINE.map((s, i) => card(i, s, true));
  readonly theirs = THEIRS.map((s, i) => card(i, s, false));
  usedMe = [false, false, false, false, false];
  usedOpp = [false, false, false, false, false];
  turns: DuelTurnView[] = [];
  score = { you: 0, opponent: 0 };
  phase: MatchStateSnapshot['phase'] = 'result';
  cur: Cur | null = null;
  regular = 0;
  sudden = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(
    readonly mode: DuelMode,
    readonly botLevel: BotLevel | null,
    private readonly push: (event: string, payload: unknown) => void,
    private readonly frozen: boolean,
  ) {}

  private later(ms: number, fn: () => void) {
    if (this.frozen) return;
    this.timers.push(setTimeout(fn, ms));
  }

  stop() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  hand(): DuelHandCard[] {
    return this.mine.map((c, i) => ({ ...c, used: this.usedMe[i] }));
  }

  startEvent(): MatchStartEvent {
    const bot = this.botLevel ? DUEL_BOTS[this.botLevel] : null;
    return {
      match_id: this.id,
      mode: this.mode,
      bot_level: this.botLevel,
      gp_eligible: this.mode !== 'bot',
      opponent: {
        nickname: bot ? bot.nickname_th : 'ซ่า',
        is_bot: !!bot,
        bot_level: this.botLevel,
        mascot: bot ? bot.mascot : null,
        deck_atk: this.theirs.reduce((n, c) => n + c.atk, 0),
      },
      hand: this.hand(),
      deck_atk: this.mine.reduce((n, c) => n + c.atk, 0),
      rules: FAKE_RULES,
    };
  }

  snapshot(): MatchStateSnapshot {
    const c = this.cur;
    return {
      ...this.startEvent(),
      phase: this.phase,
      turn: c
        ? {
            no: c.no,
            sudden_death: c.sudden,
            deadline: this.phase === 'pick' ? iso(c.deadline) : null,
            reveal_at: c.revealAt != null ? iso(c.revealAt) : null,
            you_picked: c.you?.slot ?? null,
            opponent_picked: !!c.opp,
            pickable: pickableSlots(this.usedMe, c.sudden),
          }
        : null,
      score: { ...this.score },
      turns: this.turns.slice(),
      opponent_connected: true,
      server_now: iso(Date.now()),
    };
  }

  /** play turns 1…n with slot i vs slot i (the design's story: lose, lose, win, win, draw) */
  preset(n: number) {
    for (let i = 0; i < n; i++) {
      this.cur = { no: i + 1, sudden: false, deadline: Date.now(), revealAt: Date.now(), you: { slot: i, random: false }, opp: { slot: i, random: false } };
      this.resolve(false);
    }
  }

  start() {
    this.push(DUEL_S2C.start, this.startEvent());
    this.startTurn(false);
  }

  startTurn(sudden: boolean, msLeft = FAKE_RULES.pick_seconds * 1000, announce = true) {
    const no = this.turns.length + 1;
    this.cur = { no, sudden, deadline: Date.now() + msLeft, revealAt: null, you: null, opp: null };
    this.phase = 'pick';
    if (announce)
      this.push(DUEL_S2C.turnStart, {
      match_id: this.id,
      no,
      sudden_death: sudden,
      deadline: iso(this.cur.deadline),
      server_now: iso(Date.now()),
      pickable: pickableSlots(this.usedMe, sudden),
      score: { ...this.score },
    });
    this.later(sleepMs(1500, 4500), () => this.oppPick());
    this.later(msLeft, () => this.onDeadline());
  }

  private oppPick() {
    const c = this.cur;
    if (this.phase !== 'pick' || !c || c.opp) return;
    c.opp = { slot: autoPickSlot(this.usedOpp, c.sudden, Math.random), random: false };
    this.push(DUEL_S2C.opponentPicked, { match_id: this.id, no: c.no });
    if (c.you) this.lock();
  }

  pick(slot: number) {
    const c = this.cur;
    if (this.phase !== 'pick' || !c) return { ok: false as const, error: 'NOT_PICK_PHASE' as const };
    if (c.you) return { ok: false as const, error: 'ALREADY_PICKED' as const };
    if (!pickableSlots(this.usedMe, c.sudden).includes(slot)) return { ok: false as const, error: 'CARD_USED' as const };
    c.you = { slot, random: false };
    this.push(DUEL_S2C.picked, { match_id: this.id, no: c.no, slot });
    if (c.opp) this.later(300, () => this.lock());
    return { ok: true as const, no: c.no, slot };
  }

  private onDeadline() {
    const c = this.cur;
    if (this.phase !== 'pick' || !c) return;
    c.you ??= { slot: autoPickSlot(this.usedMe, c.sudden, Math.random), random: true };
    c.opp ??= { slot: autoPickSlot(this.usedOpp, c.sudden, Math.random), random: true };
    this.lock();
  }

  private lock() {
    const c = this.cur!;
    if (this.phase !== 'pick') return;
    this.phase = 'locked';
    c.revealAt = Date.now() + FAKE_RULES.reveal_seconds * 1000;
    this.push(DUEL_S2C.locked, {
      match_id: this.id,
      no: c.no,
      reveal_at: iso(c.revealAt),
      server_now: iso(Date.now()),
      you_random: !!c.you?.random,
      opponent_random: !!c.opp?.random,
    });
    this.later(FAKE_RULES.reveal_seconds * 1000, () => this.resolve(true));
  }

  /** reveal the current turn; announce = send the events (false while building a preset) */
  private resolve(announce: boolean) {
    const c = this.cur!;
    const me = this.mine[c.you!.slot];
    const op = this.theirs[c.opp!.slot];
    const o = turnOutcome({ id: me.card_id, atk: me.atk, element: me.element }, { id: op.card_id, atk: op.atk, element: op.element }, FAKE_RULES);
    this.usedMe[c.you!.slot] = true;
    this.usedOpp[c.opp!.slot] = true;
    const result: DuelOutcome = o.result === 'p1' ? 'win' : o.result === 'p2' ? 'lose' : 'draw';
    if (result === 'win') this.score.you += 1;
    if (result === 'lose') this.score.opponent += 1;
    if (c.sudden) this.sudden += 1;
    else this.regular += 1;
    const view: DuelTurnView = {
      no: c.no,
      sudden_death: c.sudden,
      you: { card: me, atk_final: o.p1Atk, bonus: o.p1Bonus, random: c.you!.random, forfeit: false },
      opponent: { card: op, atk_final: o.p2Atk, bonus: o.p2Bonus, random: c.opp!.random, forfeit: false },
      result,
    };
    this.turns.push(view);
    this.phase = 'result';
    const next = afterTurn(
      { score: { p1: this.score.you, p2: this.score.opponent }, regularTurnsPlayed: this.regular, suddenTurnsPlayed: this.sudden, lastResult: o.result, missed: { p1: 0, p2: 0 } },
      FAKE_RULES,
      FAKE_RULES,
    );
    if (!announce) return;
    const over = next.next === 'finished';
    const resultMs = FAKE_RULES.result_seconds * 1000;
    this.push(DUEL_S2C.reveal, {
      ...view,
      match_id: this.id,
      score: { ...this.score },
      history: this.turns.map((t) => ({ no: t.no, result: t.result })),
      hand: this.hand(),
      match_over: over,
      next_at: over ? null : iso(Date.now() + resultMs),
    });
    if (next.next === 'finished') this.finish(next.winner === 'p1' ? 'win' : next.winner === 'p2' ? 'lose' : 'draw', next.reason);
    else if (next.next === 'sudden_death') this.later(resultMs, () => this.announceSudden());
    else this.later(resultMs, () => this.startTurn(false));
  }

  announceSudden() {
    const startsAt = Date.now() + FAKE_RULES.reveal_seconds * 1000;
    this.push(DUEL_S2C.suddenDeath, { match_id: this.id, score: { ...this.score }, round: this.sudden + 1, starts_at: iso(startsAt) });
    this.later(FAKE_RULES.reveal_seconds * 1000, () => this.startTurn(true));
  }

  finish(result: DuelOutcome, reason: MatchEndEvent['reason']) {
    this.stop();
    this.phase = 'finished';
    const gp = result === 'win' && this.mode !== 'bot' ? FAKE_RULES.duel_win_gp : 0;
    const ev: MatchEndEvent = {
      match_id: this.id,
      result,
      reason,
      score: { ...this.score },
      sudden_death: this.sudden > 0,
      is_bot: this.mode === 'bot',
      gp_awarded: gp,
      gp_balance: 1940 + gp,
      gp_today: { earned: gp, cap: FAKE_RULES.duel_daily_cap, left: FAKE_RULES.duel_daily_cap - gp },
      daily_cap_left: FAKE_RULES.duel_daily_cap - gp,
      server_now: iso(Date.now()),
    };
    this.push(DUEL_S2C.end, ev);
  }
}

const stateParam = () => new URLSearchParams(location.search).get('state');

export class FakeDuelServer implements DuelTransport {
  private match: FakeMatch | null = null;
  private readonly frozen = VISUAL_MODE;
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(private readonly dispatch: (event: string, payload?: unknown) => void) {}

  private push = (event: string, payload: unknown) => setTimeout(() => this.dispatch(event, payload), 0);

  private later(ms: number, fn: () => void) {
    if (this.frozen) return;
    this.timers.push(setTimeout(fn, ms));
  }

  close() {
    this.timers.forEach(clearTimeout);
    this.match?.stop();
  }

  private startMatch(mode: DuelMode, bot: BotLevel | null) {
    this.match?.stop();
    this.match = new FakeMatch(mode, bot, this.push, this.frozen);
    // the real server sends match:start before the ack of match:bot / room:join arrives
    this.match.start();
    return this.match.id;
  }

  /** a match in the state the page asks for with ?state= */
  private presetMatch(): FakeMatch {
    const m = new FakeMatch('friend', null, this.push, this.frozen);
    const st = stateParam();
    if (st === 'pick' || st === 'reveal') {
      m.preset(3);
      m.startTurn(false, 7000, false);
      if (st === 'pick') {
        m.cur!.opp = { slot: 3, random: false };
      } else {
        m.cur!.you = { slot: 3, random: false };
        m.cur!.opp = { slot: 3, random: false };
        m.phase = 'locked';
        m.cur!.revealAt = Date.now() + 2000;
      }
    } else if (st === 'arena') {
      m.preset(4);
    } else if (st === 'sudden') {
      m.preset(5);
      m.announceSudden();
    } else {
      m.startTurn(false, undefined, false);
    }
    return m;
  }

  async emit(event: string, payload: any): Promise<unknown> {
    const now = Date.now();
    switch (event) {
      case DUEL_C2S.status:
        return { ok: true, active: this.match && this.match.phase !== 'finished' ? { kind: 'match', match_id: this.match.id } : null, server_now: iso(now) };
      case DUEL_C2S.roomCreate:
        this.later(9000, () => this.startMatch('friend', null));
        return { ok: true, room_code: FAKE_ROOM_CODE, qr_text: `${location.origin}/duel/room?code=${FAKE_ROOM_CODE}`, expires_at: iso(now + FAKE_RULES.room_ttl_minutes * 60_000), server_now: iso(now) };
      case DUEL_C2S.roomJoin:
        if (payload?.room_code === '0000') return { ok: false, error: 'ROOM_NOT_FOUND' };
        return { ok: true, match_id: this.startMatch('friend', null) };
      case DUEL_C2S.roomLeave:
      case DUEL_C2S.cancel:
        this.timers.forEach(clearTimeout);
        this.timers = [];
        return { ok: true };
      case DUEL_C2S.queue:
        if (stateParam() === 'timeout') this.push(DUEL_S2C.queueTimeout, { waited_seconds: FAKE_RULES.queue_wait_seconds, suggest_bot: 'medium' });
        else this.later(5000, () => this.startMatch('random', null));
        // the design screenshot: 8 s in the queue
        return { ok: true, since: iso(now - 8000), until: iso(now + 22_000), queued_at: iso(now - 8000), deck_atk: 6550, server_now: iso(now) };
      case DUEL_C2S.bot:
        return { ok: true, match_id: this.startMatch('bot', (payload?.level as BotLevel) ?? 'medium') };
      case DUEL_C2S.state:
        if (!this.match || this.match.phase === 'finished') this.match = this.presetMatch();
        return { ok: true, ...this.match.snapshot() };
      case DUEL_C2S.pick: {
        if (!this.match) return { ok: false, error: 'NOT_IN_MATCH' };
        return this.match.pick(Number(payload?.slot));
      }
      case DUEL_C2S.sticker: {
        const id = Number(payload?.sticker_id);
        if (!FAKE_RULES.stickers.includes(id)) return { ok: false, error: 'BAD_STICKER' };
        this.push(DUEL_S2C.sticker, { match_id: FAKE_MATCH_ID, sticker_id: id, from: 'you' });
        this.later(1400, () => this.push(DUEL_S2C.sticker, { match_id: FAKE_MATCH_ID, sticker_id: 1 + Math.floor(Math.random() * 6), from: 'opponent' }));
        return { ok: true };
      }
      case DUEL_C2S.leave:
        if (!this.match) return { ok: false, error: 'NOT_IN_MATCH' };
        this.match.finish('lose', 'forfeit');
        return { ok: true, match_id: FAKE_MATCH_ID };
      default:
        return { ok: false, error: 'VALIDATION' };
    }
  }
}

// ── DuelOutcome without navigation state (reload / ?state=win|lose|draw) ───────────────────

/** the design's DuelResult rows: L L W W W, 3–2 */
const RESULT_TURNS: [mine: number, myAtk: number, oppAtk: number, bonus: boolean][] = [
  [0, 1500, 1750, false],
  [1, 300, 2200, false],
  [2, 1200, 700, true],
  [3, 2400, 1900, true],
  [4, 1750, 1560, false],
];

export function fakeDuelDetail(matchId: number): DuelMatchDetail {
  const st = stateParam() ?? 'win';
  const result: DuelOutcome = st === 'lose' ? 'lose' : st === 'draw' ? 'draw' : 'win';
  const mine = MINE.map((s, i) => card(i, s, true));
  const theirs = THEIRS.map((s, i) => card(i, s, false));
  const turns: DuelTurnView[] = RESULT_TURNS.map(([slot, a, b, bonus], i) => {
    const r: DuelOutcome = a > b ? 'win' : a < b ? 'lose' : 'draw';
    const flip = result === 'lose' && i === 4;
    return {
      no: i + 1,
      sudden_death: false,
      you: { card: mine[slot], atk_final: flip ? 1500 : a, bonus, random: false, forfeit: false },
      opponent: { card: theirs[i], atk_final: b, bonus: false, random: false, forfeit: false },
      result: flip ? 'lose' : r,
    };
  });
  const gp = result === 'win' ? FAKE_RULES.duel_win_gp : 0;
  return {
    match_id: matchId,
    mode: 'friend',
    bot_level: null,
    opponent: { nickname: 'ซ่า', is_bot: false, bot_level: null },
    result,
    score: result === 'win' ? '3-2' : result === 'lose' ? '2-3' : '2-2',
    sudden_death: result === 'draw',
    end_reason: result === 'draw' ? 'sudden_death_limit' : 'score',
    gp_awarded: gp,
    ended_at: new Date().toISOString(),
    status: 'finished',
    turns,
    gp_today: { earned: gp, cap: FAKE_RULES.duel_daily_cap, left: FAKE_RULES.duel_daily_cap - gp },
  };
}
