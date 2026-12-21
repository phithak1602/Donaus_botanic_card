import { useMemo } from 'react';
import { useAdminStats } from '@/api/adminStats';
import { useSessionExpired } from '../_shared/AdminShell';
import {
  AdminShell,
  DateRangePicker,
  LoadError,
  Panel,
  SkeletonRows,
  TOURS,
  useDateRange,
  useShellHead,
} from '../_shared/kit';
import Charts from './Charts';
import StationTable from './StationTable';

const STATIONS = 10;
const ROW = 63;

export default function AdminStats() {
  return (
    <AdminShell active="stats" title="สถิติ" tour={TOURS.stats}>
      <Stats />
    </AdminShell>
  );
}

function Stats() {
  const { range, setRange, today } = useDateRange();
  const stats = useAdminStats(range);
  useSessionExpired(stats.error);
  const d = stats.data;
  useShellHead({ updatedAt: d ? Date.parse(d.generated_at) : undefined });
  const played = useMemo(() => (d ? new Set(d.played_days) : undefined), [d]);
  const waiting = {
    'aria-busy': stats.isPlaceholderData || undefined,
    style: { opacity: stats.isPlaceholderData ? 0.5 : 1, transition: 'opacity 150ms' },
  };
  const failed = stats.isError && !d;

  return (
    <>
      <Panel label="ผู้เล่น" tour="charts" style={{ gap: 24 }}>
        <div>
          <DateRangePicker
            value={range}
            onChange={setRange}
            today={today}
            seasonStart={d?.season_start}
            marked={played}
          />
        </div>
        {failed ? (
          <LoadError error={stats.error} onRetry={() => void stats.refetch()} retrying={stats.isFetching} />
        ) : (
          <div {...waiting}>
            <Charts stats={d} />
          </div>
        )}
      </Panel>
      {failed ? null : (
        <Panel title="แต่ละสถานี" note="อยู่ตอนนี้ นับแต่ละคนที่สถานีล่าสุดที่สแกน ช่องอื่นนับตามช่วงวันที่เลือก ตัวเลขสีแดงคือสถานีที่ควรไปดู">
          {d ? (
            <div {...waiting}>
              <StationTable stations={d.stations} />
            </div>
          ) : (
            <SkeletonRows rows={STATIONS} height={ROW} />
          )}
        </Panel>
      )}
    </>
  );
}
