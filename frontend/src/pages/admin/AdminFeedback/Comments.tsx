import { useRef } from 'react';
import type { AdminFeedbackComment, FeedbackSort } from '@bcq/shared';
import { useFeedbackComments } from '@/api/adminFeedback';
import { useSessionExpired } from '../_shared/AdminShell';
import Choice from '../_shared/Choice';
import { C, GAME_TH, NUM, RADIUS, T, W } from '../_shared/ui';
import { Button, EmptyState, LoadError, Pager, Panel, Skeleton, Stars, type DateRange } from '../_shared/kit';
import { bkkDateTime } from '../AdminFinance/format';
import { gamePicture } from './gamePicture';
import { SHOWS, firstLetter, type FeedbackView, type Show } from './view';
import StarMark from './StarMark';
import './feedback.css';

const SORTS: { value: FeedbackSort; label: string }[] = [
  { value: 'new', label: 'ล่าสุดก่อน' },
  { value: 'low', label: 'ดาวน้อยก่อน' },
];
const PER_PAGE = 10;

export interface CommentsProps {
  range: DateRange;
  view: FeedbackView;
  nobody: boolean;
  onView: (patch: Partial<FeedbackView>) => void;
}

const starsOf = (show: Show): number | null => (show === 'all' || show === 'text' ? null : Number(show));

export default function Comments({ range, view, nobody, onView }: CommentsProps) {
  const { show, sort, page } = view;
  const top = useRef<HTMLDivElement>(null);
  const q = useFeedbackComments({ range, stars: starsOf(show), textOnly: show === 'text', sort, page });
  useSessionExpired(q.error);
  const turn = (to: number) => {
    onView({ page: to });
    top.current?.scrollIntoView?.({ block: 'start' });
  };
  return (
    <Panel label="ความเห็น">
      <div ref={top} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, scrollMarginTop: 28 }}>
        <div
          role="group"
          aria-label="เลือกดูความเห็น"
          data-tour="stars"
          style={{ display: 'flex', flexWrap: 'wrap', gap: 8, minWidth: 0 }}
        >
          {SHOWS.map((s) => (
            <Chip key={s} show={s} on={s === show} onClick={() => onView({ show: s, page: 1 })} />
          ))}
        </div>
        <Choice<FeedbackSort>
          label="เรียงตาม"
          value={sort}
          options={SORTS}
          onChange={(next) => onView({ sort: next, page: 1 })}
          style={{ width: 184, marginLeft: 'auto' }}
        />
      </div>
      {q.isError ? (
        <LoadError error={q.error} onRetry={() => void q.refetch()} retrying={q.isFetching} />
      ) : !q.data ? (
        <Loading />
      ) : q.data.rows.length === 0 ? (
        <Nothing show={nobody ? 'all' : show} onAll={() => onView({ show: 'all', page: 1 })} />
      ) : (
        <>
          <ul style={{ listStyle: 'none', margin: '-8px 0 0', padding: 0 }}>
            {q.data.rows.map((r, i) => (
              <Row key={r.run_id} r={r} first={i === 0} />
            ))}
          </ul>
          <Pager
            page={q.data.page}
            pages={Math.ceil(q.data.total / q.data.per_page)}
            onPage={turn}
            total={q.data.total}
            perPage={q.data.per_page}
            unit="ความเห็น"
          />
        </>
      )}
      <div style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>เก็บความเห็นไว้ 180 วันแล้วลบเอง</div>
    </Panel>
  );
}

interface ChipProps {
  show: Show;
  on: boolean;
  onClick: () => void;
}

function Chip({ show, on, onClick }: ChipProps) {
  const stars = starsOf(show);
  return (
    <button
      type="button"
      className="feedback-chip"
      aria-pressed={on}
      aria-label={stars ? `${stars} ดาว` : undefined}
      onClick={onClick}
      style={{
        ...NUM,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        height: 44,
        padding: '0 18px',
        boxSizing: 'border-box',
        border: `1px solid ${on ? C.green : C.field}`,
        borderRadius: RADIUS.pill,
        background: on ? C.green : C.white,
        color: on ? C.white : C.label,
        fontSize: T.md,
        lineHeight: 1.6,
        whiteSpace: 'nowrap',
        cursor: 'pointer',
        transition: 'background-color 150ms, color 150ms',
      }}
    >
      {stars ?? (show === 'all' ? 'ทั้งหมด' : 'มีข้อความ')}
      {stars ? (
        <span style={{ display: 'flex', color: on ? C.white : C.green }}>
          <StarMark />
        </span>
      ) : null}
    </button>
  );
}

interface RowProps {
  r: AdminFeedbackComment;
  first: boolean;
}

function Row({ r, first }: RowProps) {
  return (
    <li
      style={{ display: 'flex', gap: 16, padding: '24px 0', borderTop: first ? undefined : `1px solid ${C.rowLine}` }}
    >
      <div
        aria-hidden="true"
        style={{
          flex: 'none',
          width: 48,
          height: 48,
          borderRadius: RADIUS.pill,
          background: C.softBg,
          color: C.softFg,
          fontSize: T.num,
          fontWeight: W.strong,
          lineHeight: 1.6,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {firstLetter(r.nickname)}
      </div>
      <div style={{ flex: 1, minWidth: 0, lineHeight: 1.6 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '0 16px' }}>
          <span style={{ flex: '1 1 auto', fontWeight: W.strong, color: C.ink, overflowWrap: 'anywhere' }}>
            {r.nickname}
          </span>
          <span style={{ ...NUM, fontSize: T.sm, color: C.muted }}>{bkkDateTime(r.created_at)} น.</span>
        </div>
        <div style={{ marginTop: 2 }}>
          <Stars value={r.stars} size={20} />
        </div>
        {r.comment ? (
          <p
            style={{
              margin: '8px 0 0',
              fontSize: T.tab,
              color: C.ink,
              overflowWrap: 'anywhere',
              whiteSpace: 'pre-line',
            }}
          >
            {r.comment}
          </p>
        ) : (
          <p style={{ margin: '8px 0 0', color: C.muted }}>ไม่ได้เขียนข้อความ</p>
        )}
        {r.fav_game ? (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              marginTop: 12,
              padding: '4px 16px 4px 8px',
              borderRadius: RADIUS.pill,
              background: C.fill,
              color: C.mutedOnGrey,
            }}
          >
            <img
              src={gamePicture(r.fav_game)}
              alt=""
              width={28}
              height={28}
              style={{ flex: 'none', objectFit: 'contain' }}
            />
            <span>{likes(GAME_TH[r.fav_game])}</span>
          </div>
        ) : null}
      </div>
    </li>
  );
}

const likes = (game: string) => (/^[A-Z]/.test(game) ? `ชอบเกม ${game}` : `ชอบเกม${game}`);

function Loading() {
  return (
    <div role="status" aria-label="กำลังโหลดความเห็น">
      {Array.from({ length: PER_PAGE / 2 }, (_, i) => (
        <div
          key={i}
          style={{ display: 'flex', gap: 16, padding: '24px 0', borderTop: i ? `1px solid ${C.rowLine}` : undefined }}
        >
          <Skeleton width={48} height={48} radius={RADIUS.pill} style={{ flex: 'none' }} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 12, height: 142 }}>
            <Skeleton width="30%" height={20} />
            <Skeleton width={112} height={18} />
            <Skeleton width="70%" height={22} />
            <Skeleton width={180} height={36} radius={RADIUS.pill} />
          </div>
        </div>
      ))}
    </div>
  );
}

interface NothingProps {
  show: Show;
  onAll: () => void;
}

function Nothing({ show, onAll }: NothingProps) {
  if (show === 'all')
    return <EmptyState title="ยังไม่มีความเห็นในช่วงนี้" hint="ผู้เล่นให้ดาวและเขียนความเห็นได้หลังเล่นจบ ลองเลือกช่วงวันที่ที่ยาวขึ้นด้านบน" />;
  return (
    <EmptyState
      title={show === 'text' ? 'ไม่มีความเห็นที่มีข้อความในช่วงนี้' : `ไม่มีใครให้ ${show} ดาวในช่วงนี้`}
      hint="ลองดูความเห็นทั้งหมด หรือเลือกช่วงวันที่ที่ยาวขึ้นด้านบน"
      action={<Button onClick={onAll}>ดูทั้งหมด</Button>}
    />
  );
}
