import type { ReactNode } from 'react';
import type { AdminStats } from '@bcq/shared';
import { EmptyState, LineChart, LoadError, Skeleton, h2Style } from '../_shared/kit';
import { C, T, thaiDate } from '../_shared/ui';
import { fmt } from '../AdminFinance/format';
import { dayColumns, hourColumns, scopeOf } from './series';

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
  shown?: AdminStats;
  day: string | null;
  onDay: (day: string) => void;
  waiting: boolean;
  error: unknown;
  onRetry: () => void;
  retrying: boolean;
}

export default function Charts({ stats, shown, day, onDay, waiting, error, onRetry, retrying }: ChartsProps) {
  if (stats && !stats.hours.length)
    return (
      <div style={{ minHeight: HEAD + PLOT, display: 'grid', alignItems: 'center' }}>
        <EmptyState title="ไม่มีผู้เล่นในช่วงวันที่นี้" hint="เลือกช่วงวันที่อื่น วันที่มีคนเล่นมีจุดสีเขียวในปฏิทิน" />
      </div>
    );
  const pickable = Boolean(stats && stats.days.length > 1);
  const scope = shown ? scopeOf(shown) : null;
  const people = (n: number) => `${fmt(n)} คน`;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '32px 48px' }}>
      <Half title="ผู้เล่นรายวัน" note={`จำนวนคนที่เริ่มเล่นในแต่ละวัน${pickable ? ' กดที่วันเพื่อดูของวันนั้น' : ''}`}>
        {stats ? (
          <LineChart
            label="ผู้เล่นรายวัน"
            items={dayColumns(stats)}
            format={people}
            selected={day ?? undefined}
            onPick={pickable ? onDay : undefined}
          />
        ) : (
          <Skeleton height={PLOT} />
        )}
      </Half>
      <Half title="เริ่มเล่นตามชั่วโมง" note={scope ? `${scope.sentence} ใช้จัดคนประจำจุด` : 'ใช้จัดคนประจำจุด'}>
        {shown && scope ? (
          <div aria-busy={waiting || undefined} style={{ opacity: waiting ? 0.5 : 1, transition: 'opacity 150ms' }}>
            {shown.hours.length ? (
              <LineChart
                label="เริ่มเล่นตามชั่วโมง"
                items={hourColumns(shown.hours)}
                format={people}
                tipLabel={(it) => `${it.label}.00 น. ${scope.hour}`}
              />
            ) : (
              <EmptyState title={`ไม่มีผู้เล่นในวันที่ ${thaiDate(shown.to)}`} hint="เลือกวันอื่น หรือกดทุกวันเพื่อดูรวม" />
            )}
          </div>
        ) : error ? (
          <LoadError error={error} onRetry={onRetry} retrying={retrying} />
        ) : (
          <Skeleton height={PLOT} />
        )}
      </Half>
    </div>
  );
}
