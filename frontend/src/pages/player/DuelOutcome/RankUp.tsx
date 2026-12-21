import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useDuelRankUp } from '@/api/leaderboard';
import { R } from '@/app/paths';
import { DUEL_TIER_NAME, DuelTierIcon } from '@/components/DuelTierIcon';
import { currentLang, fmtNum } from '@/i18n';
import { cream, forest, forestGround, gold, primaryButton, secondaryButton } from '@/theme/themeA';
import { FONT, Rays } from '../DuelMatch/ui';

const seenKey = (matchId: number) => `bcq.rankup.${matchId}`;

function wasSeen(matchId: number): boolean {
  try {
    return sessionStorage.getItem(seenKey(matchId)) != null;
  } catch {
    return false;
  }
}

function markSeen(matchId: number) {
  try {
    sessionStorage.setItem(seenKey(matchId), '1');
  } catch {
    return;
  }
}

export function RankUp({ matchId }: { matchId: number }) {
  const { t } = useTranslation();
  const lang = currentLang();
  const [closed, setClosed] = useState(() => wasSeen(matchId));
  const first = useRef<HTMLButtonElement>(null);
  const { data } = useDuelRankUp(closed ? null : matchId);
  const tier = closed ? null : (data?.promoted_to ?? null);

  const close = useCallback(() => {
    markSeen(matchId);
    setClosed(true);
  }, [matchId]);

  useEffect(() => {
    if (!tier) return;
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tier, close]);

  if (!tier) return null;
  const wins = data?.tiers.find((s) => s.tier === tier)?.wins ?? 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rank-up-name"
      style={{ position: 'fixed', inset: 0, zIndex: 50, background: forest, color: cream, fontFamily: FONT }}
    >
      <div
        style={{
          position: 'relative',
          boxSizing: 'border-box',
          maxWidth: 480,
          height: '100%',
          margin: '0 auto',
          padding: '16px 16px 24px',
          ...forestGround,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          overflow: 'hidden auto',
        }}
      >
        <Rays top={300} alpha={0.3} />
        <div
          style={{
            position: 'relative',
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            lineHeight: 1.6,
          }}
        >
          <p style={{ margin: 0, fontWeight: 800, fontSize: 24, color: gold }}>
            {t(tier === 'seed' ? 'duelrank_up_first' : 'duelrank_up')}
          </p>
          <DuelTierIcon
            tier={tier}
            size={300}
            style={{ maxWidth: '100%', animation: 'pop .6s cubic-bezier(.3, 1.6, .5, 1) both' }}
          />
          <h2 id="rank-up-name" style={{ margin: 0, fontWeight: 800, fontSize: 40 }}>
            {t(DUEL_TIER_NAME[tier])}
          </h2>
          <p style={{ margin: 0, fontWeight: 700, fontSize: 18 }}>
            {t('duelrank_up_wins', { wins: fmtNum(wins, lang) })}
          </p>
        </div>
        <button
          ref={first}
          type="button"
          onClick={close}
          style={{ ...primaryButton, position: 'relative', flexShrink: 0, fontFamily: 'inherit', fontSize: 20 }}
        >
          {t('duelrank_up_see_result')}
        </button>
        <Link
          to={R.DuelRanking}
          onClick={() => markSeen(matchId)}
          style={{
            ...secondaryButton,
            position: 'relative',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 18,
            textDecoration: 'none',
          }}
        >
          {t('duelrank_up_see_ranks')}
        </Link>
      </div>
    </div>
  );
}
