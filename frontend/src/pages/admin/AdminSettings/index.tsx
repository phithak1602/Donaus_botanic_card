import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { LanguageSettings, LegalDocsSetting, ReceiptSetting } from '@bcq/shared';
import { useAdminSettings, useSaveSettings } from '@/api/adminFinance';
import { isApiError } from '@/api/client';
import { useStaffMe } from '@/api/walk';
import { useSessionExpired } from '../_shared/AdminShell';
import { Toast, useToast } from '../_shared/Toast';
import { C, NUM, T, W, errorText } from '../_shared/ui';
import {
  AdminShell,
  Button,
  ConfirmDialog,
  LoadError,
  Panel,
  SkeletonRows,
  TOURS,
  Tabs,
  useShellHead,
  useTab,
  type TourPage,
} from '../_shared/kit';
import AlertsTab from './AlertsTab';
import { canon, describeChange, topicOf } from './changes';
import { problemsOf, type AlertNumbers, type SettingsTab } from './checks';
import DocsTab, { type DocPlace } from './DocsTab';
import { WarnSlot } from './fields';
import { ChecksContext } from './form';
import HistoryTab from './HistoryTab';
import LanguagesTab from './LanguagesTab';
import PointsTab, { type PointsValues } from './PointsTab';
import './settings.css';

type Values = Record<string, unknown>;

const TAB: Record<SettingsTab, { label: string; tour: TourPage }> = {
  lang: { label: 'ภาษา', tour: 'setLang' },
  docs: { label: 'เอกสารและใบเสร็จ', tour: 'setDocs' },
  alerts: { label: 'การเตือน', tour: 'setAlerts' },
  history: { label: 'ประวัติการแก้', tour: 'setHistory' },
  points: { label: 'แต้มและพลังการ์ด', tour: 'setPoints' },
};
const STAFF_TABS: readonly SettingsTab[] = ['lang', 'docs', 'alerts', 'history'];
const TESTER_TABS: readonly SettingsTab[] = [...STAFF_TABS, 'points'];
const PUBLISH = 'เผยแพร่การเปลี่ยนแปลง';
const POINT_KEYS = ['gp_rate', 'redeem', 'gp_sources', 'atk_table', 'admin'] as const;

export default function AdminSettings() {
  const tester = useStaffMe().data?.role === 'admin';
  const tabs = tester ? TESTER_TABS : STAFF_TABS;
  const [tab, setTab] = useTab(tabs, 'lang');
  return (
    <AdminShell active="settings" title="ตั้งค่าระบบ" tour={TOURS[TAB[tab].tour]}>
      <Settings tabs={tabs} tab={tab} onTab={setTab} />
    </AdminShell>
  );
}

interface SettingsProps {
  tabs: readonly SettingsTab[];
  tab: SettingsTab;
  onTab: (tab: SettingsTab) => void;
}

function Settings({ tabs, tab, onTab }: SettingsProps) {
  const q = useAdminSettings();
  useSessionExpired(q.error);
  useShellHead({ updatedAt: q.dataUpdatedAt || undefined });
  return (
    <>
      <Tabs label="ตั้งค่าระบบ" tabs={tabs.map((key) => ({ key, label: TAB[key].label }))} value={tab} onChange={onTab} />
      {q.data ? (
        <Editor
          saved={q.data.values}
          onRefresh={async () => (await q.refetch({ throwOnError: true })).data?.values ?? {}}
          tab={tab}
          onTab={onTab}
        />
      ) : (
        <Panel attached label={TAB[tab].label} style={{ minHeight: 320 }}>
          {q.isError ? (
            <LoadError error={q.error} onRetry={() => void q.refetch()} retrying={q.isFetching} />
          ) : (
            <SkeletonRows rows={7} height={32} label="กำลังโหลดค่าของระบบ" />
          )}
        </Panel>
      )}
    </>
  );
}

function saveError(e: unknown): string {
  if (!isApiError(e, 'SETTINGS_INVALID')) return errorText(e);
  const { key } = (e.details ?? {}) as { key?: string };
  return `ค่าในเรื่อง ${topicOf(key ?? '')} ยังไม่ถูกต้อง จึงยังไม่มีค่าใดถูกเปลี่ยน กดยกเลิกแล้วตรวจอีกครั้ง`;
}

const movedText = (keys: string[]): string =>
  `มีคนแก้เรื่อง ${[...new Set(keys.map(topicOf))].join(', ')} ไปก่อนแล้ว จึงยังไม่ได้เผยแพร่ ค่าที่พิมพ์ยังอยู่ จดไว้ก่อน แล้วกดยกเลิกที่แก้เพื่อดูค่าล่าสุด`;

const without = (values: Values, key: string): Values =>
  Object.fromEntries(Object.entries(values).filter(([k]) => k !== key));

interface EditorProps {
  saved: Values;
  onRefresh: () => Promise<Values>;
  tab: SettingsTab;
  onTab: (tab: SettingsTab) => void;
}

function Editor({ saved, onRefresh, tab, onTab }: EditorProps) {
  const save = useSaveSettings();
  const [params, setParams] = useSearchParams();
  const [edits, setEdits] = useState<Values>({});
  const [seen, setSeen] = useState<Values>({});
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [tried, setTried] = useState(false);
  const [place, setPlace] = useState<DocPlace>({ doc: 'terms', lang: 'th' });
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string>();
  const [toast, showToast, clearToast] = useToast();

  const changed = useMemo(
    () => Object.fromEntries(Object.entries(edits).filter(([k, v]) => canon(v) !== canon(saved[k]))),
    [edits, saved],
  );
  const problems = useMemo(() => problemsOf(changed), [changed]);
  const changes = useMemo(
    () =>
      Object.entries(changed).flatMap(([key, value]) =>
        describeChange(key, saved[key], value).map((c) => ({ ...c, topic: topicOf(key) })),
      ),
    [changed, saved],
  );
  const count = changes.length;

  useEffect(() => {
    if (!count) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [count]);

  const checks = useMemo(
    () => ({
      errorOf: (id: string) => (tried || left.has(id) ? problems.find((p) => p.id === id)?.text : undefined),
      leave: (id: string) => setLeft((seen) => (seen.has(id) ? seen : new Set(seen).add(id))),
    }),
    [problems, tried, left],
  );

  const value = <V,>(key: string): V | undefined => (key in edits ? edits[key] : saved[key]) as V | undefined;
  const put = (key: string, next: unknown) => {
    const from = canon(edits[key] ?? saved[key]) === canon(saved[key]) ? saved[key] : seen[key];
    const back = canon(next) === canon(from);
    setEdits((e) => (back ? without(e, key) : { ...e, [key]: next }));
    setSeen((s) => (back ? without(s, key) : { ...s, [key]: from }));
  };
  const forget = () => {
    setEdits({});
    setSeen({});
    setLeft(new Set());
    setTried(false);
  };

  const ask = () => {
    const [first] = problems;
    if (!first) {
      setRefused(undefined);
      setAsking(true);
      return;
    }
    setTried(true);
    if (first.doc) setPlace({ doc: first.doc, lang: first.lang ?? 'th' });
    if (first.tab !== tab) onTab(first.tab);
    showToast('err', 'ยังเผยแพร่ไม่ได้ แก้ช่องที่มีข้อความสีแดงก่อน');
  };

  async function publish() {
    if (busy) return;
    setBusy(true);
    setRefused(undefined);
    try {
      const now = await onRefresh();
      const moved = Object.keys(changed).filter(
        (key) => canon(now[key]) !== canon(seen[key]) && canon(now[key]) !== canon(changed[key]),
      );
      if (moved.length) {
        setRefused(movedText(moved));
        return;
      }
      await save.mutateAsync({ changes: changed });
      forget();
      setAsking(false);
      showToast('ok', 'เผยแพร่แล้ว มีผลทันที');
    } catch (e) {
      setRefused(saveError(e));
    } finally {
      setBusy(false);
    }
  }

  if (tab === 'history') {
    const turn = (to: number) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (to === 1) next.delete('page');
          else next.set('page', String(to));
          return next;
        },
        { replace: true },
      );
    return (
      <Panel attached label={TAB.history.label}>
        <HistoryTab page={Math.min(10_000, Math.max(1, Math.trunc(Number(params.get('page'))) || 1))} onPage={turn} />
      </Panel>
    );
  }

  const languages = value<LanguageSettings>('languages');
  const alerts = value<AlertNumbers>('admin');
  const points = POINT_KEYS.every((key) => value(key))
    ? ({ ...Object.fromEntries(POINT_KEYS.map((key) => [key, value(key)])), prices: saved.prices } as PointsValues)
    : null;
  return (
    <ChecksContext value={checks}>
      <Panel attached label={TAB[tab].label} style={{ paddingBottom: 0, gap: 0 }}>
        {tab === 'lang' && languages ? (
          <LanguagesTab value={languages} onChange={(v) => put('languages', v)} />
        ) : tab === 'docs' ? (
          <DocsTab
            legal={value<LegalDocsSetting>('legal_docs')}
            saved={saved.legal_docs as LegalDocsSetting | undefined}
            receipt={value<ReceiptSetting>('receipt')}
            place={place}
            onPlace={setPlace}
            onLegal={(v) => put('legal_docs', v)}
            onReceipt={(v) => put('receipt', v)}
          />
        ) : tab === 'alerts' && alerts ? (
          <AlertsTab value={alerts} onChange={(v) => put('admin', v)} />
        ) : tab === 'points' && points ? (
          <PointsTab value={points} onChange={put} />
        ) : null}
      </Panel>
      <Panel label={PUBLISH} style={{ padding: '16px 28px' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: '12px 20px',
          }}
        >
          <Button onClick={forget} disabled={!count} style={{ visibility: count ? 'visible' : 'hidden' }}>
            ยกเลิกที่แก้
          </Button>
          <span
            aria-live="polite"
            style={{ ...NUM, minWidth: 104, textAlign: 'right', color: C.label, lineHeight: 1.6 }}
          >
            {count ? `แก้แล้ว ${count} ค่า` : 'ยังไม่มีการแก้ไข'}
          </span>
          <Button variant="primary" disabled={!count} onClick={ask} data-tour="publish">
            {PUBLISH}
          </Button>
        </div>
      </Panel>
      <ConfirmDialog
        open={asking}
        title={PUBLISH}
        sub="มีผลทันที แต้มและผลเล่นที่ผู้เล่นได้ไปแล้วไม่เปลี่ยน"
        body={
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {changes.map((c, i) => (
              <li
                key={`${c.topic} ${c.what}`}
                style={{ padding: '10px 0', borderTop: i ? `1px solid ${C.rowLine}` : undefined }}
              >
                <div style={{ fontSize: T.sm, color: C.muted }}>
                  {c.topic}: {c.what}
                </div>
                <div style={{ ...NUM, overflowWrap: 'anywhere' }}>
                  {c.before} เป็น <span style={{ fontWeight: W.strong, color: C.ink }}>{c.after}</span>
                </div>
              </li>
            ))}
          </ul>
        }
        confirmLabel="เผยแพร่"
        busy={busy}
        error={<WarnSlot msg={refused} lines={3} />}
        onConfirm={() => void publish()}
        onClose={() => setAsking(false)}
      />
      <Toast msg={toast} onClose={clearToast} />
    </ChecksContext>
  );
}
