import type { ReactNode } from 'react';
import type { AdminStats } from '@bcq/shared';
import { ColumnChart, EmptyState, Skeleton, h2Style } from '../_shared/kit';
import { C, T } from '../_shared/ui';
import { fmt } from '../AdminFinance/format';
import { dayColumns, hourColumns } from './series';

const PLOT = 218;
const HEAD = 74;

interface HalfProps {
  title: string;
  note: string;
  children: ReactNode;
}

function Half({ title, note, children }: HalfProps) {
  return (
    <div style={{ flex: '1 1 400px', minWidth: 0 }}>
      <h2 style={h2Style}>{title}</h2>
      <div style={{ marginBottom: 16, fontSize: T.sm, lineHeight: 1.6, color: C.muted }}>{note}</div>
      <div style={{ minHeight: PLOT }}>{children}</div>
    </div>
  );
}

interface ChartsProps {
  stats?: AdminStats;
}

export default function Charts({ stats }: ChartsProps) {
  if (stats && !stats.hours.length)
    return (
      <div style={{ minHeight: HEAD + PLOT, display: 'grid', alignItems: 'center' }}>
        <EmptyState title="ไม่มีผู้เล่นในช่วงวันที่นี้" hint="เลือกช่วงวันที่อื่น วันที่มีคนเล่นมีจุดสีเขียวในปฏิทิน" />
      </div>
    );
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '32px 48px' }}>
      <Half title="ผู้เล่นรายวัน" note="จำนวนคนที่เริ่มเล่นในแต่ละวัน">
        {stats ? (
          <ColumnChart label="ผู้เล่นรายวัน" items={dayColumns(stats)} format={(n) => `${fmt(n)} คน`} />
        ) : (
          <Skeleton height={PLOT} />
        )}
      </Half>
      <Half title="เริ่มเล่นตามชั่วโมง" note="รวมทุกวันที่เลือก ใช้จัดคนประจำจุด">
        {stats ? (
          <ColumnChart label="เริ่มเล่นตามชั่วโมง" items={hourColumns(stats.hours)} format={(n) => `น. ${fmt(n)} คน`} />
        ) : (
          <Skeleton height={PLOT} />
        )}
      </Half>
    </div>
  );
}
