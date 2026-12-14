// DuelLobby (/duel) — design/screens/DuelLobby.dc.html (EN/ZH: L10nDuelLobbyEN/ZH). Current deck from GET /me/deck
// (3 strongest cards, deck n/turns, total ATK, habitat counts) → DeckBuilder; with a friend → /duel/room; random
// match → /duel/match; mascot bots (no GP) → /duel/match?bot=easy|medium|hard (the live-match pages start the bot
// match); history pill → /duel/history. GET /me/duels gives GP from duels today / cap and the live activity: an
// ongoing match, an open room or the random queue shows a "go back" banner.
import type { CSSProperties } from 'react';
import { Link, Navigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BOT_LEVELS, DUEL_BOTS, ELEMENTS, type BotLevel, type DuelActivity, type DuelSlotCard } from '@bcq/shared';
import { useDeck, useDuels } from '@/api/duel';
import { IMG, mascotSrc } from '@/assets/manifest';
import { P, R } from '@/app/paths';
import { GameImage } from '@/components/GameImage';
import { TabBar } from '@/components/TabBar';
import { HomeButton } from '@/components/HomeButton';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { routeForError } from '../Station/errors';
import { ELEMENT_BG, duelCardImg, frameOf, SEEDLING_FRAME } from '../DeckBuilder/duelCard';
import { PAGE_HEADER_ROW, PAGE_TITLE } from '@/components/PageHeader';

const INK = '#1B3B2B';
const DARK = '#0E2419';
const CREAM = '#FFFDF8';

const BOT_VIEW: Record<BotLevel, { stars: string; level: string; speed: string; delay: string }> = {
  easy: { stars: '★☆☆', level: 'common_easy', speed: '2.6s', delay: '.3s' },
  medium: { stars: '★★☆', level: 'common_medium', speed: '2.1s', delay: '.38s' },
  hard: { stars: '★★★', level: 'common_hard', speed: '1.6s', delay: '.46s' },
};

/** where an unfinished activity continues */
function resumeOf(a: DuelActivity): { to: string; key: string } {
  if (a.kind === 'match') return { to: P.duel(a.match_id), key: 'duellobby_resume_match' };
  if (a.kind === 'room') return { to: R.DuelRoom, key: 'duellobby_resume_room' };
  return { to: R.DuelMatching, key: 'duellobby_resume_queue' };
}

export default function DuelLobby() {
  const { t } = useTranslation();
  const lang = currentLang();
  const deckQ = useDeck();
  const duelsQ = useDuels();

  const err = routeForError(deckQ.error ?? duelsQ.error);
  if (err && err !== R.ErrOffline) return <Navigate to={err} replace />;

  const deck = deckQ.data;
  const gp = duelsQ.data?.gp_today;
  const active = duelsQ.data?.active ?? null;
  const resume = active ? resumeOf(active) : null;

  // three strongest cards: centre = 1st, right = 2nd, left = 3rd (design: พลูช้าง · ปาล์มเจ้าเมืองถลาง · ถังทอง)
  const top = [...(deck?.deck ?? [])].sort((a, b) => Number(a.seedling) - Number(b.seedling) || b.atk - a.atk);
  const thumb = (c: DuelSlotCard | undefined) => ({ src: c ? duelCardImg(c) : IMG.pot, frame: c ? frameOf(c) : SEEDLING_FRAME });
  const [c1, c2, c3] = [thumb(top[0]), thumb(top[1]), thumb(top[2])];
  const cardImg = (w: number, h: number, frame: string, anim: string): CSSProperties => ({ display: 'block', width: w, height: h, objectFit: 'cover', borderRadius: 8, border: `3px solid ${frame}`, animation: anim });

  const big: CSSProperties = { height: 150, padding: '0 8px', textAlign: 'center', borderRadius: 24, border: `3px solid ${DARK}`, boxShadow: `0 6px 0 ${DARK}`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, color: INK };
  const max = deck?.rules.turns ?? 5;

  return (
    <div lang={LANG_TAG[lang]} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', background: INK, fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}>
      <img src={IMG.bolt} alt="" aria-hidden="true" style={{ position: 'absolute', right: -10, top: 40, width: 140, height: 220, objectFit: 'contain', opacity: 0, animation: 'flash 3s linear infinite' }} />
      <div style={{ flex: 1, padding: '16px 16px 0', display: 'flex', flexDirection: 'column', gap: 14, position: 'relative' }}>
        <div style={PAGE_HEADER_ROW}>
          <HomeButton />
          <img src={IMG.swords} alt="" aria-hidden="true" style={{ width: 46, height: 46, flexShrink: 0, objectFit: 'contain', animation: 'clash 1.2s ease-in-out infinite' }} />
          <h1 style={{ ...PAGE_TITLE, color: CREAM, textShadow: `0 3px 0 ${DARK}, 3px 0 0 ${DARK}, -3px 0 0 ${DARK}, 0 -3px 0 ${DARK}, 0 6px 0 #000` }}>{t('duellobby_card_duel')}</h1>
          <Link to={R.DuelHistory} style={{ flexShrink: 0, height: 42, padding: '0 14px', borderRadius: 999, border: `3px solid ${DARK}`, background: CREAM, color: INK, display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 15 }}>
            {t('duellobby_history')}
          </Link>
        </div>

        {resume ? (
          <Link to={resume.to} role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 56, padding: '8px 14px', boxSizing: 'border-box', borderRadius: 18, background: '#E8C95A', color: INK, border: `3px solid ${DARK}`, boxShadow: `0 4px 0 ${DARK}`, fontWeight: 900, fontSize: 16, animation: 'pulse 1.4s ease-in-out infinite' }}>
            <span aria-hidden="true" style={{ width: 14, height: 14, flexShrink: 0, borderRadius: '50%', background: '#C8553D', border: `2px solid ${DARK}` }} />
            <span style={{ flex: 1 }}>{t(resume.key)}</span>
            <span aria-hidden="true" style={{ fontSize: 24 }}>›</span>
          </Link>
        ) : null}

        <Link to={R.DeckBuilder} style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 14, background: CREAM, color: INK, border: `3px solid ${DARK}`, boxShadow: `0 6px 0 ${DARK}`, borderRadius: 24, padding: '12px 16px', height: 108, boxSizing: 'border-box' }}>
          <span style={{ position: 'relative', width: 110, height: 84 }}>
            <span style={{ position: 'absolute', left: 0, top: 8, transform: 'rotate(-12deg)' }}>
              <GameImage src={c3.src} alt="" style={cardImg(52, 72, c3.frame, 'bob__DuelLobby 2.4s ease-in-out infinite')} />
            </span>
            <span style={{ position: 'absolute', left: 50, top: 8, transform: 'rotate(12deg)' }}>
              <GameImage src={c2.src} alt="" style={cardImg(52, 72, c2.frame, 'bob__DuelLobby 2.4s ease-in-out .4s infinite')} />
            </span>
            <GameImage src={c1.src} alt="" style={{ ...cardImg(56, 78, c1.frame, 'bob__DuelLobby 2.4s ease-in-out .2s infinite'), position: 'absolute', left: 25, top: 0 }} />
          </span>
          <span style={{ flex: 1 }}>
            <span style={{ display: 'block', fontWeight: 900, fontSize: 22 }}>{t('duellobby_deck_n', { n: deck ? deck.deck.length : '–', max })}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 16, color: '#55685C' }}>
              <span style={{ whiteSpace: 'nowrap' }}>{t('duellobby_atk_n', { atk: deck ? fmtNum(deck.total_atk, 'en') : '–' })}</span>
              {deck ? (
                <span role="img" aria-label={t('duellobby_elements_aria', deck.elements)} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}>
                  {ELEMENTS.map((e) => (
                    <span key={e} aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, opacity: deck.elements[e] ? 1 : 0.55 }}>
                      <span style={{ width: 10, height: 10, borderRadius: '50%', background: ELEMENT_BG[e], border: `1.5px solid ${DARK}` }} />
                      {deck.elements[e]}
                    </span>
                  ))}
                </span>
              ) : null}
            </span>
          </span>
          <span aria-hidden="true" style={{ fontWeight: 900, fontSize: 26 }}>›</span>
        </Link>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
          <Link to={R.DuelRoom} style={{ ...big, background: '#E8C95A', animation: 'rise .5s ease-out .1s both' }}>
            <svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2M18 14h2v2M14 18h2v2h4" />
            </svg>
            <span style={{ fontWeight: 900, fontSize: 22 }}>{t('duellobby_with_friends')}</span>
          </Link>
          <Link to={R.DuelMatching} style={{ ...big, position: 'relative', overflow: 'hidden', background: '#5FA8D3', animation: 'rise .5s ease-out .2s both' }}>
            <span style={{ position: 'relative', width: 54, height: 54, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: `4px solid ${CREAM}`, animation: 'ping__DuelLobby 1.6s ease-out infinite' }} />
              <span aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: `4px solid ${CREAM}`, animation: 'ping__DuelLobby 1.6s ease-out .8s infinite' }} />
              <span style={{ width: 22, height: 22, borderRadius: '50%', background: INK }} />
            </span>
            <span style={{ fontWeight: 900, fontSize: 22 }}>{t('common_random_match')}</span>
          </Link>
        </div>

        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <span style={{ fontWeight: 900, fontSize: 22, lineHeight: '35px' }}>{t('duellobby_practice_with_mascots')}</span>
          <span style={{ fontWeight: 800, fontSize: 14, color: '#CFE0D2' }}>{t('duellobby_no_gp')}</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
          {BOT_LEVELS.map((level) => {
            const b = BOT_VIEW[level];
            const name = t(DUEL_BOTS[level].name_key);
            return (
              <Link
                key={level}
                to={`${R.DuelMatching}?bot=${level}`}
                aria-label={t('duellobby_bot_aria', { name, level: t(b.level) })}
                style={{ position: 'relative', height: 140, borderRadius: 22, background: CREAM, border: `3px solid ${DARK}`, boxShadow: `0 5px 0 ${DARK}`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 8, color: INK, animation: `rise .5s ease-out ${b.delay} both` }}
              >
                <GameImage src={mascotSrc(DUEL_BOTS[level].mascot)} alt={name} style={{ height: 84, objectFit: 'contain', animation: `bob__DuelLobby ${b.speed} ease-in-out infinite` }} />
                <span aria-hidden="true" style={{ fontSize: 16, lineHeight: '26px', letterSpacing: 1, color: '#9A7A12' }}>{b.stars}</span>
                <span style={{ fontWeight: 900, fontSize: 15, lineHeight: '18px' }}>{t(b.level)}</span>
              </Link>
            );
          })}
        </div>

        {gp && deck ? (
          <p style={{ margin: '2px 0 0', textAlign: 'center', fontWeight: 800, fontSize: 16, color: '#CFE0D2' }}>
            {t('duellobby_gp_line', { gp: fmtNum(deck.rules.duel_win_gp), earned: fmtNum(gp.earned), cap: fmtNum(gp.cap) })}
          </p>
        ) : null}
      </div>
      <div style={{ height: 16 }} />
      <TabBar active="duel" />
    </div>
  );
}
