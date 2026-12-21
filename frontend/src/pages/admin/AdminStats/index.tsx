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
  Tabs,
  useDateRange,
  useShellHead,
  useTab,
} from '../_shared/kit';
import Charts from './Charts';
import Ranking from './Ranking';
import StationTable from './StationTable';

const STATIONS = 10;
const ROW = 63;
const TABS = [
  { key: 'plays', label: 'การเล่น' },
  { key: 'rank', label: 'อันดับคะแนน' },
] as const;

type Tab = (typeof TABS)[number]['key'];

const KEYS = TABS.map((t) => t.key);

export default function AdminStats() {
  const [tab, setTab] = useTab<Tab>(KEYS, 'plays');
  const plays = tab === 'plays';
  return (
    <AdminShell active="stats" title="สถิติ" tour={plays ? TOURS.stats : TOURS.statsRank}>
      <Tabs label="สถิติ" tabs={TABS} value={tab} onChange={setTab} />
      {plays ? (
        <Plays />
      ) : (
        <Panel attached label="อันดับคะแนน">
          <Ranking />
        </Panel>
      )}
    </AdminShell>
  );
}

function Plays() {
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
      <Panel attached label="การเล่น" tour="charts" style={{ gap: 24 }}>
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
