// Leaderboard (/leaderboard) — design/screens/Leaderboard.dc.html. type solo/team/school × period
// today/season/all time (04 §6) × mode easy/medium/hard (?mode=, owner 2026-12-15), GET /leaderboard (public; my row / my group when signed in). Podium for the top 3,
// rows 4–50 with the mode badge (★ easy · ★★ medium · ★★★ hard), my row pinned at the bottom.
// Tapping another player's / group's name asks to report it (POST /reports/nickname, confirm dialog; docs/07).
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { BoardKind, BoardPeriod, LeaderboardMine, LeaderboardRow, Mode } from '@bcq/shared';
import { DEFAULT_BOARD_MODE, MODES } from '@bcq/shared';
import { useLeaderboard, useReportName } from '@/api/leaderboard';
import { useCurrentRun, useMe } from '@/api/onboarding';
import { isApiError } from '@/api/client';
import { R } from '@/app/paths';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { bkkShortDate } from '../Rewards/format';
import { STARS as STAR_TEXT } from '../Profile/format';
import { PAGE_HEADER_ROW, PAGE_TITLE, backButtonStyle } from '@/components/PageHeader';
import {
  bronze,
  buttonGreen,
  cream,
  creamA,
  dangerButton,
  forest,
  forestA,
  forestGround,
  gold,
  goldDeep,
  goldRim,
  goldRimInner,
  listRow,
  secondaryButton,
  silver,
  withAlpha,
} from '@/theme/themeA';

const INK = forest;
const FONT = "Prompt, 'Noto Sans SC'";
const CHIP_R = 14;

const chip = (on: boolean, height: number): CSSProperties => ({
  position: 'relative',
  height,
  minWidth: 0,
  borderRadius: CHIP_R,
  border: `3px solid ${gold}`,
  background: on ? buttonGreen : cream,
  color: on ? cream : INK,
  boxShadow: `0 3px 0 ${goldDeep}`,
  boxSizing: 'border-box',
  fontFamily: FONT,
  fontWeight: 800,
  fontSize: 16,
  cursor: 'pointer',
});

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
// podium columns left → right: 2nd, 1st, 3rd
const PODIUM = [
  { idx: 1, medal: silver, h: 64 },
  { idx: 0, medal: gold, h: 92 },
  { idx: 2, medal: bronze, h: 48 },
];

// the design's own rise / glow (the shared keyframes.css versions belong to other screens)
const KEYFRAMES =
  '@keyframes lb-rise{0%{transform:translateY(20px);opacity:0}100%{transform:translateY(0);opacity:1}}' +
  `@keyframes lb-glow{0%,100%{box-shadow:0 5px 0 ${goldDeep}, 0 0 0 0 ${withAlpha(gold, 0)}}50%{box-shadow:0 5px 0 ${goldDeep}, 0 0 18px 4px ${withAlpha(gold, 0.7)}}}`;

/** Invisible strip that grows a short control's touch area to ≥ 48 px without changing how it looks. */
const HitArea = ({ y }: { y: number }) => (
  <span aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: -y, bottom: -y }} />
);

export default function Leaderboard() {
  const { t } = useTranslation();
  const lang = currentLang();
  const navigate = useNavigate();
  const location = useLocation();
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

  const podiumSkeleton = !data && !q.error;

  return (
    <div
      lang={LANG_TAG[lang]}
      style={{
        width: '100%',
        maxWidth: 480,
        margin: '0 auto',
        minHeight: '100dvh',
        boxSizing: 'border-box',
        ...forestGround,
        fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
        color: cream,
        display: 'flex',
        flexDirection: 'column',
        padding: '16px 16px 20px',
        gap: 14,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <style>{KEYFRAMES}</style>
      <div style={PAGE_HEADER_ROW}>
        <Link
          to={R.MapScreen}
          aria-label={t('common_back')}
          onClick={(e) => {
            // came from inside the app (Main, MapScreen, RunComplete): go back there
            if (location.key !== 'default') {
              e.preventDefault();
              navigate(-1);
            }
          }}
          style={backButtonStyle}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
        <h1 style={PAGE_TITLE}>{t('common_ranks')}</h1>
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
            style={chip(kind === id, 48)}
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
            style={{ ...chip(period === id, 44), fontSize: 15 }}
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
                ...chip(on, 44),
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

      <div id="leaderboard-board" style={{ display: 'contents' }}>
        <div
          style={{
            position: 'relative',
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 8,
            alignItems: 'end',
            height: 220,
          }}
        >
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 30,
              top: 6,
              fontSize: 20,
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
              right: 34,
              top: 30,
              fontSize: 16,
              color: cream,
              animation: 'twinkle 1.9s ease-in-out .5s infinite',
            }}
          >
            ✦
          </span>
          {podiumSkeleton
            ? PODIUM.map((p) => (
                <span
                  key={p.idx}
                  aria-hidden="true"
                  className="bcq-skeleton"
                  style={{ display: 'block', height: p.h + 96, borderRadius: '14px 14px 0 0', background: creamA(0.6) }}
                />
              ))
            : null}
          {rows.length
            ? PODIUM.map((p, i) => {
                const r = rows[p.idx];
                if (!r) return <div key={`${kind}-${p.idx}`} />;
                const body = (
                  <>
                    <svg
                      width="34"
                      height="26"
                      viewBox="0 0 34 26"
                      aria-hidden="true"
                      style={{ opacity: p.idx === 0 ? 1 : 0, animation: 'crown 1.6s ease-in-out infinite' }}
                    >
                      <path
                        d="M3 22 1 6l9 7 7-11 7 11 9-7-2 16z"
                        fill={gold}
                        stroke={cream}
                        strokeWidth="2.5"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span
                      style={{
                        width: 54,
                        height: 54,
                        borderRadius: '50%',
                        background: p.medal,
                        border: `3px solid ${cream}`,
                        boxSizing: 'border-box',
                        boxShadow: r.is_me ? `0 0 0 3px ${forest}, 0 0 0 6px ${cream}` : undefined,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: 22,
                        color: INK,
                      }}
                    >
                      {r.rank}
                    </span>
                    <span
                      style={{
                        fontWeight: 700,
                        fontSize: 13,
                        textAlign: 'center',
                        lineHeight: 1.3,
                        maxWidth: '100%',
                        overflowWrap: 'anywhere',
                        color: cream,
                      }}
                    >
                      {nameOf(r)}
                      <span
                        style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}
                      >
                        {t(`common_${r.mode}`)}
                      </span>
                    </span>
                    <div
                      style={{
                        width: '100%',
                        height: p.h,
                        borderRadius: '14px 14px 0 0',
                        background: p.medal,
                        border: `3px solid ${cream}`,
                        borderBottom: 'none',
                        boxSizing: 'border-box',
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'center',
                        paddingTop: 6,
                        fontWeight: 800,
                        fontSize: 16,
                        fontVariantNumeric: 'tabular-nums',
                        color: INK,
                        transformOrigin: 'bottom',
                        animation: `grow .7s cubic-bezier(.3, 1.4, .5, 1) ${(0.1 + i * 0.12).toFixed(2)}s both`,
                      }}
                    >
                      {fmtNum(r.score, lang)}
                    </div>
                  </>
                );
                const col: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 };
                return canReport(r) ? (
                  <button
                    key={`${kind}-${r.rank}-${r.user_id ?? r.group_id}`}
                    type="button"
                    aria-label={rowAria(r)}
                    onClick={() => setReport(r)}
                    style={{
                      ...col,
                      width: '100%',
                      margin: 0,
                      padding: 0,
                      border: 'none',
                      background: 'transparent',
                      color: 'inherit',
                      fontFamily: 'inherit',
                      cursor: 'pointer',
                    }}
                  >
                    {body}
                  </button>
                ) : (
                  <div key={`${kind}-${r.rank}-${r.user_id ?? r.group_id}`} style={col}>
                    {body}
                  </div>
                );
              })
            : null}
        </div>

        <ol
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            flex: 1,
          }}
        >
          {rows.slice(3).map((r, i) => (
            <Row
              key={`${kind}-${period}-${mode}-${r.rank}-${r.user_id ?? r.group_id}`}
              delay={`${(0.4 + i * 0.08).toFixed(2)}s`}
              onReport={canReport(r) ? () => setReport(r) : undefined}
              aria={rowAria(r)}
              me={r.is_me}
            >
              <span
                style={{
                  width: 30,
                  fontWeight: 800,
                  fontSize: 18,
                  textAlign: 'center',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {r.rank}
              </span>
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontWeight: 800,
                  fontSize: 16,
                  textAlign: 'left',
                  overflowWrap: 'anywhere',
                }}
              >
                {nameOf(r)}
              </span>
              <span role="img" aria-label={t(`common_${r.mode}`)} style={{ fontSize: 14, color: buttonGreen }}>
                {'★'.repeat(STARS[r.mode])}
              </span>
              <span style={{ fontWeight: 800, fontSize: 17, fontVariantNumeric: 'tabular-nums' }}>
                {fmtNum(r.score, lang)}
              </span>
            </Row>
          ))}
          {podiumSkeleton
            ? [0, 1, 2].map((i) => (
                <li
                  key={i}
                  aria-hidden="true"
                  className="bcq-skeleton"
                  style={{ height: 47, borderRadius: 20, background: creamA(0.6) }}
                />
              ))
            : null}
          {data && !rows.length ? (
            <li
              style={{
                margin: '12px 0',
                textAlign: 'center',
                fontWeight: 700,
                fontSize: 16,
                lineHeight: 1.6,
                color: cream,
              }}
            >
              {t('leaderboard_empty')}
            </li>
          ) : null}
          {q.error && !data ? (
            <li style={{ display: 'flex', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => q.refetch()}
                style={{ ...secondaryButton, height: 52, padding: '0 24px', fontFamily: FONT, fontSize: 17 }}
              >
                {t('common_try_again')}
              </button>
            </li>
          ) : null}
        </ol>
      </div>

      {data ? (
        <MineBar kind={kind} mine={data.mine} nameOf={nameOf} />
      ) : (
        <div
          aria-hidden="true"
          className={podiumSkeleton ? 'bcq-skeleton' : undefined}
          style={{ height: 59, borderRadius: 20, background: podiumSkeleton ? creamA(0.6) : undefined }}
        />
      )}

      {report ? <ReportDialog row={report} name={nameOf(report)} onClose={() => setReport(null)} /> : null}
    </div>
  );
}

function Row({
  children,
  delay,
  onReport,
  aria,
  me,
}: {
  children: ReactNode;
  delay: string;
  onReport?: () => void;
  aria: string;
  me: boolean;
}) {
  // fixed line height: the row box keeps the design height (41 px) with Prompt too
  const inner: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '8px 12px',
    lineHeight: '25px',
  };
  return (
    <li
      aria-current={me ? 'true' : undefined}
      style={{
        ...listRow,
        background: me ? gold : cream,
        boxShadow: me ? `0 3px 0 ${goldDeep}, 0 0 0 3px ${cream}` : listRow.boxShadow,
        animation: `lb-rise .4s ease-out ${delay} both`,
      }}
    >
      {onReport ? (
        <button
          type="button"
          aria-label={aria}
          onClick={onReport}
          style={{
            ...inner,
            position: 'relative',
            width: '100%',
            boxSizing: 'border-box',
            margin: 0,
            border: 'none',
            borderRadius: 17,
            background: 'transparent',
            color: 'inherit',
            fontFamily: 'inherit',
            cursor: 'pointer',
          }}
        >
          <HitArea y={4} />
          {children}
        </button>
      ) : (
        <div style={inner}>{children}</div>
      )}
    </li>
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
    <div
      aria-label={state === 'ranked' ? t('leaderboard_mine_aria', { rank: mine?.rank, name, score }) : undefined}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        background: gold,
        color: INK,
        border: `3px solid ${cream}`,
        boxShadow: `0 5px 0 ${goldDeep}`,
        borderRadius: 20,
        padding: '10px 14px',
        lineHeight: '27px',
        animation: 'lb-glow 2s ease-in-out infinite',
      }}
    >
      <span style={{ fontWeight: 800, fontSize: 22, width: 52, fontVariantNumeric: 'tabular-nums' }}>{rank}</span>
      <span style={{ flex: 1, minWidth: 0, fontWeight: 800, fontSize: 17, overflowWrap: 'anywhere' }}>{name}</span>
      {state === 'under_review' ? (
        <span style={{ fontWeight: 800, fontSize: 16 }}>{t('leaderboard_under_review')}</span>
      ) : (
        <span style={{ fontWeight: 800, fontSize: 20, fontVariantNumeric: 'tabular-nums' }}>{score}</span>
      )}
    </div>
  );
}

function ReportDialog({ row, name, onClose }: { row: LeaderboardRow; name: string; onClose: () => void }) {
  const { t } = useTranslation();
  const m = useReportName();
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const needLogin = isApiError(m.error) && (m.error.status === 401 || m.error.code === 'NO_SESSION');
  const msg = m.isSuccess
    ? t('leaderboard_report_done')
    : needLogin
      ? t('leaderboard_report_login')
      : isApiError(m.error, 'REPORT_SELF')
        ? t('leaderboard_report_self')
        : m.error
          ? t('leaderboard_report_failed')
          : t('leaderboard_report_q', { name });
  const btn = (primary: boolean): CSSProperties => ({
    ...(primary ? dangerButton : secondaryButton),
    flex: 1,
    fontFamily: FONT,
    fontSize: 18,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    textDecoration: 'none',
  });
  const done = m.isSuccess || needLogin || isApiError(m.error, 'REPORT_SELF');

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="lb-report-h"
      aria-describedby="lb-report-p"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: forestA(0.72),
        padding: 20,
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        style={{
          ...goldRim(28),
          width: '100%',
          maxWidth: 440,
          fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
          animation: 'pop .35s cubic-bezier(.3,1.6,.5,1) both',
        }}
      >
        <div
          style={{
            ...goldRimInner(28),
            background: cream,
            color: INK,
            padding: '22px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <h2 id="lb-report-h" style={{ margin: 0, fontWeight: 800, fontSize: 24, textAlign: 'center' }}>
            {t('leaderboard_report_title')}
          </h2>
          <p
            id="lb-report-p"
            role={m.isSuccess || m.error ? 'status' : undefined}
            style={{
              margin: 0,
              fontWeight: 700,
              fontSize: 17,
              lineHeight: 1.5,
              textAlign: 'center',
              overflowWrap: 'anywhere',
            }}
          >
            {msg}
          </p>
          <div style={{ display: 'flex', gap: 10 }}>
            {done ? (
              <>
                {needLogin ? (
                  <Link to={R.Login} style={btn(false)}>
                    {t('leaderboard_login')}
                  </Link>
                ) : null}
                <button ref={first} type="button" onClick={onClose} style={btn(false)}>
                  {t('leaderboard_close')}
                </button>
              </>
            ) : (
              <>
                <button ref={first} type="button" onClick={onClose} style={btn(false)}>
                  {t('common_cancel')}
                </button>
                <button
                  type="button"
                  disabled={m.isPending}
                  onClick={() => m.mutate(row.user_id != null ? { user_id: row.user_id } : { group_id: row.group_id! })}
                  style={{ ...btn(true), opacity: m.isPending ? 0.6 : 1 }}
                >
                  {t('leaderboard_report_send')}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
