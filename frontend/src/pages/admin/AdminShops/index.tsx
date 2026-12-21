import { useAdminSettings } from '@/api/adminFinance';
import { useAdminRewards, useAdminShops, useShopStats } from '@/api/adminShops';
import { useSessionExpired } from '../_shared/AdminShell';
import { AdminShell, TOURS, Tabs, useDateRange, useShellHead, useTab } from '../_shared/kit';
import { Toast, useToast } from '../_shared/Toast';
import Charts from './Charts';
import PrizesTab, { prizesOf } from './PrizesTab';
import RewardsTab from './RewardsTab';
import ShopsTab from './ShopsTab';

const TABS = ['rewards', 'shops', 'prizes'] as const;
type Tab = (typeof TABS)[number];
const TOUR = { rewards: TOURS.rewards, shops: TOURS.shops, prizes: TOURS.rankPrizes };

export default function AdminShops() {
  const [tab, setTab] = useTab<Tab>(TABS, 'rewards');
  return (
    <AdminShell active="shops" title="ร้านค้าและของรางวัล" tour={TOUR[tab]}>
      <Shops tab={tab} setTab={setTab} />
    </AdminShell>
  );
}

function Shops({ tab, setTab }: { tab: Tab; setTab: (tab: Tab) => void }) {
  const dates = useDateRange();
  const stats = useShopStats(dates.range);
  const rewards = useAdminRewards();
  const shops = useAdminShops();
  const settings = useAdminSettings();
  const [message, toast, clear] = useToast();
  useSessionExpired(stats.error ?? rewards.error ?? shops.error ?? settings.error);
  useShellHead({ updatedAt: stats.dataUpdatedAt || undefined });

  return (
    <>
      <Charts stats={stats} dates={dates} />
      <div>
        <Tabs<Tab>
          label="ร้านค้าและของรางวัล"
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'rewards', label: 'ของรางวัลแลกด้วย GP', count: rewards.data?.length },
            { key: 'shops', label: 'ร้านค้า', count: shops.data?.shops.length },
            { key: 'prizes', label: 'รางวัลอันดับ', count: prizesOf(settings.data)?.length },
          ]}
        />
        {tab === 'rewards' ? (
          <RewardsTab list={rewards} toast={toast} />
        ) : tab === 'shops' ? (
          <ShopsTab
            list={shops}
            stats={stats.isPlaceholderData ? undefined : stats.data}
            range={dates.range}
            toast={toast}
          />
        ) : (
          <PrizesTab settings={settings} toast={toast} />
        )}
      </div>
      <Toast msg={message} onClose={clear} />
    </>
  );
}
