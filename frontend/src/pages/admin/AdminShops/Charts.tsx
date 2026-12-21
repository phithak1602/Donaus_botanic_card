import type { ReactNode } from 'react';
import type { AdminShopsStats } from '@bcq/shared';
import type { useShopStats } from '@/api/adminShops';
import { ColumnChart, DateRangePicker, LoadError, Panel, Skeleton, h2Style, type DateRangeState } from '../_shared/kit';
import { C, NUM, RADIUS, T, W, thaiDate } from '../_shared/ui';
import { baht, count } from './format';
import { Caption } from './parts';

const TOP = 6;
const ROW = 36;
const PLOT = 218;

function RewardBars({ rewards }: { rewards: AdminShopsStats['rewards'] }) {
  const rows = rewards.items.slice(0, TOP);
  const most = Math.max(1, ...rows.map((r) => r.count));
  if (!rows.length)
    return (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', color: C.label, lineHeight: 1.6 }}>
        ช่วงวันที่นี้ยังไม่มีใครแลกของรางวัล
      </div>
    );
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {rows.map((r) => (
        <li key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 12, height: ROW, fontSize: T.md }}>
          <span
            title={r.name_th}
            style={{
              flex: '0 0 152px',
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              color: C.ink,
              lineHeight: 1.9,
            }}
          >
            {r.name_th}
          </span>
          <span
            aria-hidden="true"
            style={{
              flex: 1,
              minWidth: 24,
              height: 10,
              borderRadius: RADIUS.pill,
              background: C.line,
              overflow: 'hidden',
            }}
          >
            <span
              style={{
                display: 'block',
                height: '100%',
                width: `${(r.count / most) * 100}%`,
                borderRadius: RADIUS.pill,
                background: C.green,
              }}
            />
          </span>
          <span style={{ ...NUM, flex: 'none', minWidth: 56, textAlign: 'right', fontWeight: W.strong, color: C.ink }}>
            {count(r.count)} ชิ้น
          </span>
        </li>
      ))}
    </ul>
  );
}

function Half({ title, note, children }: { title: string; note: ReactNode; children: ReactNode }) {
  return (
    <div style={{ minWidth: 0 }}>
      <h2 style={h2Style}>{title}</h2>
      <Caption>
        <span style={{ display: 'block', minHeight: 23 }}>{note}</span>
      </Caption>
      <div style={{ marginTop: 16, minHeight: PLOT }}>{children}</div>
    </div>
  );
}

export default function Charts({
  stats,
  dates,
  seasonStart,
}: {
  stats: ReturnType<typeof useShopStats>;
  dates: DateRangeState;
  seasonStart?: string | null;
}) {
  const { data } = stats;
  const plot = (view: (d: AdminShopsStats) => ReactNode) =>
    data ? view(data) : stats.isError ? null : <Skeleton height={PLOT} />;
  const more = data && data.rewards.items.length > TOP;
  return (
    <Panel tour="charts" label="สถิติร้านค้าและของรางวัล">
      <div>
        <DateRangePicker value={dates.range} onChange={dates.setRange} today={dates.today} seasonStart={seasonStart} />
      </div>
      {stats.isError ? (
        <LoadError error={stats.error} onRetry={() => void stats.refetch()} retrying={stats.isFetching} />
      ) : null}
      {data || !stats.isError ? (
        <div
          aria-busy={stats.isPlaceholderData || undefined}
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))',
            gap: '32px 48px',
            opacity: stats.isPlaceholderData ? 0.5 : 1,
            transition: 'opacity 150ms',
          }}
        >
          <Half
            title="ส่วนลดที่ร้านให้แต่ละวัน (บาท)"
            note={data ? `รวม ${baht(data.discount.total_baht)} จาก ${count(data.discount.count)} ครั้ง` : null}
          >
            {plot((d) => (
              <ColumnChart
                label="ส่วนลดที่ร้านให้แต่ละวัน"
                items={d.discount.days.map((x) => ({ key: x.date, label: thaiDate(x.date, false), value: x.baht }))}
                format={baht}
              />
            ))}
          </Half>
          <Half
            title="ของรางวัลที่ถูกแลก"
            note={
              data
                ? `รวม ${count(data.rewards.total)} ชิ้น ${more ? `แสดง ${TOP} อย่างที่แลกมากที่สุด` : 'เรียงจากมากไปน้อย'}`
                : null
            }
          >
            {plot((d) => (
              <RewardBars rewards={d.rewards} />
            ))}
          </Half>
        </div>
      ) : null}
    </Panel>
  );
}
