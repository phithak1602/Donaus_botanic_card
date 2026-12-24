import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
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
  isDay,
  useDateRange,
  useShellHead,
  useTab,
  type DateRange,
} from '../_shared/kit';
import Charts from './Charts';
import DayPicker from './DayPicker';
import Ranking from './Ranking';
import StationTable from './StationTable';
import { scopeOf } from './series';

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

function useDay({ from, to }: DateRange): [string | null, (day: string | null) => void] {
  const [params, setParams] = useSearchParams();
  const asked = params.get('day') ?? '';
  const day = from !== to && isDay(asked) && asked >= from && asked <= to ? asked : null;
  const setDay = (next: string | null) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next) p.set('day', next);
        else p.delete('day');
        return p;
      },
      { replace: true, preventScrollReset: true },
    );
  return [day, setDay];
}

function Plays() {
  const { range, setRange, today } = useDateRange();
  const [day, setDay] = useDay(range);
  const stats = useAdminStats(range);
  const scoped = useAdminStats(day ? { from: day, to: day } : range);
  useSessionExpired(stats.error ?? scoped.error);
  const d = stats.data;
  useShellHead({ updatedAt: d ? Date.parse(d.generated_at) : undefined });
  const played = useMemo(() => (d ? new Set(d.played_days) : undefined), [d]);
  const s = scoped.data;
  const scope = s ? scopeOf(s) : null;
  const dim = (on: boolean) => ({
    'aria-busy': on || undefined,
    style: { opacity: on ? 0.5 : 1, transition: 'opacity 150ms' },
  });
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
        <DayPicker range={range} value={day} onChange={setDay} />
        {failed ? (
          <LoadError error={stats.error} onRetry={() => void stats.refetch()} retrying={stats.isFetching} />
        ) : (
          <div {...dim(stats.isPlaceholderData)}>
            <Charts
              stats={d}
              shown={s}
              day={day}
              onDay={setDay}
              waiting={scoped.isPlaceholderData && !stats.isPlaceholderData}
              error={scoped.error}
              onRetry={() => void scoped.refetch()}
              retrying={scoped.isFetching}
            />
          </div>
        )}
      </Panel>
      {failed || (scoped.isError && !s) ? null : (
        <Panel
          title="แต่ละสถานี"
          note={
            <>
              <div>{scope ? scope.sentence : 'กำลังโหลด'}</div>
              <div>อยู่ตอนนี้ นับคนที่สถานีล่าสุดที่สแกนเวลานี้ ไม่ขึ้นกับวันที่เลือก ตัวเลขสีแดงคือสถานีที่ควรไปดู</div>
            </>
          }
        >
          {s && scope ? (
            <div {...dim(scoped.isPlaceholderData)}>
              <StationTable stations={s.stations} days={scope.days} />
            </div>
          ) : (
            <SkeletonRows rows={STATIONS} height={ROW} />
          )}
        </Panel>
      )}
    </>
  );
}
