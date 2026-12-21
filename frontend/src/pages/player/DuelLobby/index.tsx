// DuelLobby (/duel) — design/screens/DuelLobby.dc.html (EN/ZH: L10nDuelLobbyEN/ZH). Current deck from GET /me/deck
// (3 strongest cards, deck n/turns, total ATK, habitat counts) → DeckBuilder; with a friend → /duel/room; random
// match → /duel/match; mascot bots (no GP) → /duel/match?bot=easy|medium|hard (the live-match pages start the bot
// match); history pill → /duel/history. GET /me/duels gives GP from duels today / cap and the live activity: an
// ongoing match, an open room or the random queue shows a "go back" banner at the end, so it pushes nothing when it loads.
import type { CSSProperties } from 'react';
import { Link, Navigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BOT_LEVELS, DUEL_BOTS, ELEMENTS, type BotLevel, type DuelActivity, type DuelSlotCard } from '@bcq/shared';
import { useDeck, useDuels } from '@/api/duel';
import { useDuelRank } from '@/api/leaderboard';
import { IMG, mascotSrc } from '@/assets/manifest';
import { P, R } from '@/app/paths';
import { DUEL_TIER_NAME, DuelTierIcon } from '@/components/DuelTierIcon';
import { GameImage } from '@/components/GameImage';
import { TabBar } from '@/components/TabBar';
import { HomeButton } from '@/components/HomeButton';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { routeForError } from '../Station/errors';
import { ELEMENT_BG, duelCardImg, frameOf, SEEDLING_FRAME } from '../DeckBuilder/duelCard';
import { pageStyle } from '../DuelMatch/ui';
import { PAGE_HEADER_ROW, PAGE_TITLE } from '@/components/PageHeader';
import {
  cream,
  creamA,
  forest,
  gold,
  goldButton,
  goldDeep,
  goldPill,
  listRow,
  mutedOnCream,
  primaryButton,
  saleRed,
} from '@/theme/themeA';

const BOT_VIEW: Record<BotLevel, { stars: string; level: string; delay: string }> = {
  easy: { stars: '★☆☆', level: 'common_easy', delay: '.3s' },
  medium: { stars: '★★☆', level: 'common_medium', delay: '.38s' },
  hard: { stars: '★★★', level: 'common_hard', delay: '.46s' },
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
  const rank = useDuelRank().data;

  const err = routeForError(deckQ.error ?? duelsQ.error);
  if (err && err !== R.ErrOffline) return <Navigate to={err} replace />;

  const deck = deckQ.data;
  const gp = duelsQ.data?.gp_today;
  const active = duelsQ.data?.active ?? null;
  const resume = active ? resumeOf(active) : null;

  // three strongest cards: centre = 1st, right = 2nd, left = 3rd (design: พลูช้าง · ปาล์มเจ้าเมืองถลาง · ถังทอง)
  const top = [...(deck?.deck ?? [])].sort((a, b) => Number(a.seedling) - Number(b.seedling) || b.atk - a.atk);
  const thumb = (c: DuelSlotCard | undefined) => ({
    src: c ? duelCardImg(c) : IMG.pot,
    frame: c ? frameOf(c) : SEEDLING_FRAME,
  });
  const [c1, c2, c3] = [thumb(top[0]), thumb(top[1]), thumb(top[2])];
  const cardImg = (w: number, h: number, frame: string): CSSProperties => ({
    display: 'block',
    width: w,
    height: h,
    objectFit: 'cover',
    borderRadius: 8,
    border: `3px solid ${frame}`,
  });

  const big: CSSProperties = {
    height: 150,
    padding: '0 8px',
    textAlign: 'center',
    borderRadius: 24,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  };
  const max = deck?.rules.turns ?? 5;

  return (
    <div lang={LANG_TAG[lang]} style={pageStyle('0', 0)}>
      <img
        src={IMG.bolt}
        alt=""
        aria-hidden="true"
        style={{
          position: 'absolute',
          right: -10,
          top: 40,
          width: 140,
          height: 220,
          objectFit: 'contain',
          opacity: 0,
          animation: 'flash 3s linear infinite',
        }}
      />
      <div
        style={{
          flex: 1,
          padding: '16px 16px 0',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          position: 'relative',
        }}
      >
        <div style={PAGE_HEADER_ROW}>
          <HomeButton />
          <img
            src={IMG.swords}
            alt=""
            aria-hidden="true"
            style={{
              width: 46,
              height: 46,
              flexShrink: 0,
              objectFit: 'contain',
              animation: 'clash 1.2s ease-in-out infinite',
            }}
          />
          <h1 style={PAGE_TITLE}>{t('duellobby_card_duel')}</h1>
          <Link
            to={R.DuelHistory}
            style={{
              ...goldPill,
              flexShrink: 0,
              height: 48,
              padding: '0 16px',
              borderRadius: 999,
              color: forest,
              display: 'inline-flex',
              alignItems: 'center',
              fontWeight: 800,
              fontSize: 16,
            }}
          >
            {t('duellobby_history')}
          </Link>
        </div>

        <Link
          to={R.DeckBuilder}
          style={{
            ...listRow,
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            borderRadius: 24,
            padding: '12px 16px',
            minHeight: 108,
          }}
        >
          <span style={{ position: 'relative', width: 110, height: 84, flexShrink: 0 }}>
            <span style={{ position: 'absolute', left: 0, top: 8, transform: 'rotate(-12deg)' }}>
              <GameImage src={c3.src} alt="" style={cardImg(52, 72, c3.frame)} />
            </span>
            <span style={{ position: 'absolute', left: 50, top: 8, transform: 'rotate(12deg)' }}>
              <GameImage src={c2.src} alt="" style={cardImg(52, 72, c2.frame)} />
            </span>
            <GameImage
              src={c1.src}
              alt=""
              style={{ ...cardImg(56, 78, c1.frame), position: 'absolute', left: 25, top: 0 }}
            />
          </span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontWeight: 800, fontSize: 22 }}>
              {t('duellobby_deck_n', { n: deck ? deck.deck.length : '–', max })}
            </span>
            <span
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                columnGap: 8,
                fontWeight: 700,
                fontSize: 16,
                color: mutedOnCream,
              }}
            >
              <span style={{ whiteSpace: 'nowrap' }}>
                {t('duellobby_atk_n', { atk: deck ? fmtNum(deck.total_atk, 'en') : '–' })}
              </span>
              {deck ? (
                <span
                  role="img"
                  aria-label={t('duellobby_elements_aria', deck.elements)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}
                >
                  {ELEMENTS.map((e) => (
                    <span
                      key={e}
                      aria-hidden="true"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 2,
                        opacity: deck.elements[e] ? 1 : 0.55,
                      }}
                    >
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: '50%',
                          background: ELEMENT_BG[e],
                          border: `1.5px solid ${forest}`,
                        }}
                      />
                      {deck.elements[e]}
                    </span>
                  ))}
                </span>
              ) : null}
            </span>
          </span>
          <span aria-hidden="true" style={{ fontWeight: 800, fontSize: 26 }}>
            ›
          </span>
        </Link>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
          <Link
            to={R.DuelRoom}
            style={{ ...big, ...goldButton, height: 150, borderRadius: 24, animation: 'rise .5s ease-out .1s both' }}
          >
            <svg
              width="54"
              height="54"
              viewBox="0 0 24 24"
              fill="none"
              stroke={forest}
              strokeWidth="2.4"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2M18 14h2v2M14 18h2v2h4" />
            </svg>
            <span style={{ fontWeight: 800, fontSize: 22 }}>{t('duellobby_with_friends')}</span>
          </Link>
          <Link
            to={R.DuelMatching}
            style={{
              ...big,
              ...primaryButton,
              height: 150,
              borderRadius: 24,
              position: 'relative',
              overflow: 'hidden',
              animation: 'rise .5s ease-out .2s both',
            }}
          >
            <span
              style={{
                position: 'relative',
                width: 54,
                height: 54,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <span
                aria-hidden="true"
                style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: `4px solid ${cream}` }}
              />
              <span style={{ width: 22, height: 22, borderRadius: '50%', background: gold }} />
            </span>
            <span style={{ fontWeight: 800, fontSize: 22 }}>{t('common_random_match')}</span>
          </Link>
        </div>

        <Link
          to={R.DuelRank}
          style={{
            ...listRow,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '3px 16px 3px 10px',
            minHeight: 60,
          }}
        >
          <DuelTierIcon tier={rank ? (rank.tier ?? 'seed') : null} size={52} locked={!rank?.tier} />
          <span style={{ flex: 1, minWidth: 0, fontWeight: 800, fontSize: 20 }}>{t('duelrank_mine_title')}</span>
          <span style={{ fontWeight: 700, fontSize: 16, color: mutedOnCream, textAlign: 'right' }}>
            {rank ? t(rank.tier ? DUEL_TIER_NAME[rank.tier] : 'duelrank_no_tier') : null}
          </span>
          <span aria-hidden="true" style={{ fontWeight: 800, fontSize: 26 }}>
            ›
          </span>
        </Link>

        <Link
          to={R.DuelRanking}
          style={{
            ...listRow,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '6px 16px 6px 10px',
            minHeight: 60,
          }}
        >
          <img
            src={IMG.trophy}
            alt=""
            aria-hidden="true"
            width={40}
            height={40}
            style={{ objectFit: 'contain', margin: '0 6px' }}
          />
          <span style={{ flex: 1, minWidth: 0, fontWeight: 800, fontSize: 20 }}>{t('duelrank_title')}</span>
          <span aria-hidden="true" style={{ fontWeight: 800, fontSize: 26 }}>
            ›
          </span>
        </Link>

        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <span style={{ fontWeight: 800, fontSize: 22, lineHeight: '35px' }}>
            {t('duellobby_practice_with_mascots')}
          </span>
          <span style={{ fontWeight: 700, fontSize: 14, color: creamA(0.85) }}>{t('duellobby_no_gp')}</span>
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
                style={{
                  ...listRow,
                  position: 'relative',
                  height: 140,
                  borderRadius: 22,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  paddingBottom: 8,
                  animation: `rise .5s ease-out ${b.delay} both`,
                }}
              >
                <GameImage
                  src={mascotSrc(DUEL_BOTS[level].mascot)}
                  alt={name}
                  style={{ height: 76, objectFit: 'contain' }}
                />
                <span
                  aria-hidden="true"
                  style={{ fontSize: 16, lineHeight: '26px', letterSpacing: 1, color: mutedOnCream }}
                >
                  {b.stars}
                </span>
                <span style={{ fontWeight: 800, fontSize: 15, lineHeight: '18px' }}>{t(b.level)}</span>
              </Link>
            );
          })}
        </div>

        {gp && deck ? (
          <p style={{ margin: '2px 0 0', textAlign: 'center', fontWeight: 700, fontSize: 16, color: creamA(0.9) }}>
            {t('duellobby_gp_line', {
              gp: fmtNum(deck.rules.duel_win_gp),
              earned: fmtNum(gp.earned),
              cap: fmtNum(gp.cap),
            })}
          </p>
        ) : null}

        {resume ? (
          <Link
            to={resume.to}
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              minHeight: 56,
              padding: '8px 14px',
              boxSizing: 'border-box',
              borderRadius: 18,
              background: gold,
              color: forest,
              border: `3px solid ${cream}`,
              boxShadow: `0 4px 0 ${goldDeep}`,
              fontWeight: 800,
              fontSize: 16,
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 14,
                height: 14,
                flexShrink: 0,
                borderRadius: '50%',
                background: saleRed,
                border: `2px solid ${forest}`,
              }}
            />
            <span style={{ flex: 1 }}>{t(resume.key)}</span>
            <span aria-hidden="true" style={{ fontSize: 24 }}>
              ›
            </span>
          </Link>
        ) : null}
      </div>
      <div style={{ height: 16 }} />
      <TabBar active="duel" />
    </div>
  );
}
