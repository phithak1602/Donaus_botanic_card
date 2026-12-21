// DuelOutcome (/duel/play/:matchId/result) — design/screens/DuelResult.dc.html (win) and DuelLose.dc.html (lose;
// draw / called-off matches use the same layout). Data: the match:end event + turns handed over by DuelMatch
// (navigation state); after a reload GET /me/duels/:id redraws the same page. A win against a person pays GP
// (+duel_win_gp up to duel_daily_cap a day, the server decides); bots never pay; a loss never costs a card.
// "ดวลอีก" starts the same kind of match again (same bot level / random queue / friend room).
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { playSound } from '@/games/_shared/sound';
import { useQueryClient } from '@tanstack/react-query';
import type {
  BotLevel,
  DuelEndReason,
  DuelGpToday,
  DuelMatchDetail,
  DuelMode,
  DuelOutcome,
  DuelTurnView,
} from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { P, R } from '@/app/paths';
import { LANG_TAG, currentLang } from '@/i18n';
import { isApiError } from '@/api/client';
import { useDeck, useDuelDetail } from '@/api/duel';
import { DUEL_FAKE } from '@/api/duelSocket';
import { GameImage } from '@/components/GameImage';
import type { DuelOutcomeState } from '../DuelMatch';
import { RankUp } from './RankUp';
import { FROM_MATCH_POLL_MS, outcomeRedirect } from './redirect';
import { FONT, Rays, Shine, cardName, fmt, pageStyle } from '../DuelMatch/ui';
import {
  buttonGreen,
  cream,
  creamA,
  forest,
  forestGroundLitBelow,
  gold,
  goldDeep,
  goldPill,
  goldRim,
  goldRimInner,
  leaf,
  lime,
  listRow,
  mutedOnCream,
  primaryButton,
  purple,
  saleRed,
  secondaryButton,
} from '@/theme/themeA';

interface Model {
  result: DuelOutcome | 'abandoned';
  score: { you: number; opponent: number };
  turns: DuelTurnView[];
  gpAwarded: number;
  gpToday: DuelGpToday | null;
  isBot: boolean;
  mode: DuelMode;
  botLevel: BotLevel | null;
  reason: DuelEndReason | null;
}

function fromState(s: DuelOutcomeState): Model {
  return {
    result: s.end.reason === 'abandoned' ? 'abandoned' : s.end.result,
    score: s.end.score,
    turns: s.turns,
    gpAwarded: s.end.gp_awarded,
    gpToday: s.end.gp_today,
    isBot: s.end.is_bot,
    mode: s.mode,
    botLevel: s.bot_level,
    reason: s.end.reason,
  };
}

function fromDetail(d: DuelMatchDetail): Model {
  const [a, b] = d.score.split('-').map((x) => Number(x) || 0);
  return {
    result: d.result,
    score: { you: a ?? 0, opponent: b ?? 0 },
    turns: d.turns,
    gpAwarded: d.gp_awarded,
    gpToday: d.gp_today,
    isBot: d.opponent.is_bot,
    mode: d.mode,
    botLevel: d.bot_level,
    reason: d.end_reason,
  };
}

const CONFETTI_COLORS = [gold, leaf, purple, lime, cream, goldDeep, saleRed];
const CONFETTI = Array.from({ length: 14 }, (_, i) => ({
  x: (i * 29 + 8) % 384,
  w: 8 + (i % 3) * 3,
  h: 12 + (i % 2) * 6,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  dur: (3 + (i % 4) * 0.6).toFixed(1) + 's',
  delay: ((i * 0.37) % 3).toFixed(2) + 's',
}));

const RESULT_WORD: Record<DuelOutcome, string> = {
  win: 'duel_live_r_win',
  lose: 'duel_live_r_lose',
  draw: 'duel_live_r_draw',
};

export default function DuelOutcomePage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const lang = currentLang();
  const { matchId: param } = useParams();
  const [params] = useSearchParams();
  const loc = useLocation();
  const handed = (loc.state as DuelOutcomeState | null)?.end ? (loc.state as DuelOutcomeState) : null;
  const id = Number(param);
  const fakeState = DUEL_FAKE && !handed ? (params.get('state') ?? 'win') : null;
  const [fake, setFake] = useState<DuelMatchDetail | null>(null);
  const fromMatch = (loc.state as { from_match?: boolean } | null)?.from_match === true;
  const detail = useDuelDetail(
    !handed && !fakeState && Number.isFinite(id) ? id : null,
    fromMatch ? FROM_MATCH_POLL_MS : false,
  );
  // the habitat bonus of the tip (settings duel.bonus_pct) when DuelMatch did not hand it over
  const deck = useDeck();
  const bonusPct = handed?.bonus_pct ?? deck.data?.rules.bonus_pct ?? null;

  useEffect(() => {
    if (!fakeState) return;
    void import('@/api/duelSocketFake').then((m) =>
      setFake(m.fakeDuelDetail(Number.isFinite(id) ? id : m.FAKE_MATCH_ID)),
    );
  }, [fakeState, id]);

  // GP balance, ledger and duel history changed
  useEffect(() => {
    for (const k of [['me'], ['rewards'], ['gp-ledger'], ['run'], ['duel']]) void qc.invalidateQueries({ queryKey: k });
  }, [qc]);

  const d = detail.data ?? fake;
  const [openedAt] = useState(() => Date.now());
  const waited = detail.dataUpdatedAt ? detail.dataUpdatedAt - openedAt : 0;
  useEffect(() => {
    const go = outcomeRedirect(d?.status, fromMatch, waited);
    if (go === 'play' && d) nav(P.duel(d.match_id), { replace: true });
    if (go === 'lobby') nav(R.DuelLobby, { replace: true });
  }, [d, fromMatch, waited, nav]);
  useEffect(() => {
    if (!handed && !fakeState && (!Number.isFinite(id) || (detail.error && isApiError(detail.error)))) {
      if (isApiError(detail.error, 'NO_SESSION')) nav(R.Login, { replace: true });
      else nav(R.DuelLobby, { replace: true });
    }
  }, [handed, fakeState, id, detail.error, nav]);

  const m: Model | null = handed ? fromState(handed) : d && d.status !== 'playing' ? fromDetail(d) : null;
  // fanfare for a win, the sad trombone for a loss, once when the page opens
  const outcome = m?.result;
  useEffect(() => {
    if (outcome === 'win') playSound('fanfare');
    else if (outcome === 'lose') playSound('lose');
  }, [outcome]);
  if (!m) {
    return (
      <div lang={LANG_TAG[lang]} style={pageStyle('16px', 12, { alignItems: 'center', justifyContent: 'center' })}>
        <p role="status" style={{ margin: 0, fontWeight: 700, fontSize: 18, color: cream }}>
          {t('duel_live_loading')}
        </p>
      </div>
    );
  }

  const again =
    m.mode === 'bot' && m.botLevel
      ? `${R.DuelMatching}?bot=${m.botLevel}`
      : m.mode === 'random'
        ? R.DuelMatching
        : R.DuelRoom;
  const reasonText =
    m.reason === 'forfeit'
      ? t(m.result === 'win' ? 'duel_live_reason_forfeit' : 'duel_live_reason_forfeit_me')
      : m.reason === 'disconnect'
        ? t('duel_live_reason_disconnect')
        : m.reason === 'sudden_death_limit'
          ? t('duel_live_reason_limit')
          : m.result === 'abandoned'
            ? t('duel_live_abandoned')
            : null;
  const reasonLine = reasonText && (
    <p
      style={{
        position: 'relative',
        margin: 0,
        fontWeight: 700,
        fontSize: 16,
        color: creamA(0.9),
        textAlign: 'center',
      }}
    >
      {reasonText}
    </p>
  );

  const buttons = (win: boolean) => (
    <div
      style={{
        position: 'relative',
        marginTop: win ? 'auto' : 0,
        width: '100%',
        display: 'grid',
        gridTemplateColumns: '1fr 1.6fr',
        gap: 10,
      }}
    >
      <Link
        to={R.DuelLobby}
        replace
        style={{
          ...secondaryButton,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          height: 64,
          fontSize: 22,
          textDecoration: 'none',
        }}
      >
        {t('common_back')}
      </Link>
      <Link
        to={again}
        replace
        style={{
          ...primaryButton,
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          height: 64,
          fontSize: win ? 22 : 24,
          animation: win ? 'pulse 1.5s ease-in-out infinite' : 'pulse 1.6s ease-in-out infinite',
          textDecoration: 'none',
        }}
      >
        <Shine dur={win ? '2.4s' : '2.6s'} />
        {t(win ? 'duelresult_duel_again' : 'duellose_duel_again')}
      </Link>
    </div>
  );

  if (m.result === 'win') {
    const cap = m.gpToday?.cap ?? 0;
    const earned = m.gpToday?.earned ?? 0;
    return (
      <div
        lang={LANG_TAG[lang]}
        style={pageStyle('14px 16px 26px', 10, { alignItems: 'center', ...forestGroundLitBelow })}
      >
        <Rays top={150} alpha={0.4} />
        {CONFETTI.map((c, i) => (
          <span
            key={i}
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 0,
              left: c.x,
              width: c.w,
              height: c.h,
              background: c.color,
              borderRadius: 2,
              animation: `fall ${c.dur} linear ${c.delay} infinite`,
            }}
          />
        ))}
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 60,
            top: 110,
            fontSize: 26,
            color: gold,
            animation: 'twinkle 1.6s ease-in-out infinite',
          }}
        >
          ✦
        </span>
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: 56,
            top: 90,
            fontSize: 20,
            color: cream,
            animation: 'twinkle 1.6s ease-in-out .6s infinite',
          }}
        >
          ✦
        </span>
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: 80,
            top: 230,
            fontSize: 24,
            color: gold,
            animation: 'twinkle 1.6s ease-in-out 1s infinite',
          }}
        >
          ✦
        </span>
        <h1
          style={{
            position: 'relative',
            margin: '6px 0 0',
            fontWeight: 800,
            fontSize: 52,
            lineHeight: 1.3,
            color: gold,
            animation: 'pop .6s cubic-bezier(.3, 1.6, .5, 1) both',
          }}
        >
          {t('duelresult_you_win')}
        </h1>
        <GameImage
          src={IMG.mascot_chompu}
          alt={t('duelresult_chompoonut_is_happy')}
          style={{
            position: 'relative',
            height: 150,
            objectFit: 'contain',
            animation: 'jump 1.1s ease-in-out infinite',
          }}
        />
        <Score you={m.score.you} opp={m.score.opponent} win />
        {reasonLine}
        <ol
          style={{
            position: 'relative',
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            margin: 0,
            padding: 0,
            listStyle: 'none',
          }}
        >
          {m.turns.map((tv, i) => {
            const won = tv.result === 'win';
            const name = tv.you.card ? cardName(tv.you.card, lang, t) : t('duel_live_missed');
            return (
              <li
                key={tv.no}
                aria-label={t('duel_live_turn_row_aria', {
                  n: tv.no,
                  name,
                  a: fmt(tv.you.atk_final),
                  b: fmt(tv.opponent.atk_final),
                  result: t(RESULT_WORD[tv.result]),
                })}
                style={{
                  ...(won
                    ? listRow
                    : {
                        background: creamA(0.12),
                        border: `3px solid ${creamA(0.35)}`,
                        borderRadius: 14,
                        boxSizing: 'border-box' as const,
                        color: cream,
                      }),
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  height: 48,
                  padding: '0 12px',
                  borderRadius: 14,
                  animation: `slide .4s ease-out ${(0.5 + i * 0.1).toFixed(1)}s both`,
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: won ? buttonGreen : tv.result === 'draw' ? mutedOnCream : saleRed,
                    border: `2px solid ${cream}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: 14,
                    color: cream,
                    flexShrink: 0,
                  }}
                >
                  {tv.no}
                </span>
                <span
                  aria-hidden="true"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontWeight: 700,
                    fontSize: 16,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {name}
                </span>
                <span aria-hidden="true" style={{ fontWeight: 800, fontSize: 17 }}>
                  {fmt(tv.you.atk_final)}
                </span>
                <span aria-hidden="true" style={{ fontWeight: 700, fontSize: 13, opacity: 0.7 }}>
                  vs
                </span>
                <span aria-hidden="true" style={{ fontWeight: 800, fontSize: 17, opacity: 0.8 }}>
                  {fmt(tv.opponent.atk_final)}
                </span>
              </li>
            );
          })}
        </ol>
        <div
          role="img"
          aria-label={
            m.isBot ? `GP +0 · ${t('duellobby_no_gp')}` : t('duel_live_gp_aria', { gp: m.gpAwarded, earned, cap })
          }
          style={{
            ...goldPill,
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '5px 18px 5px 8px',
            borderRadius: 999,
            color: forest,
            animation: 'pop .5s cubic-bezier(.3, 1.6, .5, 1) 1s both',
          }}
        >
          <GameImage src={IMG.coin} alt="" style={{ width: 46, height: 46, flexShrink: 0, objectFit: 'contain' }} />
          <span style={{ fontWeight: 800, fontSize: 30, fontVariantNumeric: 'tabular-nums' }}>+{m.gpAwarded}</span>
          <span style={{ fontWeight: 700, fontSize: 16, color: mutedOnCream }}>
            {m.isBot ? t('duellobby_no_gp') : `${earned}/${cap}`}
          </span>
        </div>
        {!m.isBot && m.gpAwarded === 0 && cap > 0 && (
          <p
            style={{
              position: 'relative',
              margin: 0,
              fontWeight: 700,
              fontSize: 16,
              color: creamA(0.9),
              textAlign: 'center',
            }}
          >
            {t(earned >= cap ? 'duel_live_cap_reached' : 'duel_live_no_gp_unplayed')}
          </p>
        )}
        {buttons(true)}
        {!m.isBot && !fakeState && Number.isFinite(id) ? <RankUp matchId={id} /> : null}
      </div>
    );
  }

  // lose · draw · called off
  const title =
    m.result === 'lose'
      ? t('duellose_so_close')
      : m.result === 'draw'
        ? t('duel_live_draw_title')
        : t('duel_live_abandoned_title');
  return (
    <div lang={LANG_TAG[lang]} style={pageStyle('16px 16px 26px', 12, forestGroundLitBelow)}>
      <Rays top={160} alpha={0.18} />
      <div
        style={{
          position: 'relative',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 12,
          paddingTop: 10,
        }}
      >
        <h1
          style={{
            margin: 0,
            fontWeight: 800,
            fontSize: 50,
            lineHeight: 1.3,
            textAlign: 'center',
            color: cream,
            animation: 'pop .6s cubic-bezier(.3,1.6,.5,1) both',
          }}
        >
          {title}
        </h1>
        <GameImage
          src={IMG.mascot_chompu}
          alt={t('duellose_chompoonut_cheers_you_on')}
          style={{ height: 170, objectFit: 'contain', animation: 'bob 2.4s ease-in-out infinite' }}
        />
        <Score you={m.score.you} opp={m.score.opponent} win={false} />
        {reasonLine}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 8,
            animation: 'rise .5s ease-out .5s both',
          }}
        >
          <span
            style={{
              ...goldPill,
              background: lime,
              height: 48,
              padding: '0 16px',
              borderRadius: 999,
              color: forest,
              display: 'inline-flex',
              alignItems: 'center',
              fontWeight: 800,
              fontSize: 18,
            }}
          >
            {t('duellose_cards_kept')}
          </span>
          <span
            style={{
              ...goldPill,
              height: 48,
              padding: '0 16px',
              borderRadius: 999,
              color: forest,
              display: 'inline-flex',
              alignItems: 'center',
              fontWeight: 800,
              fontSize: 18,
            }}
          >
            GP +0
          </span>
        </div>
        <div style={{ ...goldRim(22), alignSelf: 'stretch', marginTop: 6, animation: 'rise .5s ease-out .7s both' }}>
          <div
            style={{
              ...goldRimInner(22),
              background: cream,
              color: forest,
              padding: '12px 14px',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <svg
              width="40"
              height="40"
              viewBox="0 0 24 24"
              fill="none"
              stroke={goldDeep}
              strokeWidth="2.4"
              strokeLinecap="round"
              aria-hidden="true"
              style={{ flexShrink: 0 }}
            >
              <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z" />
            </svg>
            <span style={{ fontWeight: 800, fontSize: 18, lineHeight: 1.4 }}>
              {t('duellose_forest_water_dry_forest')}
              <br />
              {bonusPct != null && (
                <span style={{ fontWeight: 700, fontSize: 16, color: mutedOnCream }}>
                  {t('duel_live_element_win', { pct: bonusPct })}
                </span>
              )}
            </span>
          </div>
        </div>
      </div>
      {buttons(false)}
    </div>
  );
}

function Score({ you, opp, win }: { you: number; opp: number; win: boolean }) {
  const { t } = useTranslation();
  return (
    <div
      role="img"
      aria-label={t('duel_live_final_score', { me: you, opp })}
      // 53 px = the line box of the design screenshot (its fallback font), so the rows below sit where the design has them
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        fontWeight: 800,
        fontFamily: FONT,
        fontVariantNumeric: 'tabular-nums',
        lineHeight: '53px',
        animation: 'pop .5s cubic-bezier(.3, 1.6, .5, 1) .3s both',
      }}
    >
      <span style={{ fontSize: 46, color: win ? gold : cream }}>{you}</span>
      <span style={{ fontSize: 26, color: creamA(0.85) }}>–</span>
      <span style={{ fontSize: 46, color: cream }}>{opp}</span>
    </div>
  );
}
