import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { ReportNicknameRequest } from '@bcq/shared';
import { useReportName } from '@/api/leaderboard';
import { isApiError } from '@/api/client';
import { R } from '@/app/paths';
import { backButtonStyle } from '@/components/PageHeader';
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

export const rankPageStyle: CSSProperties = {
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
  overflow: 'clip',
};

export const rankChip = (on: boolean, height: number): CSSProperties => ({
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

const NAME_AND_VALUE: CSSProperties = {
  flex: 1,
  minWidth: 0,
  display: 'flex',
  alignItems: 'center',
  columnGap: 10,
};

const PODIUM = [
  { idx: 1, medal: silver, h: 64, emblemH: 84 },
  { idx: 0, medal: gold, h: 92, emblemH: 108 },
  { idx: 2, medal: bronze, h: 48, emblemH: 72 },
];

export const RANK_KEYFRAMES =
  '@keyframes lb-rise{0%{transform:translateY(20px);opacity:0}100%{transform:translateY(0);opacity:1}}' +
  `@keyframes lb-glow{0%,100%{box-shadow:0 5px 0 ${goldDeep}, 0 0 0 0 ${withAlpha(gold, 0)}}50%{box-shadow:0 5px 0 ${goldDeep}, 0 0 18px 4px ${withAlpha(gold, 0.7)}}}`;

export const HitArea = ({ y }: { y: number }) => (
  <span aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: -y, bottom: -y }} />
);

export function HistoryBackButton({ fallback }: { fallback: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <Link
      to={fallback}
      aria-label={t('common_back')}
      onClick={(e) => {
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
  );
}

export interface RankEntry {
  id: number;
  rank: number;
  name: string;
  value: string;
  podiumValue?: string;
  note?: string;
  badge?: ReactNode;
  emblem?: (size: number) => ReactNode;
  isMe: boolean;
  aria: string;
  onReport?: () => void;
}

interface RankBoardProps {
  id: string;
  podiumKey: string;
  listKey: string;
  entries: RankEntry[];
  loading: boolean;
  failed: boolean;
  emptyText: string;
  onRetry: () => void;
  emblems?: boolean;
}

export function RankBoard({
  id,
  podiumKey,
  listKey,
  entries,
  loading,
  failed,
  emptyText,
  onRetry,
  emblems = false,
}: RankBoardProps) {
  const { t } = useTranslation();
  return (
    <div id={id} style={{ display: 'contents' }}>
      <div
        style={{
          position: 'relative',
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: 8,
          alignItems: 'end',
          height: emblems ? 240 : 220,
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
        {loading
          ? PODIUM.map((p) => (
              <span
                key={p.idx}
                aria-hidden="true"
                className="bcq-skeleton"
                style={{
                  display: 'block',
                  height: (emblems ? p.emblemH : p.h) + 96,
                  borderRadius: '14px 14px 0 0',
                  background: creamA(0.6),
                }}
              />
            ))
          : null}
        {entries.length
          ? PODIUM.map((p, i) => {
              const r = entries[p.idx];
              if (!r) return <div key={`${podiumKey}-${p.idx}`} />;
              const body = (
                <>
                  {emblems ? (
                    <span style={{ display: 'block', width: 84, height: 84 }}>{r.emblem?.(84)}</span>
                  ) : (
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
                          boxShadow: r.isMe ? `0 0 0 3px ${forest}, 0 0 0 6px ${cream}` : undefined,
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
                    </>
                  )}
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
                    {r.name}
                    {r.note ? (
                      <span
                        style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}
                      >
                        {r.note}
                      </span>
                    ) : null}
                  </span>
                  <div
                    style={{
                      width: '100%',
                      height: emblems ? p.emblemH : p.h,
                      borderRadius: '14px 14px 0 0',
                      background: p.medal,
                      border: `3px solid ${cream}`,
                      borderBottom: 'none',
                      boxSizing: 'border-box',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      paddingTop: emblems ? 2 : 6,
                      fontWeight: 800,
                      fontSize: 16,
                      fontVariantNumeric: 'tabular-nums',
                      color: INK,
                      transformOrigin: 'bottom',
                      animation: `grow .7s cubic-bezier(.3, 1.4, .5, 1) ${(0.1 + i * 0.12).toFixed(2)}s both`,
                    }}
                  >
                    {emblems ? <span style={{ fontSize: 24, lineHeight: '32px' }}>{r.rank}</span> : null}
                    <span>{r.podiumValue ?? r.value}</span>
                  </div>
                </>
              );
              const col: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 };
              return r.onReport ? (
                <button
                  key={`${podiumKey}-${r.rank}-${r.id}`}
                  type="button"
                  aria-label={r.aria}
                  onClick={r.onReport}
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
                <div key={`${podiumKey}-${r.rank}-${r.id}`} style={col}>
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
        {entries.slice(3).map((r, i) => (
          <Row
            key={`${listKey}-${r.rank}-${r.id}`}
            delay={`${(0.4 + i * 0.08).toFixed(2)}s`}
            onReport={r.onReport}
            aria={r.aria}
            me={r.isMe}
            emblem={emblems}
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
            {r.emblem?.(48)}
            <span style={{ ...NAME_AND_VALUE, flexWrap: emblems ? 'wrap' : 'nowrap' }}>
              <span
                style={{
                  flex: emblems ? '1 1 auto' : 1,
                  minWidth: 0,
                  fontWeight: 800,
                  fontSize: 16,
                  textAlign: 'left',
                  overflowWrap: 'anywhere',
                }}
              >
                {r.name}
              </span>
              {r.badge}
              <span style={{ fontWeight: 800, fontSize: 17, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                {r.value}
              </span>
            </span>
          </Row>
        ))}
        {loading
          ? [0, 1, 2].map((i) => (
              <li
                key={i}
                aria-hidden="true"
                className="bcq-skeleton"
                style={{ height: emblems ? 60 : 47, borderRadius: 20, background: creamA(0.6) }}
              />
            ))
          : null}
        {!loading && !failed && !entries.length ? (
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
            {emptyText}
          </li>
        ) : null}
        {failed ? (
          <li style={{ display: 'flex', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={onRetry}
              style={{ ...secondaryButton, height: 52, padding: '0 24px', fontFamily: FONT, fontSize: 17 }}
            >
              {t('common_try_again')}
            </button>
          </li>
        ) : null}
      </ol>
    </div>
  );
}

function Row({
  children,
  delay,
  onReport,
  aria,
  me,
  emblem,
}: {
  children: ReactNode;
  delay: string;
  onReport?: () => void;
  aria: string;
  me: boolean;
  emblem: boolean;
}) {
  const inner: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: emblem ? '3px 12px' : '8px 12px',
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

interface RankMineBarProps {
  rank: string;
  name: string;
  value: string;
  note?: string;
  aria?: string;
  emblem?: ReactNode;
}

export function RankMineBar({ rank, name, value, note, aria, emblem }: RankMineBarProps) {
  return (
    <div
      style={{
        position: 'sticky',
        bottom: 0,
        zIndex: 1,
        margin: '-12px -16px -20px',
        padding: '12px 16px 20px',
        background: `linear-gradient(to top, ${forest} 60%, ${forestA(0)})`,
      }}
    >
      <div
        aria-label={aria}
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
        {emblem}
        <span style={{ ...NAME_AND_VALUE, flexWrap: 'wrap' }}>
          <span style={{ flex: '1 1 auto', fontWeight: 800, fontSize: 17, overflowWrap: 'break-word' }}>{name}</span>
          {note ? (
            <span style={{ fontWeight: 800, fontSize: 16 }}>{note}</span>
          ) : value ? (
            <span
              style={{
                fontWeight: 800,
                fontSize: emblem ? 17 : 20,
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
              }}
            >
              {value}
            </span>
          ) : null}
        </span>
      </div>
    </div>
  );
}

export function RankMineBarPlaceholder({ loading }: { loading: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={loading ? 'bcq-skeleton' : undefined}
      style={{ height: 59, borderRadius: 20, background: loading ? creamA(0.6) : undefined }}
    />
  );
}

export function ReportNameDialog({
  target,
  name,
  onClose,
}: {
  target: ReportNicknameRequest;
  name: string;
  onClose: () => void;
}) {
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
                  onClick={() => m.mutate(target)}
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
