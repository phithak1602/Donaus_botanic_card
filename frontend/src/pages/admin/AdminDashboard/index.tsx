import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAdminDashboard } from '@/api/adminFinance';
import { useSessionExpired } from '../_shared/AdminShell';
import { AdminShell, LoadError, Panel, TOURS, Tabs, useShellHead, useTab } from '../_shared/kit';
import Attention from './Attention';
import Numbers from './Numbers';
import TodayPlayers from './TodayPlayers';

const TABS = [
  { key: 'care', label: 'ต้องดูแล' },
  { key: 'players', label: 'ผู้เล่นวันนี้' },
] as const;

type Tab = (typeof TABS)[number]['key'];

const KEYS = TABS.map((t) => t.key);

export default function AdminDashboard() {
  const [tab, setTab] = useTab<Tab>(KEYS, 'care');
  const care = tab === 'care';
  return (
    <AdminShell active="dashboard" title="ภาพรวมวันนี้" tour={care ? TOURS.main : TOURS.mainPlayers} autoTour={care}>
      <Overview tab={tab} onTab={setTab} />
    </AdminShell>
  );
}

interface OverviewProps {
  tab: Tab;
  onTab: (tab: Tab) => void;
}

function Overview({ tab, onTab }: OverviewProps) {
  const dash = useAdminDashboard();
  useSessionExpired(dash.error);
  const qc = useQueryClient();
  const stamp = dash.data?.generated_at;
  useShellHead({ updatedAt: stamp ? Date.parse(stamp) : undefined });
  const seen = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!stamp) return;
    if (seen.current && seen.current !== stamp) void qc.invalidateQueries({ queryKey: ['admin', 'today-players'] });
    seen.current = stamp;
  }, [stamp, qc]);

  const failed = dash.isError ? (
    <LoadError error={dash.error} onRetry={() => void dash.refetch()} retrying={dash.isFetching} />
  ) : null;

  if (failed && !dash.data) return <Panel label="ภาพรวมวันนี้">{failed}</Panel>;
  return (
    <>
      <Numbers dash={dash.data} />
      <Tabs label="ภาพรวมวันนี้" tabs={TABS} value={tab} onChange={onTab} />
      <Panel attached label={TABS.find((t) => t.key === tab)?.label}>
        {tab === 'care' ? <Attention dash={dash.data} /> : <TodayPlayers />}
        {failed}
      </Panel>
    </>
  );
}
