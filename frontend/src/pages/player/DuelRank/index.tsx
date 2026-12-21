import { Navigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { DUEL_TIERS, type DuelRankResponse } from '@bcq/shared';
import { useDuelRank } from '@/api/leaderboard';
import { R } from '@/app/paths';
import { DUEL_TIER_NAME, DuelTierIcon } from '@/components/DuelTierIcon';
import { PAGE_HEADER_ROW, PAGE_TITLE } from '@/components/PageHeader';
import { HistoryBackButton, rankPageStyle } from '@/components/RankBoard';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { cream, creamA, forest, gold, lime, secondaryButton } from '@/theme/themeA';
import { routeForError } from '../Station/errors';

export default function DuelRank() {
  const { t } = useTranslation();
  const lang = currentLang();
  const q = useDuelRank();
  const err = routeForError(q.error);
  if (err && err !== R.ErrOffline) return <Navigate to={err} replace />;

  return (
    <div lang={LANG_TAG[lang]} style={rankPageStyle}>
      <div style={PAGE_HEADER_ROW}>
        <HistoryBackButton fallback={R.DuelLobby} />
        <h1 style={PAGE_TITLE}>{t('duelrank_mine_title')}</h1>
      </div>
      {q.data ? (
        <MyTier rank={q.data} />
      ) : q.error ? (
        <button
          type="button"
          onClick={() => void q.refetch()}
          style={{
            ...secondaryButton,
            alignSelf: 'center',
            height: 52,
            marginTop: 40,
            padding: '0 24px',
            fontFamily: 'inherit',
            fontSize: 17,
          }}
        >
          {t('common_try_again')}
        </button>
      ) : (
        <>
          <div
            aria-hidden="true"
            className="bcq-skeleton"
            style={{ height: 356, borderRadius: 20, background: creamA(0.14) }}
          />
          <div
            aria-hidden="true"
            className="bcq-skeleton"
            style={{ height: 304, borderRadius: 20, background: creamA(0.14) }}
          />
        </>
      )}
    </div>
  );
}

function MyTier({ rank }: { rank: DuelRankResponse }) {
  const { t } = useTranslation();
  const lang = currentLang();
  const goal = rank.next?.wins ?? rank.tiers.at(-1)?.wins ?? 1;
  const done = Math.min(rank.wins, goal);
  const reached = rank.tier ? DUEL_TIERS.indexOf(rank.tier) : -1;
  const progress = rank.next
    ? t('duelrank_to_next', { left: fmtNum(rank.next.left, lang), tier: t(DUEL_TIER_NAME[rank.next.tier]) })
    : t('duelrank_top');

  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
        <DuelTierIcon tier={rank.tier ?? 'seed'} size={208} locked={!rank.tier} />
        <h2 style={{ margin: 0, fontWeight: 800, fontSize: 32, lineHeight: 1.6 }}>
          {t(rank.tier ? DUEL_TIER_NAME[rank.tier] : 'duelrank_no_tier')}
        </h2>
        <p style={{ margin: 0, fontWeight: 700, fontSize: 18, lineHeight: 1.6 }}>
          {t('duelrank_season_wins', { wins: fmtNum(rank.wins, lang) })}
        </p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div
          role="progressbar"
          aria-label={progress}
          aria-valuemin={0}
          aria-valuenow={done}
          aria-valuemax={goal}
          style={{
            height: 20,
            boxSizing: 'border-box',
            borderRadius: 999,
            border: `3px solid ${gold}`,
            background: forest,
            overflow: 'hidden',
          }}
        >
          <div style={{ width: `${(done / goal) * 100}%`, height: '100%', background: lime }} />
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            gap: 12,
            fontWeight: 700,
            fontSize: 16,
            lineHeight: 1.6,
          }}
        >
          <span>{progress}</span>
          <span style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
            {fmtNum(rank.wins, lang)} / {fmtNum(goal, lang)}
          </span>
        </div>
      </div>

      <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {rank.tiers.map((s, i) => (
          <li
            key={s.tier}
            aria-current={i === reached ? 'step' : undefined}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              minHeight: 60,
              borderTop: i ? `1px solid ${creamA(0.2)}` : undefined,
              fontWeight: 700,
              fontSize: 16,
              lineHeight: 1.6,
            }}
          >
            <DuelTierIcon tier={s.tier} size={52} locked={i > reached} />
            <span style={{ flex: 1, minWidth: 0 }}>{t(DUEL_TIER_NAME[s.tier])}</span>
            <span style={{ color: i === reached ? gold : cream, fontVariantNumeric: 'tabular-nums' }}>
              {i < reached
                ? t('duelrank_step_done')
                : i === reached
                  ? t('duelrank_step_now')
                  : t('duelrank_step_wins', { wins: fmtNum(s.wins, lang) })}
            </span>
          </li>
        ))}
      </ol>

      <p
        style={{
          margin: 0,
          textAlign: 'center',
          whiteSpace: 'pre-line',
          fontWeight: 700,
          fontSize: 16,
          lineHeight: 1.6,
          color: creamA(0.9),
        }}
      >
        {t('duelrank_tier_note')}
      </p>
    </>
  );
}
