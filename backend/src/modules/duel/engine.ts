// One live match, owned by the server (03 §6): pick timer → auto-pick on timeout → lock both → 3-2-1 → reveal →
// result → next turn / sudden death / end. Turn maths come from @bcq/shared (resolveTurn via turnOutcome,
// afterTurn, autoPickSlot, botPick). The match never touches sockets or the DB itself: it talks through hooks.
import type {
  AfterTurn,
  BotLevel,
  DuelCard,
  DuelEndReason,
  DuelHandCard,
  DuelMode,
  DuelOutcome,
  DuelOpponentView,
  DuelSide,
  DuelSlotCard,
  DuelTurnSide,
  DuelTurnView,
  MatchStartEvent,
  MatchStateSnapshot,
  TurnOutcome,
  TurnResult,
} from '@bcq/shared';
import { DUEL_BOTS, DUEL_S2C, afterTurn, autoPickSlot, botPick, pickableSlots, seededRandom, turnOutcome } from '@bcq/shared';
import { rulesView, type DuelConfig } from './config';

export interface SidePlayer {
  side: DuelSide;
  /** null = bot */
  userId: number | null;
  nickname: string | null;
  botLevel: BotLevel | null;
  hand: DuelSlotCard[];
  used: boolean[];
  connected: boolean;
  disconnectedAt: number | null;
  missed: number;
  lastStickerAt: number;
}

export interface PickRec {
  slot: number | null;
  random: boolean;
  forfeit: boolean;
}

export interface TurnRec {
  no: number;
  sudden: boolean;
  p1: PickRec;
  p2: PickRec;
  outcome: TurnOutcome;
  at: Date;
}

export interface EndInfo {
  winner: DuelSide | null;
  reason: DuelEndReason;
  status: 'finished' | 'abandoned';
}

export interface MatchHooks {
  emit(userId: number, event: string, payload: unknown): void;
  /** persist the finished match (+ GP) and tell both players; must not throw */
  finish(m: Match, end: EndInfo): Promise<void>;
}

type Phase = 'pick' | 'locked' | 'result' | 'finished';

interface CurrentTurn {
  no: number;
  sudden: boolean;
  startedAt: number;
  deadline: number;
  revealAt: number | null;
  picks: Partial<Record<DuelSide, PickRec>>;
}

const other = (s: DuelSide): DuelSide => (s === 'p1' ? 'p2' : 'p1');
const iso = (ms: number) => new Date(ms).toISOString();

export class Match {
  readonly players: Record<DuelSide, SidePlayer>;
  readonly turns: TurnRec[] = [];
  readonly score = { p1: 0, p2: 0 };
  phase: Phase = 'result';
  cur: CurrentTurn | null = null;
  end: EndInfo | null = null;
  private regular = 0;
  private sudden = 0;
  private timer: NodeJS.Timeout | null = null;
  private botTimer: NodeJS.Timeout | null = null;
  private nextAt: number | null = null;
  private readonly rnd: () => number;

  constructor(
    readonly id: number,
    readonly mode: DuelMode,
    readonly botLevel: BotLevel | null,
    p1: Omit<SidePlayer, 'side' | 'used' | 'connected' | 'disconnectedAt' | 'missed' | 'lastStickerAt'>,
    p2: Omit<SidePlayer, 'side' | 'used' | 'connected' | 'disconnectedAt' | 'missed' | 'lastStickerAt'>,
    readonly cfg: DuelConfig,
    private readonly hooks: MatchHooks,
    seed: number,
    connected: (userId: number) => boolean,
  ) {
    const mk = (side: DuelSide, p: typeof p1): SidePlayer => ({
      ...p,
      side,
      used: p.hand.map(() => false),
      connected: p.userId == null ? true : connected(p.userId),
      disconnectedAt: p.userId == null || connected(p.userId) ? null : Date.now(),
      missed: 0,
      lastStickerAt: 0,
    });
    this.players = { p1: mk('p1', p1), p2: mk('p2', p2) };
    this.rnd = seededRandom(seed);
  }

  get isBot() {
    return this.mode === 'bot';
  }

  userIds(): number[] {
    return [this.players.p1.userId, this.players.p2.userId].filter((x): x is number => x != null);
  }

  sideOf(userId: number): DuelSide | null {
    if (this.players.p1.userId === userId) return 'p1';
    if (this.players.p2.userId === userId) return 'p2';
    return null;
  }

  private send(side: DuelSide, event: string, payload: unknown) {
    const u = this.players[side].userId;
    if (u != null) this.hooks.emit(u, event, payload);
  }

  private clearTimers() {
    if (this.timer) clearTimeout(this.timer);
    if (this.botTimer) clearTimeout(this.botTimer);
    this.timer = null;
    this.botTimer = null;
  }

  private later(ms: number, fn: () => void) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      try {
        fn();
      } catch {
        // a broken step must not kill the process; the match ends as abandoned
        void this.finish(null, 'abandoned');
      }
    }, Math.max(0, ms));
  }

  // ── views ────────────────────────────────────────────────────────────────────────────────

  deckAtk(side: DuelSide) {
    return this.players[side].hand.reduce((n, c) => n + c.atk, 0);
  }

  hand(side: DuelSide): DuelHandCard[] {
    const p = this.players[side];
    return p.hand.map((c, i) => ({ ...c, used: p.used[i] }));
  }

  private opponentView(side: DuelSide): DuelOpponentView {
    const o = this.players[other(side)];
    return {
      nickname: o.botLevel ? DUEL_BOTS[o.botLevel].nickname_th : o.nickname,
      is_bot: o.userId == null,
      bot_level: o.botLevel,
      mascot: o.botLevel ? DUEL_BOTS[o.botLevel].mascot : null,
      deck_atk: this.deckAtk(other(side)),
    };
  }

  private scoreFor(side: DuelSide) {
    return { you: this.score[side], opponent: this.score[other(side)] };
  }

  private outcomeFor(side: DuelSide, r: TurnResult | DuelSide | null): DuelOutcome {
    if (r == null || r === 'draw') return 'draw';
    return r === side ? 'win' : 'lose';
  }

  private turnSide(t: TurnRec, side: DuelSide): DuelTurnSide {
    const pick = t[side];
    const card = pick.slot != null ? this.players[side].hand[pick.slot] : null;
    return {
      card,
      atk_final: side === 'p1' ? t.outcome.p1Atk : t.outcome.p2Atk,
      bonus: side === 'p1' ? t.outcome.p1Bonus : t.outcome.p2Bonus,
      random: pick.random,
      forfeit: pick.forfeit,
    };
  }

  turnView(t: TurnRec, side: DuelSide): DuelTurnView {
    return {
      no: t.no,
      sudden_death: t.sudden,
      you: this.turnSide(t, side),
      opponent: this.turnSide(t, other(side)),
      result: this.outcomeFor(side, t.outcome.result),
    };
  }

  startEvent(side: DuelSide): MatchStartEvent {
    return {
      match_id: this.id,
      mode: this.mode,
      bot_level: this.botLevel,
      gp_eligible: !this.isBot,
      opponent: this.opponentView(side),
      hand: this.hand(side),
      deck_atk: this.deckAtk(side),
      rules: rulesView(this.cfg),
    };
  }

  snapshot(userId: number): MatchStateSnapshot | null {
    const side = this.sideOf(userId);
    if (!side) return null;
    const c = this.cur;
    const used = this.players[side].used;
    return {
      ...this.startEvent(side),
      phase: this.phase,
      turn: c
        ? {
            no: c.no,
            sudden_death: c.sudden,
            deadline: this.phase === 'pick' ? iso(c.deadline) : null,
            reveal_at: c.revealAt != null ? iso(c.revealAt) : null,
            you_picked: c.picks[side]?.slot ?? null,
            opponent_picked: !!c.picks[other(side)],
            pickable: pickableSlots(used, c.sudden),
          }
        : null,
      score: this.scoreFor(side),
      turns: this.turns.map((t) => this.turnView(t, side)),
      opponent_connected: this.players[other(side)].connected,
      server_now: iso(Date.now()),
    };
  }

  // ── flow ─────────────────────────────────────────────────────────────────────────────────

  start() {
    for (const side of ['p1', 'p2'] as const) this.send(side, DUEL_S2C.start, this.startEvent(side));
    this.startTurn(false);
  }

  private startTurn(sudden: boolean) {
    if (this.phase === 'finished') return;
    const no = this.turns.length + 1;
    const startedAt = Date.now();
    this.cur = { no, sudden, startedAt, deadline: startedAt + this.cfg.ms.pickMs, revealAt: null, picks: {} };
    this.phase = 'pick';
    this.nextAt = null;
    this.announceTurn();
    this.later(this.cfg.ms.pickMs, () => this.onDeadline());
    for (const side of ['p1', 'p2'] as const) {
      const p = this.players[side];
      if (p.userId == null) this.scheduleBot(side);
    }
  }

  private announceTurn(only?: DuelSide) {
    const c = this.cur!;
    for (const side of ['p1', 'p2'] as const) {
      if (only && side !== only) continue;
      this.send(side, DUEL_S2C.turnStart, {
        match_id: this.id,
        no: c.no,
        sudden_death: c.sudden,
        deadline: iso(c.deadline),
        server_now: iso(Date.now()),
        pickable: pickableSlots(this.players[side].used, c.sudden),
        score: this.scoreFor(side),
      });
    }
  }

  private scheduleBot(side: DuelSide) {
    const [lo, hi] = this.cfg.ms.botThinkMs;
    const wait = Math.min(lo + this.rnd() * (hi - lo), Math.max(0, this.cfg.ms.pickMs - 100));
    if (this.botTimer) clearTimeout(this.botTimer);
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      if (this.phase !== 'pick' || this.cur?.picks[side]) return;
      this.record(side, { slot: this.botSlot(side), random: false, forfeit: false });
    }, wait);
  }

  private botSlot(side: DuelSide): number {
    const me = this.players[side];
    const opp = this.players[other(side)];
    const sudden = this.cur!.sudden;
    const used = sudden ? me.used.map(() => false) : me.used;
    const asRule = (c: DuelSlotCard): DuelCard => ({ id: c.card_id, atk: c.atk, element: c.element });
    const oppLeft = opp.hand.filter((_, i) => sudden || !opp.used[i]).map(asRule);
    const i = botPick(me.botLevel ?? 'easy', me.hand.map(asRule), used, oppLeft, this.cfg.duel, this.rnd);
    return i >= 0 ? i : autoPickSlot(me.used, true, this.rnd);
  }

  /** A player's pick. Returns an error code or the slot taken. */
  pick(userId: number, req: { slot?: number; card_id?: number }): { error: string } | { no: number; slot: number } {
    const side = this.sideOf(userId);
    if (!side) return { error: 'NOT_IN_MATCH' };
    if (this.phase !== 'pick' || !this.cur) return { error: 'NOT_PICK_PHASE' };
    if (this.cur.picks[side]) return { error: 'ALREADY_PICKED' };
    const p = this.players[side];
    const ok = pickableSlots(p.used, this.cur.sudden);
    let slot = req.slot;
    if (slot == null && req.card_id != null) {
      slot = p.hand.findIndex((c, i) => c.card_id === req.card_id && ok.includes(i));
      if (slot < 0) slot = p.hand.findIndex((c) => c.card_id === req.card_id);
    }
    if (slot == null || !Number.isInteger(slot) || slot < 0 || slot >= p.hand.length) return { error: 'BAD_CARD' };
    if (!ok.includes(slot)) return { error: 'CARD_USED' };
    const no = this.cur.no;
    this.record(side, { slot, random: false, forfeit: false });
    return { no, slot };
  }

  private record(side: DuelSide, pick: PickRec) {
    const c = this.cur!;
    c.picks[side] = pick;
    if (pick.slot != null && !pick.random) {
      this.send(side, DUEL_S2C.picked, { match_id: this.id, no: c.no, slot: pick.slot });
    }
    this.send(other(side), DUEL_S2C.opponentPicked, { match_id: this.id, no: c.no });
    if (c.picks.p1 && c.picks.p2) this.lock();
  }

  /** Pick deadline (or a disconnected player's grace end). */
  private onDeadline() {
    if (this.phase !== 'pick' || !this.cur) return;
    const c = this.cur;
    const t = Date.now();
    let waitUntil = 0;
    const pending: DuelSide[] = [];
    for (const side of ['p1', 'p2'] as const) {
      if (c.picks[side]) continue;
      const p = this.players[side];
      if (p.userId == null) {
        c.picks[side] = { slot: this.botSlot(side), random: false, forfeit: false };
      } else if (p.connected) {
        c.picks[side] = { slot: autoPickSlot(p.used, c.sudden, this.rnd), random: true, forfeit: false };
      } else {
        const due = Math.max(p.disconnectedAt ?? t, c.startedAt) + this.cfg.ms.graceMs;
        if (t >= due) pending.push(side);
        else waitUntil = Math.max(waitUntil, due);
      }
    }
    if (waitUntil) {
      // someone is away but still inside the grace time: wait for them (03 §6)
      this.later(waitUntil - t, () => this.onDeadline());
      return;
    }
    if (pending.length === 2) {
      void this.finish(null, 'abandoned');
      return;
    }
    for (const side of pending) c.picks[side] = { slot: null, random: false, forfeit: true };
    if (c.picks.p1 && c.picks.p2) this.lock();
  }

  private lock() {
    const c = this.cur!;
    if (this.phase !== 'pick') return;
    this.clearTimers();
    this.phase = 'locked';
    c.revealAt = Date.now() + this.cfg.ms.revealMs;
    for (const side of ['p1', 'p2'] as const) {
      this.send(side, DUEL_S2C.locked, {
        match_id: this.id,
        no: c.no,
        reveal_at: iso(c.revealAt),
        server_now: iso(Date.now()),
        you_random: !!c.picks[side]?.random,
        opponent_random: !!c.picks[other(side)]?.random,
      });
    }
    this.later(this.cfg.ms.revealMs, () => this.reveal());
  }

  private reveal() {
    if (this.phase !== 'locked' || !this.cur) return;
    const c = this.cur;
    const p1Pick = c.picks.p1!;
    const p2Pick = c.picks.p2!;
    const ruleCard = (side: DuelSide, pick: PickRec): DuelCard | null => {
      if (pick.slot == null) return null;
      const h = this.players[side].hand[pick.slot];
      return { id: h.card_id, atk: h.atk, element: h.element };
    };
    const outcome = turnOutcome(ruleCard('p1', p1Pick), ruleCard('p2', p2Pick), this.cfg.duel);
    for (const [side, pick] of [['p1', p1Pick], ['p2', p2Pick]] as const) {
      if (pick.slot != null) this.players[side].used[pick.slot] = true;
      if (pick.forfeit) this.players[side].missed += 1;
    }
    if (outcome.result === 'p1') this.score.p1 += 1;
    if (outcome.result === 'p2') this.score.p2 += 1;
    if (c.sudden) this.sudden += 1;
    else this.regular += 1;
    const rec: TurnRec = { no: c.no, sudden: c.sudden, p1: p1Pick, p2: p2Pick, outcome, at: new Date() };
    this.turns.push(rec);
    const next: AfterTurn = afterTurn(
      {
        score: this.score,
        regularTurnsPlayed: this.regular,
        suddenTurnsPlayed: this.sudden,
        lastResult: outcome.result,
        missed: { p1: this.players.p1.missed, p2: this.players.p2.missed },
      },
      this.cfg.duel,
      this.cfg.live,
    );
    const over = next.next === 'finished';
    this.phase = 'result';
    this.nextAt = over ? null : Date.now() + this.cfg.ms.resultMs;
    for (const side of ['p1', 'p2'] as const) {
      this.send(side, DUEL_S2C.reveal, {
        ...this.turnView(rec, side),
        match_id: this.id,
        score: this.scoreFor(side),
        history: this.turns.map((t) => ({ no: t.no, result: this.outcomeFor(side, t.outcome.result) })),
        hand: this.hand(side),
        match_over: over,
        next_at: this.nextAt != null ? iso(this.nextAt) : null,
      });
    }
    if (next.next === 'finished') {
      void this.finish(next.winner, next.winner == null && next.reason === 'disconnect' ? 'abandoned' : next.reason);
    } else if (next.next === 'sudden_death') {
      this.later(this.cfg.ms.resultMs, () => {
        const startsAt = Date.now() + this.cfg.ms.revealMs;
        for (const side of ['p1', 'p2'] as const) {
          this.send(side, DUEL_S2C.suddenDeath, { match_id: this.id, score: this.scoreFor(side), round: this.sudden + 1, starts_at: iso(startsAt) });
        }
        this.later(this.cfg.ms.revealMs, () => this.startTurn(true));
      });
    } else {
      this.later(this.cfg.ms.resultMs, () => this.startTurn(false));
    }
  }

  /** End the match (score, forfeit, disconnect, abandoned). Safe to call twice. */
  async finish(winner: DuelSide | null, reason: DuelEndReason) {
    if (this.phase === 'finished') return;
    this.clearTimers();
    this.phase = 'finished';
    this.nextAt = null;
    this.end = { winner, reason, status: reason === 'abandoned' ? 'abandoned' : 'finished' };
    await this.hooks.finish(this, this.end);
  }

  /** match:leave — the player gives up; the opponent wins now. Practice against a bot is only called off
   *  (owner, 2026-12-08): abandoned, no winner, not in the stats or the history list. */
  leave(userId: number) {
    const side = this.sideOf(userId);
    if (!side || this.phase === 'finished') return false;
    if (this.isBot) void this.finish(null, 'abandoned');
    else void this.finish(other(side), 'forfeit');
    return true;
  }

  setConnected(userId: number, connected: boolean) {
    const side = this.sideOf(userId);
    if (!side || this.phase === 'finished') return;
    const p = this.players[side];
    if (p.connected === connected) return;
    p.connected = connected;
    const t = Date.now();
    if (!connected) {
      p.disconnectedAt = t;
      this.send(other(side), DUEL_S2C.opponentLeft, { match_id: this.id, grace_until: iso(t + this.cfg.ms.graceMs) });
      return;
    }
    p.disconnectedAt = null;
    this.send(other(side), DUEL_S2C.opponentBack, { match_id: this.id, grace_until: null });
    // back while the server was waiting past the pick deadline: give a fresh pick window
    if (this.phase === 'pick' && this.cur && !this.cur.picks[side] && this.cur.deadline <= t + 1000) {
      this.cur.deadline = t + this.cfg.ms.pickMs;
      this.announceTurn(side);
      this.later(this.cfg.ms.pickMs, () => this.onDeadline());
    }
  }

  sticker(userId: number, stickerId: number): string | null {
    const side = this.sideOf(userId);
    if (!side) return 'NOT_IN_MATCH';
    if (this.phase === 'finished') return 'MATCH_NOT_ACTIVE';
    if (!this.cfg.live.stickers.includes(stickerId)) return 'BAD_STICKER';
    const p = this.players[side];
    const t = Date.now();
    if (t - p.lastStickerAt < this.cfg.ms.stickerCooldownMs) return 'STICKER_COOLDOWN';
    p.lastStickerAt = t;
    this.send(other(side), DUEL_S2C.sticker, { match_id: this.id, sticker_id: stickerId, from: 'opponent' });
    this.send(side, DUEL_S2C.sticker, { match_id: this.id, sticker_id: stickerId, from: 'you' });
    return null;
  }

  /** Stop timers without saving (server shutdown / tests). */
  dispose() {
    this.clearTimers();
    this.phase = 'finished';
  }

  outcomeOf(userId: number): DuelOutcome {
    const side = this.sideOf(userId);
    if (!side || !this.end) return 'draw';
    return this.outcomeFor(side, this.end.winner);
  }

  scoreOf(userId: number) {
    const side = this.sideOf(userId) ?? 'p1';
    return this.scoreFor(side);
  }

  get hadSuddenDeath() {
    return this.turns.some((t) => t.sudden);
  }
}
