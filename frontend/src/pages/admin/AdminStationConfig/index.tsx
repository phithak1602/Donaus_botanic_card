import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { CONFIG_TARGETS, stationIdOf } from '@bcq/shared';
import type { ConfigTarget } from '@bcq/shared';
import { useStationContent } from '@/api/stationContent';
import { useStaffMe } from '@/api/walk';
import { AdminShell, useShellHead } from '../_shared/AdminShell';
import { Toast, useToast } from '../_shared/Toast';
import { EmptyState, Panel, TOURS, Tabs, buttonClass, buttonStyle, useTab } from '../_shared/kit';
import DetailTab from './DetailTab';
import LevelTab from './LevelTab';

const TAB = {
  detail: { key: 'detail', label: 'รายละเอียดเกม' },
  level: { key: 'level', label: 'ความยาก' },
} as const;
type TabKey = keyof typeof TAB;
const TABS: readonly TabKey[] = ['detail', 'level'];
const LEVEL_ONLY: readonly TabKey[] = ['level'];
const BACK = { to: '/admin/stations', label: 'กลับไปสถานีและเกม' } as const;

export default function AdminStationConfig() {
  const { target: raw } = useParams();
  const target = CONFIG_TARGETS.find((t) => t === raw);
  if (!target)
    return (
      <AdminShell active="stations" title="ไม่พบสถานี" back={BACK}>
        <Panel>
          <EmptyState
            title="ไม่พบสถานีนี้"
            hint="ลิงก์นี้อาจพิมพ์ผิดหรือสถานีถูกลบไปแล้ว เลือกสถานีจากตารางในหน้าสถานีและเกม"
            action={
              <Link to="/admin/stations" className={buttonClass()} style={buttonStyle('secondary', 'sm')}>
                กลับไปหน้าสถานีและเกม
              </Link>
            }
          />
        </Panel>
      </AdminShell>
    );
  return <StationPage key={target} target={target} />;
}

interface StationPageProps {
  target: ConfigTarget;
}

function StationPage({ target }: StationPageProps) {
  const id = stationIdOf(target);
  const [tab, setTab] = useTab(id === null ? LEVEL_ONLY : TABS, id === null ? 'level' : 'detail');
  const me = useStaffMe();
  const levelTour = me.data?.role === 'admin' ? TOURS.stationLevelTester : TOURS.stationLevel;
  return (
    <AdminShell
      active="stations"
      title={id === null ? 'แว่นขยาย' : `สถานี ${id}`}
      back={BACK}
      tour={tab === 'level' ? levelTour : TOURS.stationEdit}
    >
      {id === null ? (
        <Body tabs={[TAB.level]} tab={tab} onTab={setTab} target={target} stationId={null} name="แว่นขยาย" />
      ) : (
        <Station id={id} tab={tab} onTab={setTab} target={target} />
      )}
    </AdminShell>
  );
}

interface StationProps {
  id: number;
  tab: TabKey;
  onTab: (tab: TabKey) => void;
  target: ConfigTarget;
}

function Station({ id, tab, onTab, target }: StationProps) {
  const q = useStationContent(id);
  const house = q.data?.house_name.th;
  const name = house ? `สถานี ${id} ${house}` : `สถานี ${id}`;
  useShellHead({ title: name, updatedAt: q.dataUpdatedAt || undefined });
  return <Body tabs={[TAB.detail, TAB.level]} tab={tab} onTab={onTab} target={target} stationId={id} name={name} />;
}

interface BodyProps {
  tabs: readonly { key: TabKey; label: string }[];
  tab: TabKey;
  onTab: (tab: TabKey) => void;
  target: ConfigTarget;
  stationId: number | null;
  name: string;
}

function Body({ tabs, tab, onTab, target, stationId, name }: BodyProps) {
  const [toast, notify, clearToast] = useToast();
  const [opened, setOpened] = useState<readonly TabKey[]>([tab]);
  if (!opened.includes(tab)) setOpened([...opened, tab]);
  const box = (key: TabKey) => ({ display: tab === key ? 'flex' : 'none', flexDirection: 'column', gap: 24 }) as const;
  return (
    <>
      <Tabs label={name} tabs={tabs} value={tab} onChange={onTab} />
      {stationId !== null && opened.includes('detail') ? (
        <div style={box('detail')}>
          <DetailTab stationId={stationId} shown={tab === 'detail'} notify={notify} />
        </div>
      ) : null}
      {opened.includes('level') ? (
        <div style={box('level')}>
          <LevelTab target={target} name={name} shown={tab === 'level'} notify={notify} />
        </div>
      ) : null}
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}
