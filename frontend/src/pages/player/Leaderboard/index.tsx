// Leaderboard (/leaderboard) — design/screens/Leaderboard.dc.html. type solo/team/school × period
// today/season/all time (04 §6) × mode easy/medium/hard (?mode=, owner 2026-12-15), GET /leaderboard (public; my row / my group when signed in). Podium for the top 3,
// rows 4–50 with the mode badge (★ easy · ★★ medium · ★★★ hard), my row pinned at the bottom.
// Tapping another player's / group's name asks to report it (POST /reports/nickname, confirm dialog; docs/07).
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { BoardKind, BoardPeriod, LeaderboardMine, LeaderboardRow, Mode } from '@bcq/shared';
import { DEFAULT_BOARD_MODE, MODES } from '@bcq/shared';
import { useLeaderboard } from '@/api/leaderboard';
import { useCurrentRun, useMe } from '@/api/onboarding';
import { R } from '@/app/paths';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { bkkShortDate } from '../Rewards/format';
import { STARS as STAR_TEXT } from '../Profile/format';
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
import { buttonGreen, forest, gold, goldPill } from '@/theme/themeA';

const TYPES: [BoardKind, string][] = [
  ['solo', 'common_solo'],
  ['team', 'common_team'],
  ['school', 'common_school'],
];
const PERIODS: [BoardPeriod, string][] = [
  ['today', 'common_today'],
  ['season', 'leaderboard_season'],
  ['all', 'leaderboard_all_time'],
];
const STARS: Record<Mode, number> = { easy: 1, medium: 2, hard: 3 };
const parseMode = (v: string | null): Mode | null => MODES.find((m) => m === v) ?? null;

function useBoardMode(): [Mode | null, (m: Mode) => void] {
  const [qs, setQs] = useSearchParams();
  const fromUrl = parseMode(qs.get('mode'));
  const me = useMe();
  const signedIn = !!me.data;
  const current = useCurrentRun(!fromUrl && signedIn);
  const fallback = me.isPending
    ? null
    : !signedIn
      ? DEFAULT_BOARD_MODE
      : current.isPending
        ? null
        : (current.data?.run?.mode ?? DEFAULT_BOARD_MODE);
  const set = (m: Mode) =>
    setQs(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('mode', m);
        return next;
      },
      { replace: true },
    );
  return [fromUrl ?? fallback, set];
}

export default function Leaderboard() {
  const { t } = useTranslation();
  const lang = currentLang();
  const [kind, setKind] = useState<BoardKind>('solo');
  const [period, setPeriod] = useState<BoardPeriod>('today');
  const [mode, setMode] = useBoardMode();
  const [report, setReport] = useState<LeaderboardRow | null>(null);
  const q = useLeaderboard(kind, period, mode);
  const data = q.data;
  const rows = data?.rows ?? [];

  const nameOf = (r: { name: string | null; date: string | null }) =>
    r.date
      ? t('leaderboard_name_date', { name: r.name, date: bkkShortDate(`${r.date}T12:00:00+07:00`, lang) })
      : (r.name ?? '');
  const canReport = (r: LeaderboardRow) => !r.is_me && (r.user_id != null || r.group_id != null);
  const rowAria = (r: LeaderboardRow) =>
    t('leaderboard_row_aria', { rank: r.rank, name: nameOf(r), score: fmtNum(r.score, lang) });

  const loading = !data && !q.error;

  const entries: RankEntry[] = rows.map((r) => ({
    id: r.user_id ?? r.group_id ?? 0,
    rank: r.rank,
    name: nameOf(r),
    value: fmtNum(r.score, lang),
    note: t(`common_${r.mode}`),
    badge: (
      <span role="img" aria-label={t(`common_${r.mode}`)} style={{ fontSize: 14, color: buttonGreen }}>
        {'★'.repeat(STARS[r.mode])}
      </span>
    ),
    isMe: r.is_me,
    aria: rowAria(r),
    onReport: canReport(r) ? () => setReport(r) : undefined,
  }));

  return (
    <div lang={LANG_TAG[lang]} style={rankPageStyle}>
      <style>{RANK_KEYFRAMES}</style>
      <div style={PAGE_HEADER_ROW}>
        <HistoryBackButton fallback={R.MapScreen} />
        <h1 style={PAGE_TITLE}>{t('common_ranks')}</h1>
        <Link
          to={R.DuelRanking}
          aria-label={t('duelrank_title')}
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
          {t('duelrank_link')}
        </Link>
      </div>

      <div
        role="tablist"
        aria-label={t('leaderboard_type')}
        style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}
      >
        {TYPES.map(([id, key]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={kind === id}
            aria-controls="leaderboard-board"
            onClick={() => setKind(id)}
            style={rankChip(kind === id, 48)}
          >
            <HitArea y={0} />
            {t(key)}
          </button>
        ))}
      </div>

      <div
        role="tablist"
        aria-label={t('leaderboard_period')}
        style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}
      >
        {PERIODS.map(([id, key]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={period === id}
            aria-controls="leaderboard-board"
            onClick={() => setPeriod(id)}
            style={{ ...rankChip(period === id, 44), fontSize: 15 }}
          >
            <HitArea y={2} />
            {t(key)}
          </button>
        ))}
      </div>

      <div
        role="tablist"
        aria-label={t('mode_difficulty')}
        style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}
      >
        {MODES.map((id) => {
          const on = mode === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls="leaderboard-board"
              onClick={() => setMode(id)}
              style={{
                ...rankChip(on, 44),
                fontSize: 15,
                lineHeight: 1.6,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                whiteSpace: 'nowrap',
              }}
            >
              <HitArea y={2} />
              <span aria-hidden="true" style={{ fontSize: 13, color: on ? gold : buttonGreen }}>
                {STAR_TEXT[id]}
              </span>
              {t(`common_${id}`)}
            </button>
          );
        })}
      </div>

      <RankBoard
        id="leaderboard-board"
        podiumKey={kind}
        listKey={`${kind}-${period}-${mode}`}
        entries={entries}
        loading={loading}
        failed={!!q.error && !data}
        emptyText={t('leaderboard_empty')}
        onRetry={() => void q.refetch()}
      />

      {data ? <MineBar kind={kind} mine={data.mine} nameOf={nameOf} /> : <RankMineBarPlaceholder loading={loading} />}

      {report ? (
        <ReportNameDialog
          target={report.user_id != null ? { user_id: report.user_id } : { group_id: report.group_id! }}
          name={nameOf(report)}
          onClose={() => setReport(null)}
        />
      ) : null}
    </div>
  );
}

function MineBar({
  kind,
  mine,
  nameOf,
}: {
  kind: BoardKind;
  mine: LeaderboardMine | null;
  nameOf: (r: { name: string | null; date: string | null }) => string;
}) {
  const { t } = useTranslation();
  const lang = currentLang();
  const state = mine?.state ?? 'not_played';
  const rank = mine?.rank != null ? t('leaderboard_rank_n', { n: mine.rank }) : '–';
  const name =
    state === 'not_played' || !mine
      ? t('leaderboard_not_played_yet')
      : kind === 'solo'
        ? t('leaderboard_you')
        : nameOf(mine);
  const score = state === 'ranked' && mine?.score != null ? fmtNum(mine.score, lang) : '';
  return (
    <RankMineBar
      rank={rank}
      name={name}
      value={score}
      note={state === 'under_review' ? t('leaderboard_under_review') : undefined}
      aria={state === 'ranked' ? t('leaderboard_mine_aria', { rank: mine?.rank, name, score }) : undefined}
    />
  );
}
