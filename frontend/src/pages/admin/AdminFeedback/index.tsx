import { useSearchParams } from 'react-router';
import type { AdminFeedbackComment, AdminFeedbackSummary, FeedbackDays, FeedbackFilter } from '@bcq/shared';
import { useFeedbackComments, useFeedbackSummary } from '@/api/adminFeedback';
import { useReviewBadge } from '@/api/adminFinance';
import { AdminShell, ErrorLine, useSessionExpired } from '../_shared/AdminShell';
import { Icon } from '../_shared/icons';
import { C, GAME_TH, NUM, RADIUS, T, W, thaiDate } from '../_shared/ui';
import { Button, Card, EmptyState, LoadError, PageHeader, Segmented, SkeletonRows } from '../_shared/kit';
import { bkkDateTime, fmt } from '../AdminFinance/format';

export default function AdminFeedback() {
  const badge = useReviewBadge();
  return (
    <AdminShell active="feedback" title="ความเห็นผู้เล่น" reviewCount={badge}>
      <Feedback />
    </AdminShell>
  );
}

const RANGES: { value: `${FeedbackDays}`; label: string }[] = [
  { value: '1', label: 'วันนี้' },
  { value: '7', label: '7 วันล่าสุด' },
  { value: '30', label: '30 วันล่าสุด' },
];

const FILTERS: { value: FeedbackFilter; label: string }[] = [
  { value: 'all', label: 'ทั้งหมด' },
  { value: 'text', label: 'มีข้อความ' },
  { value: 'low', label: '1 ถึง 2 ดาว' },
];

const STATIONS_PER_RUN = 10;

function readDays(v: string | null): FeedbackDays {
  return v === '1' ? 1 : v === '30' ? 30 : 7;
}

function readFilter(v: string | null): FeedbackFilter {
  return v === 'text' || v === 'low' ? v : 'all';
}

function Feedback() {
  const [params, setParams] = useSearchParams();
  const days = readDays(params.get('days'));
  const filter = readFilter(params.get('filter'));
  const summary = useFeedbackSummary(days);
  useSessionExpired(summary.error);
  const s = summary.data;

  function set(key: 'days' | 'filter', value: string) {
    const next = new URLSearchParams(params);
    next.set(key, value);
    setParams(next, { replace: true });
  }

  return (
    <>
      <PageHeader
        title="ความเห็นผู้เล่น"
        subtitle={s ? (s.from === s.to ? thaiDate(s.to) : `${thaiDate(s.from)} ถึง ${thaiDate(s.to)}`) : undefined}
        actions={
          <Segmented
            label="ช่วงเวลา"
            surface="page"
            value={`${days}`}
            options={RANGES}
            onChange={(v) => set('days', v)}
          />
        }
      />
      {summary.isError ? (
        <LoadError error={summary.error} onRetry={() => summary.refetch()} retrying={summary.isFetching} />
      ) : null}
      {s ? (
        s.reviews === 0 ? (
          <Card>
            <EmptyState
              title="ยังไม่มีผู้ตอบแบบรีวิวในช่วงนี้"
              hint="ผู้เล่นจะเห็นปุ่มให้ความเห็นหลังเล่นจบรอบ ลองเลือกช่วงเวลาที่ยาวขึ้นด้านบน"
            />
          </Card>
        ) : (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'stretch' }}>
              <Overview s={s} />
              <Stars s={s} />
              <Favourites s={s} />
            </div>
            <Comments days={days} filter={filter} onFilter={(v) => set('filter', v)} />
          </>
        )
      ) : summary.isPending ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
          {['ภาพรวม', 'ให้กี่ดาว', 'เกมที่ชอบที่สุด'].map((t) => (
            <Card key={t} style={{ flex: '1 1 300px' }}>
              <SkeletonRows rows={5} height={24} label={`กำลังโหลด${t}`} />
            </Card>
          ))}
        </div>
      ) : null}
    </>
  );
}

function StarRow({ n, size = 16 }: { n: number; size?: number }) {
  return (
    <span aria-hidden="true" style={{ display: 'inline-flex', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} style={{ color: i <= n ? C.chartFill : C.line, display: 'inline-flex' }}>
          <Icon name="star" size={size} fill={i <= n} />
        </span>
      ))}
    </span>
  );
}

function Overview({ s }: { s: AdminFeedbackSummary }) {
  const rate = s.finished_runs ? Math.round((s.reviews / s.finished_runs) * 100) : null;
  return (
    <Card title="ภาพรวม" style={{ flex: '1 1 260px', gap: 20 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>ความพึงพอใจเฉลี่ย</span>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: W.black, fontSize: 40, lineHeight: 1.6, color: C.ink, ...NUM }}>
            {s.avg_stars == null ? '–' : s.avg_stars.toFixed(1)}
          </span>
          <span style={{ fontSize: T.md, color: C.label, lineHeight: 1.6 }}>จาก 5</span>
        </div>
        <StarRow n={Math.round(s.avg_stars ?? 0)} size={20} />
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          paddingTop: 16,
          borderTop: `1px solid ${C.rowLine}`,
        }}
      >
        <span style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>คนที่ตอบแบบรีวิว</span>
        <span style={{ fontWeight: W.black, fontSize: T.xl, lineHeight: 1.6, color: C.ink, ...NUM }}>
          {rate == null ? '–' : `${rate}%`}
        </span>
        <span style={{ fontSize: T.xs, color: C.muted, lineHeight: 1.6 }}>
          {`ตอบ ${fmt(s.reviews)} จากผู้เล่นที่จบรอบ ${fmt(s.finished_runs)} คน`}
        </span>
      </div>
    </Card>
  );
}

function Bars({ rows, total }: { rows: { key: string | number; label: string; n: number }[]; total: number }) {
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {rows.map((r) => {
        const pct = total ? Math.round((r.n / total) * 100) : 0;
        return (
          <li
            key={r.key}
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) auto',
              gap: '4px 12px',
              alignItems: 'center',
            }}
          >
            <span style={{ fontSize: T.sm, color: C.label, lineHeight: 1.6, minWidth: 0 }}>{r.label}</span>
            <span style={{ fontSize: T.sm, lineHeight: 1.6, textAlign: 'right', whiteSpace: 'nowrap', ...NUM }}>
              <span style={{ fontWeight: W.strong, color: C.ink }}>{fmt(r.n)}</span>
              <span style={{ color: C.muted }}>{` (${pct}%)`}</span>
            </span>
            <span
              aria-hidden="true"
              style={{
                gridColumn: '1 / -1',
                height: 8,
                borderRadius: RADIUS.pill,
                background: C.rowLine,
                overflow: 'hidden',
              }}
            >
              <span
                style={{
                  display: 'block',
                  height: '100%',
                  width: `${pct}%`,
                  minWidth: r.n ? 4 : 0,
                  borderRadius: RADIUS.pill,
                  background: C.chartFill,
                }}
              />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Stars({ s }: { s: AdminFeedbackSummary }) {
  const rows = [5, 4, 3, 2, 1].map((k) => ({ key: k, label: `${k} ดาว`, n: s.stars[k - 1] ?? 0 }));
  return (
    <Card title="ให้กี่ดาว" subtitle={`จาก ${fmt(s.reviews)} ความเห็น`} style={{ flex: '1.4 1 320px' }}>
      <Bars rows={rows} total={s.reviews} />
    </Card>
  );
}

function Favourites({ s }: { s: AdminFeedbackSummary }) {
  return (
    <Card title="เกมที่ชอบที่สุด" subtitle="5 อันดับแรกที่ผู้เล่นเลือก" style={{ flex: '1.4 1 320px' }}>
      {s.fav.length ? (
        <Bars
          rows={s.fav.map((f) => ({ key: f.station_id, label: GAME_TH[f.game] ?? f.game, n: f.n }))}
          total={s.reviews}
        />
      ) : (
        <EmptyState title="ยังไม่มีผู้เลือกเกมที่ชอบ" hint="ผู้เล่นเลือกหรือข้ามข้อนี้ได้" />
      )}
    </Card>
  );
}

function Comments({
  days,
  filter,
  onFilter,
}: {
  days: FeedbackDays;
  filter: FeedbackFilter;
  onFilter: (v: FeedbackFilter) => void;
}) {
  const q = useFeedbackComments(days, filter);
  useSessionExpired(q.error);
  const rows = q.data?.pages.flatMap((p) => p.rows) ?? [];
  const counts = q.data?.pages[0]?.counts;
  return (
    <Card
      title="ข้อความจากผู้เล่น"
      subtitle="ใหม่สุดอยู่บน"
      actions={
        <Segmented
          label="ตัวกรองความเห็น"
          counted
          value={filter}
          options={FILTERS.map((f) => ({ ...f, count: counts?.[f.value] }))}
          onChange={onFilter}
        />
      }
    >
      {q.isError && !rows.length ? (
        <LoadError error={q.error} onRetry={() => q.refetch()} retrying={q.isFetching} />
      ) : q.isPending ? (
        <SkeletonRows rows={6} />
      ) : rows.length === 0 ? (
        <EmptyState title="ไม่มีความเห็นในตัวกรองนี้" hint="ลองเลือกตัวกรองทั้งหมด หรือช่วงเวลาที่ยาวขึ้น" />
      ) : (
        <>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {rows.map((r, i) => (
              <CommentRow key={r.run_id} r={r} first={i === 0} />
            ))}
          </ul>
          {q.isError ? <ErrorLine error={q.error} /> : null}
          {q.hasNextPage ? (
            <Button
              busy={q.isFetchingNextPage}
              onClick={() => void q.fetchNextPage()}
              style={{ alignSelf: 'center', minWidth: 160 }}
            >
              แสดงเพิ่ม
            </Button>
          ) : null}
        </>
      )}
      <p style={{ margin: 0, fontSize: T.xs, color: C.muted, lineHeight: 1.6 }}>
        ความเห็นเก็บไว้ 180 วันแล้วลบเอง ข้อความที่มีเบอร์โทรถูกซ่อนเลขให้อัตโนมัติ
      </p>
    </Card>
  );
}

function CommentRow({ r, first }: { r: AdminFeedbackComment; first: boolean }) {
  return (
    <li
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        padding: '14px 0',
        borderTop: first ? 'none' : `1px solid ${C.rowLine}`,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px' }}>
        <span style={{ fontWeight: W.strong, color: C.ink, lineHeight: 1.6 }}>{r.nickname}</span>
        <span role="img" aria-label={`${r.stars} ดาว`} style={{ display: 'inline-flex' }}>
          <StarRow n={r.stars} />
        </span>
        <span style={{ fontSize: T.xs, color: C.muted, lineHeight: 1.6, marginLeft: 'auto', ...NUM }}>
          {bkkDateTime(r.created_at)} น.
        </span>
      </div>
      {r.comment ? (
        <p style={{ margin: 0, color: C.label, lineHeight: 1.6, overflowWrap: 'anywhere' }}>{r.comment}</p>
      ) : (
        <p style={{ margin: 0, color: C.muted, lineHeight: 1.6 }}>ไม่ได้เขียนข้อความ</p>
      )}
      <div
        style={{ display: 'flex', flexWrap: 'wrap', gap: '0 16px', fontSize: T.xs, color: C.muted, lineHeight: 1.6 }}
      >
        {r.fav_game ? <span>{`เกมที่ชอบ: ${GAME_TH[r.fav_game] ?? r.fav_game}`}</span> : null}
        <span style={NUM}>{`เล่น ${r.stations}/${STATIONS_PER_RUN} สถานี`}</span>
      </div>
    </li>
  );
}
