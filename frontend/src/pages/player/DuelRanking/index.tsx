import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { DUEL_BOARD_PAIR_WINS_PER_DAY, type DuelBoardMine, type DuelBoardPeriod, type DuelBoardRow } from '@bcq/shared';
import { useDuelBoard } from '@/api/leaderboard';
import { R } from '@/app/paths';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { DUEL_TIER_NAME, DuelTierIcon } from '@/components/DuelTierIcon';
import { PAGE_HEADER_ROW, PAGE_TITLE } from '@/components/PageHeader';
import {
  HistoryBackButton,
  HitArea,
  RANK_KEYFRAMES,
  RankBoard,
  RankMineBar,
  RankMineBarPlaceholder,
  ReportNameDialog,
  rankChip,
  rankPageStyle,
  type RankEntry,
} from '@/components/RankBoard';
import { creamA } from '@/theme/themeA';

const PERIODS: [DuelBoardPeriod, string][] = [
  ['season', 'leaderboard_season'],
  ['all', 'leaderboard_all_time'],
];

function useBoardPeriod(): [DuelBoardPeriod, (p: DuelBoardPeriod) => void] {
  const [qs, setQs] = useSearchParams();
  const set = (p: DuelBoardPeriod) =>
    setQs(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('period', p);
        return next;
      },
      { replace: true },
    );
  return [qs.get('period') === 'all' ? 'all' : 'season', set];
}

export default function DuelRanking() {
  const { t } = useTranslation();
  const lang = currentLang();
  const [period, setPeriod] = useBoardPeriod();
  const [report, setReport] = useState<DuelBoardRow | null>(null);
  const q = useDuelBoard(period);
  const data = q.data;
  const loading = !data && !q.error;

  const entries: RankEntry[] = (data?.rows ?? []).map((r) => ({
    id: r.user_id,
    rank: r.rank,
    name: r.name,
    value: t('duelrank_record', { wins: fmtNum(r.wins, lang), losses: fmtNum(r.losses, lang) }),
    podiumValue: t('duelrank_wins', { wins: fmtNum(r.wins, lang) }),
    isMe: r.is_me,
    emblem: (size) => <DuelTierIcon tier={r.tier} size={size} />,
    aria: r.tier
      ? t('duelrank_row_tier_aria', {
          rank: r.rank,
          name: r.name,
          wins: r.wins,
          losses: r.losses,
          tier: t(DUEL_TIER_NAME[r.tier]),
        })
      : t('duelrank_row_aria', { rank: r.rank, name: r.name, wins: r.wins, losses: r.losses }),
    onReport: r.is_me ? undefined : () => setReport(r),
  }));

  return (
    <div lang={LANG_TAG[lang]} style={rankPageStyle}>
      <style>{RANK_KEYFRAMES}</style>
      <div style={PAGE_HEADER_ROW}>
        <HistoryBackButton fallback={R.DuelLobby} />
        <h1 style={PAGE_TITLE}>{t('duelrank_title')}</h1>
      </div>

      <div
        role="tablist"
        aria-label={t('leaderboard_period')}
        style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}
      >
        {PERIODS.map(([id, key]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={period === id}
            aria-controls="duel-board"
            onClick={() => setPeriod(id)}
            style={rankChip(period === id, 48)}
          >
            <HitArea y={0} />
            {t(key)}
          </button>
        ))}
      </div>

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
        {t('duelrank_rule', { max: DUEL_BOARD_PAIR_WINS_PER_DAY })}
      </p>

      <RankBoard
        id="duel-board"
        podiumKey="duel"
        listKey={period}
        entries={entries}
        loading={loading}
        failed={!!q.error && !data}
        emptyText={t('duelrank_empty')}
        onRetry={() => void q.refetch()}
        emblems
      />

      {data ? <MyDuelRank mine={data.mine} /> : <RankMineBarPlaceholder loading={loading} />}

      {report ? (
        <ReportNameDialog target={{ user_id: report.user_id }} name={report.name} onClose={() => setReport(null)} />
      ) : null}
    </div>
  );
}

function MyDuelRank({ mine }: { mine: DuelBoardMine | null }) {
  const { t } = useTranslation();
  const lang = currentLang();
  if (!mine || mine.state === 'no_wins') return <RankMineBar rank="–" name={t('duelrank_no_wins')} value="" />;
  const record = t('duelrank_record', { wins: fmtNum(mine.wins, lang), losses: fmtNum(mine.losses, lang) });
  return (
    <RankMineBar
      rank={mine.rank != null ? t('leaderboard_rank_n', { n: mine.rank }) : '–'}
      name={t('leaderboard_you')}
      value={record}
      emblem={mine.tier ? <DuelTierIcon tier={mine.tier} size={44} style={{ margin: '-9px 0' }} /> : undefined}
      note={mine.state === 'under_review' ? t('leaderboard_under_review') : undefined}
    />
  );
}
