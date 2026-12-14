// DuelHistory (/duel/history) — design/screens/DuelHistory.dc.html. GET /me/duels: wins / losses / GP from duels
// today (x/cap, Bangkok day), trophies (first win, beat the hard bot, 3 wins in a row; grey until earned), recent
// matches (opponent nickname or bot name, result, mode · GP, date when not today, score). A row opens a sheet
// with the turns (GET /me/duels/:id). "Duel again" → DuelLobby.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, Navigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { DUEL_BOTS, type DuelHistoryItem, type DuelTrophyId, type DuelTurnSide, type Lang } from '@bcq/shared';
import { useDuelDetail, useDuels } from '@/api/duel';
import { IMG } from '@/assets/manifest';
import { R } from '@/app/paths';
import { GameImage } from '@/components/GameImage';
import { LANG_TAG, currentLang, fmtDate, fmtNum, textSep } from '@/i18n';
import { routeForError } from '../Station/errors';
import { bkkToday } from '../Profile/format';
import { duelCardImg, duelCardName, frameOf } from '../DeckBuilder/duelCard';
import { BackButton, PAGE_HEADER_ROW, PAGE_TITLE } from '@/components/PageHeader';

const INK = '#1B3B2B';
const DARK = '#0E2419';
const CREAM = '#FFFDF8';

const TROPHY_KEY: Record<DuelTrophyId, string> = { first_win: 'duelhistory_t1', beat_hard_bot: 'duelhistory_t2', win_streak_3: 'duelhistory_t3' };
const RESULT_VIEW: Record<DuelHistoryItem['result'], { key: string; bg: string }> = {
  win: { key: 'duelhistory_win', bg: '#2F7D4A' },
  lose: { key: 'duelhistory_lose', bg: '#C8553D' },
  draw: { key: 'duelhistory_draw', bg: '#55685C' },
  abandoned: { key: 'duelhistory_void', bg: '#8A9A90' },
};

export function opponentName(m: Pick<DuelHistoryItem, 'opponent'>, t: TFunction): string {
  const o = m.opponent;
  if (o.is_bot && o.bot_level) return t(DUEL_BOTS[o.bot_level].name_key);
  return o.nickname ?? t('duelhistory_hidden_name');
}

const bkkDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date(iso));

/** "สุ่มคู่ +10 GP" / "บอทยาก ไม่ได้ GP" / "ดวลตัดสิน +10 GP", prefixed by the Bangkok date when not today. */
function noteOf(m: DuelHistoryItem, t: TFunction, lang: Lang): string {
  const mode = m.sudden_death ? t('duelhistory_mode_sudden') : m.mode === 'bot' ? t(`duelhistory_mode_bot_${m.bot_level ?? 'medium'}`) : m.mode === 'friend' ? t('duelhistory_mode_friend') : t('common_random_match');
  const gp = m.gp_awarded > 0 ? t('duelhistory_plus_gp', { gp: fmtNum(m.gp_awarded) }) : t('duelhistory_no_gp');
  const note = t('duelhistory_note', { a: mode, b: gp });
  if (m.ended_at && bkkDay(m.ended_at) !== bkkToday()) return t('duelhistory_note', { a: fmtDate(m.ended_at, { day: 'numeric', month: 'short' }, lang), b: note });
  return note;
}

export default function DuelHistory() {
  const { t } = useTranslation();
  const lang = currentLang();
  const q = useDuels();
  const [open, setOpen] = useState<DuelHistoryItem | null>(null);

  const err = routeForError(q.error);
  if (err && err !== R.ErrOffline) return <Navigate to={err} replace />;

  const d = q.data;
  const stats = [
    { v: d ? fmtNum(d.stats.wins) : '–', label: t('duelhistory_won'), bg: '#BFE3B4' },
    { v: d ? fmtNum(d.stats.losses) : '–', label: t('duelhistory_lost'), bg: '#F6C9BE' },
    { v: d ? t('duelhistory_gp_n', { earned: fmtNum(d.gp_today.earned), cap: fmtNum(d.gp_today.cap) }) : '–', label: t('duelhistory_gp_today'), bg: '#E8C95A' },
  ];
  const msg: CSSProperties = { margin: '8px 0', textAlign: 'center', fontWeight: 700, fontSize: 16, color: '#CFE0D2' };

  return (
    <div lang={LANG_TAG[lang]} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', background: INK, fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: '16px 16px 24px', gap: 14 }}>
      <div style={PAGE_HEADER_ROW}>
        <BackButton to={R.DuelLobby} />
        <h1 style={PAGE_TITLE}>{t('duelhistory_title')}</h1>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, textAlign: 'center' }}>
        {stats.map((s, i) => (
          <div key={i} style={{ padding: '10px 4px', borderRadius: 20, background: s.bg, color: INK, border: `3px solid ${DARK}`, boxShadow: `0 4px 0 ${DARK}` }}>
            <div style={{ fontWeight: 900, fontSize: 30, lineHeight: 1.05 }}>{s.v}</div>
            <div style={{ fontWeight: 800, fontSize: 14, lineHeight: '22px' }}>{s.label}</div>
          </div>
        ))}
      </div>

      <h2 style={{ margin: '4px 0 0', fontWeight: 900, fontSize: 21, lineHeight: '33px' }}>{t('duelhistory_trophies')}</h2>
      <div role="list" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
        {(d?.trophies ?? (['first_win', 'beat_hard_bot', 'win_streak_3'] as const).map((id) => ({ id, earned: false, earned_at: null }))).map((tr) => (
          <div
            key={tr.id}
            role="listitem"
            aria-label={`${t(TROPHY_KEY[tr.id])} · ${t(tr.earned ? 'duelhistory_earned' : 'duelhistory_not_earned')}`}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '10px 4px', borderRadius: 20, background: 'rgba(247, 242, 230, 0.1)', border: `3px solid ${DARK}`, opacity: tr.earned ? 1 : 0.45 }}
          >
            <img src={IMG.trophy} alt="" aria-hidden="true" style={{ width: 54, height: 54, objectFit: 'contain', filter: tr.earned ? 'none' : 'grayscale(1)' }} />
            <span style={{ fontWeight: 800, fontSize: 14, textAlign: 'center', lineHeight: 1.2 }}>{t(TROPHY_KEY[tr.id])}</span>
          </div>
        ))}
      </div>

      <h2 style={{ margin: '4px 0 0', fontWeight: 900, fontSize: 21, lineHeight: '33px' }}>{t('duelhistory_recent')}</h2>
      <div role="list" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {d?.recent.map((m) => {
          const res = RESULT_VIEW[m.result];
          const who = opponentName(m, t);
          return (
            <div key={m.match_id} role="listitem">
              <button
                type="button"
                onClick={() => setOpen(m)}
                aria-haspopup="dialog"
                aria-label={`${t(res.key)} ${m.score} · ${t('duelhistory_detail_aria', { name: who })}`}
                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 18, background: CREAM, color: INK, border: `3px solid ${DARK}`, textAlign: 'left', fontFamily: 'inherit', fontSize: 16, lineHeight: 'normal', margin: 0 }}
              >
                <span style={{ width: 54, flexShrink: 0, textAlign: 'center', padding: '4px 0', borderRadius: 12, background: res.bg, color: '#FFFFFF', fontWeight: 900, fontSize: 15, lineHeight: '23px' }}>{t(res.key)}</span>
                <span style={{ display: 'block', flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontWeight: 900, fontSize: 17, lineHeight: '27px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{who}</span>
                  <span style={{ display: 'block', fontWeight: 700, fontSize: 14, lineHeight: '22px', color: '#55685C' }}>{noteOf(m, t, lang)}</span>
                </span>
                <span style={{ fontWeight: 900, fontSize: 20 }}>{m.score}</span>
              </button>
            </div>
          );
        })}
        {d && d.recent.length === 0 ? <p style={msg}>{t('duelhistory_empty')}</p> : null}
        {q.isPending ? <p style={msg}>{t('me_loading')}</p> : null}
        {q.error && !d ? (
          <button type="button" onClick={() => q.refetch()} style={{ height: 52, borderRadius: 18, border: `3px solid ${DARK}`, boxShadow: `0 4px 0 ${DARK}`, background: CREAM, color: INK, fontWeight: 900, fontSize: 17 }}>
            {t('me_load_failed')} {t('common_try_again')}
          </button>
        ) : null}
      </div>

      <Link to={R.DuelLobby} style={{ marginTop: 'auto', display: 'flex', justifyContent: 'center', alignItems: 'center', height: 64, borderRadius: 22, border: `3px solid ${DARK}`, boxShadow: `0 6px 0 ${DARK}`, fontWeight: 900, fontSize: 22, background: '#C8553D', color: '#FFFFFF' }}>
        {t('duelhistory_again')}
      </Link>

      {open ? <MatchSheet item={open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

/** Bottom sheet: the turns of one match (GET /me/duels/:id). */
function MatchSheet({ item, onClose }: { item: DuelHistoryItem; onClose: () => void }) {
  const { t } = useTranslation();
  const lang = currentLang();
  const q = useDuelDetail(item.match_id);
  const closeRef = useRef<HTMLButtonElement>(null);
  const who = opponentName(item, t);
  const res = RESULT_VIEW[item.result];

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const m = q.data;
  const reason = m?.end_reason && m.end_reason !== 'score' ? t(`duelhistory_end_${m.end_reason}`) : null;
  const when = item.ended_at ? fmtDate(item.ended_at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }, lang) : null;

  return (
    <div role="presentation" onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(14, 36, 25, 0.7)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="duel-sheet-title"
        onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 480, maxHeight: '85dvh', overflowY: 'auto', boxSizing: 'border-box', background: CREAM, color: INK, borderRadius: '26px 26px 0 0', border: `3px solid ${DARK}`, borderBottom: 'none', padding: '16px 16px calc(20px + env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 12, animation: 'rise .3s ease-out both' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ width: 54, flexShrink: 0, textAlign: 'center', padding: '4px 0', borderRadius: 12, background: res.bg, color: '#FFFFFF', fontWeight: 900, fontSize: 15 }}>{t(res.key)}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id="duel-sheet-title" style={{ margin: 0, fontWeight: 900, fontSize: 20, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{who}</h2>
            <div style={{ fontWeight: 700, fontSize: 16, color: '#55685C' }}>{[when, noteOf(item, t, lang)].filter(Boolean).join(textSep(lang))}</div>
          </div>
          <span style={{ fontWeight: 900, fontSize: 24 }}>{item.score}</span>
        </div>
        {reason ? <p style={{ margin: 0, fontWeight: 800, fontSize: 16, color: '#C8553D' }}>{reason}</p> : null}

        {q.isPending ? <p style={{ margin: 0, textAlign: 'center', fontWeight: 700, fontSize: 16 }}>{t('me_loading')}</p> : null}
        {q.error ? (
          <button type="button" onClick={() => q.refetch()} style={{ height: 52, borderRadius: 18, border: `3px solid ${DARK}`, background: '#E4EFE3', color: INK, fontWeight: 900, fontSize: 17 }}>
            {t('me_load_failed')} {t('common_try_again')}
          </button>
        ) : null}
        {m ? (
          <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {m.turns.map((turn) => (
              <li key={turn.no} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 8, borderRadius: 16, border: `2px solid ${DARK}`, background: turn.result === 'win' ? '#E4EFE3' : turn.result === 'lose' ? '#F9E2DC' : '#F1EEE4' }}>
                <span style={{ width: 52, flexShrink: 0, textAlign: 'center', fontWeight: 900, fontSize: 14, lineHeight: 1.2 }}>
                  {turn.sudden_death ? t('duelhistory_mode_sudden') : t('duelhistory_turn_n', { no: turn.no })}
                  <span style={{ display: 'block', fontSize: 14, color: RESULT_VIEW[turn.result].bg }}>{t(RESULT_VIEW[turn.result].key)}</span>
                </span>
                <TurnSide side={turn.you} label={t('duelhistory_you')} />
                <span aria-hidden="true" style={{ fontWeight: 900, fontSize: 14, color: '#55685C' }}>VS</span>
                <TurnSide side={turn.opponent} label={who} />
              </li>
            ))}
          </ol>
        ) : null}

        <button ref={closeRef} type="button" onClick={onClose} style={{ height: 56, borderRadius: 18, border: `3px solid ${DARK}`, boxShadow: `0 4px 0 ${DARK}`, background: '#C8553D', color: '#FFFFFF', fontWeight: 900, fontSize: 18 }}>
          {t('duelhistory_close')}
        </button>
      </div>
    </div>
  );
}

function TurnSide({ side, label }: { side: DuelTurnSide; label: string }) {
  const { t } = useTranslation();
  const lang = currentLang();
  const c = side.card;
  const tags = [side.forfeit ? t('duelhistory_missed') : null, side.random ? t('duelhistory_auto') : null, side.bonus ? t('duelhistory_bonus') : null].filter(Boolean);
  return (
    <span style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
      {c ? <GameImage src={duelCardImg(c)} alt="" style={{ width: 40, height: 40, flexShrink: 0, objectFit: 'cover', borderRadius: 8, border: `3px solid ${frameOf(c)}`, boxSizing: 'border-box', background: CREAM }} /> : null}
      <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', lineHeight: 1.2 }}>
        <span className="sr-only">{label}: </span>
        <span style={{ fontWeight: 800, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c ? duelCardName(c, t, lang) : t('duelhistory_missed')}</span>
        <span style={{ fontWeight: 900, fontSize: 16 }}>{fmtNum(side.atk_final, 'en')}</span>
        {tags.length ? <span style={{ fontWeight: 700, fontSize: 14, color: '#55685C' }}>{tags.join(textSep(lang))}</span> : null}
      </span>
    </span>
  );
}
