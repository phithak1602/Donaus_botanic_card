import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { AdminPlayerListRow, AdminPlayersPage } from '@bcq/shared';
import { useAdminPlayers, usePlayersSummary } from '@/api/adminPlayers';
import { useSessionExpired } from '../_shared/AdminShell';
import { Icon } from '../_shared/icons';
import { Toast, useToast } from '../_shared/Toast';
import { C, NUM, RADIUS, T, W } from '../_shared/ui';
import {
  AdminShell,
  Button,
  CheckBox,
  EmptyState,
  LoadError,
  ManageMenu,
  NumberStrip,
  Pager,
  Panel,
  SearchField,
  SkeletonRows,
  TOURS,
  TableWrap,
  Tabs,
  Th,
  cellKey,
  tdStyle,
  useShellHead,
  useTab,
} from '../_shared/kit';
import DeleteDialog from './DeleteDialog';
import GpDialog from './GpDialog';
import LeftoverPin from './LeftoverPin';
import TempPinDialog from './TempPinDialog';
import { AGE_TH, isFullPhone, lastPlayText, num } from './text';

const SEARCH_DELAY_MS = 350;
const TABS = [
  { key: 'today', label: 'เล่นวันนี้' },
  { key: 'all', label: 'ทั้งหมด' },
] as const;

type Ask = { kind: 'pin' | 'gp'; player: AdminPlayerListRow } | { kind: 'delete' } | null;

export default function AdminPlayers() {
  return (
    <AdminShell active="players" title="ผู้เล่น" tour={TOURS.players}>
      <Players />
    </AdminShell>
  );
}

function Summary() {
  const summary = usePlayersSummary();
  const s = summary.data;
  const n = (v: number | undefined, unit: string) => (v === undefined ? 'ไม่ทราบ' : `${num(v)} ${unit}`);
  return (
    <NumberStrip
      label="ผู้เล่นทั้งหมด"
      value={s ? num(s.total) : '0'}
      unit="คน"
      loading={!s}
      extra={
        summary.isError ? (
          <LoadError error={summary.error} onRetry={() => void summary.refetch()} retrying={summary.isFetching} />
        ) : null
      }
      items={[
        {
          label: 'สมัครวันนี้',
          value: n(s?.new_today, 'คน'),
          sub: `เมื่อวาน ${n(s?.new_yesterday, 'คน')}`,
        },
        { label: 'เด็กต่ำกว่า 15 ปี', value: n(s?.under15, 'คน'), sub: 'ต้องมีผู้ปกครองยินยอม' },
        {
          label: 'GP ที่ยังไม่ได้ใช้',
          value: n(s?.gp_unused, 'GP'),
          sub: `เฉลี่ยคนละ ${n(s?.total ? Math.round(s.gp_unused / s.total) : 0, 'GP')}`,
        },
        { label: 'รหัสชั่วคราวที่รอใช้', value: n(s?.temp_codes, 'คน'), sub: 'รหัสมีอายุ 15 นาที' },
      ]}
    />
  );
}

function Players() {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useTab(['today', 'all'], 'today');
  const search = params.get('q') ?? '';
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1);
  const [text, setText] = useState(search);
  const [picked, setPicked] = useState<{ view: string; ids: ReadonlySet<number> }>({ view: '', ids: new Set() });
  const [ask, setAsk] = useState<Ask>(null);
  const [toast, showToast, clearToast] = useToast();
  const list = useAdminPlayers(tab, search, page);
  useSessionExpired(list.error);
  useShellHead({ updatedAt: list.dataUpdatedAt || undefined });

  const go = (change: { q?: string; page?: number }) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (change.q !== undefined) {
          if (change.q) next.set('q', change.q);
          else next.delete('q');
          next.delete('page');
        }
        if (change.page !== undefined) {
          if (change.page > 1) next.set('page', String(change.page));
          else next.delete('page');
        }
        return next;
      },
      { replace: true, preventScrollReset: true },
    );

  useEffect(() => {
    const q = text.trim();
    if (q === search) return;
    const timer = setTimeout(() => go({ q }), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  });

  const data = list.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.per_page)) : 1;
  const tooFar = data !== undefined && !list.isPlaceholderData && page > pages;
  useEffect(() => {
    if (tooFar) go({ page: pages });
  });

  const view = `${tab}|${search}|${page}`;
  const rows = data?.rows ?? [];
  const chosen = picked.view === view ? rows.filter((r) => picked.ids.has(r.id)) : [];
  const choose = (ids: number[]) => setPicked({ view, ids: new Set(ids) });
  const toggle = (id: number, on: boolean) => {
    const ids = chosen.map((r) => r.id).filter((x) => x !== id);
    choose(on ? [...ids, id] : ids);
  };

  return (
    <>
      <Summary />
      <Tabs label="ผู้เล่น" tabs={TABS} value={tab} onChange={setTab} />
      <Panel attached label="รายชื่อผู้เล่น">
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <div style={{ flex: '1 1 260px', display: 'flex', alignItems: 'center', gap: 4, height: 48 }}>
            {chosen.length ? (
              <>
                <button
                  type="button"
                  className="admin-dots"
                  aria-label="ยกเลิกการเลือก"
                  title="ยกเลิกการเลือก"
                  onClick={() => choose([])}
                  style={{
                    flex: 'none',
                    width: 44,
                    height: 44,
                    marginLeft: -11,
                    padding: 0,
                    border: 0,
                    borderRadius: RADIUS.pill,
                    background: 'transparent',
                    color: C.label,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <Icon name="close" />
                </button>
                <span
                  role="status"
                  style={{ ...NUM, minWidth: 96, fontWeight: W.strong, color: C.ink, whiteSpace: 'nowrap' }}
                >
                  {`เลือก ${num(chosen.length)} คน`}
                </span>
                <Button tone="softDanger" size="sm" aria-haspopup="dialog" onClick={() => setAsk({ kind: 'delete' })}>
                  ลบผู้เล่น
                </Button>
              </>
            ) : (
              <span style={{ fontSize: T.sm, color: C.muted }}>คนที่เล่นล่าสุดอยู่บน</span>
            )}
          </div>
          <SearchField
            label="หาผู้เล่นด้วยเบอร์โทรหรือชื่อเล่น"
            placeholder="เบอร์โทร หรือชื่อเล่น"
            value={text}
            onChange={setText}
          />
        </div>
        {list.isError ? (
          <LoadError error={list.error} onRetry={() => void list.refetch()} retrying={list.isFetching} />
        ) : null}
        {!data ? (
          list.isError ? null : (
            <SkeletonRows rows={8} height={56} label="กำลังโหลดรายชื่อผู้เล่น" />
          )
        ) : rows.length ? (
          <PlayerTable
            rows={rows}
            chosen={chosen}
            onToggle={toggle}
            onAll={(on) => choose(on ? rows.map((r) => r.id) : [])}
            onPin={(player) => setAsk({ kind: 'pin', player })}
            onGp={(player) => setAsk({ kind: 'gp', player })}
          />
        ) : (
          <NoPlayers data={data} onAll={() => setTab('all')} onToast={showToast} />
        )}
        {data && pages > 1 ? (
          <Pager
            page={page}
            pages={pages}
            onPage={(p) => go({ page: p })}
            total={data.total}
            perPage={data.per_page}
            unit="คน"
          />
        ) : null}
      </Panel>
      <TempPinDialog player={ask?.kind === 'pin' ? ask.player : null} onClose={() => setAsk(null)} />
      <GpDialog
        player={ask?.kind === 'gp' ? ask.player : null}
        max={data?.gp_adjust_max ?? 0}
        onClose={() => setAsk(null)}
        onDone={(message) => showToast('ok', message)}
      />
      <DeleteDialog
        open={ask?.kind === 'delete'}
        players={chosen}
        onClose={() => setAsk(null)}
        onDone={(message) => {
          choose([]);
          showToast('ok', message);
        }}
      />
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}

interface PlayerTableProps {
  rows: AdminPlayerListRow[];
  chosen: AdminPlayerListRow[];
  onToggle: (id: number, on: boolean) => void;
  onAll: (on: boolean) => void;
  onPin: (player: AdminPlayerListRow) => void;
  onGp: (player: AdminPlayerListRow) => void;
}

const checkCell = { ...tdStyle(), width: 56, padding: '6px 0' };
const nameCell = { ...cellKey(), paddingLeft: 0 };

function PlayerTable({ rows, chosen, onToggle, onAll, onPin, onGp }: PlayerTableProps) {
  const all = chosen.length === rows.length;
  return (
    <TableWrap label="รายชื่อผู้เล่น" minWidth={620} maxHeight="none">
      <colgroup>
        <col style={{ width: 56 }} />
        <col style={{ width: '38%' }} />
        <col style={{ width: '28%' }} />
        <col style={{ width: '14%' }} />
        <col />
      </colgroup>
      <thead>
        <tr>
          <Th style={{ padding: 0 }}>
            <CheckBox checked={all} some={chosen.length > 0} label="เลือกทั้งหน้า" onChange={onAll} />
          </Th>
          <Th style={{ paddingLeft: 0 }}>ผู้เล่น</Th>
          <Th>เล่นล่าสุด</Th>
          <Th align="right">GP</Th>
          <Th align="right" className="admin-cell-end">
            <span className="sr-only">จัดการ</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => {
          const on = chosen.includes(p);
          return (
            <tr key={p.id} data-picked={on ? '' : undefined}>
              <td style={checkCell}>
                <CheckBox checked={on} label={`เลือก ${p.nickname}`} onChange={(v) => onToggle(p.id, v)} />
              </td>
              <td style={nameCell}>
                <div>{p.nickname}</div>
                <div style={{ fontSize: T.sm, fontWeight: W.regular, color: C.muted }}>
                  {AGE_TH[p.age_group]} <span style={{ ...NUM, whiteSpace: 'nowrap' }}>{p.phone_masked}</span>
                </div>
              </td>
              <td style={{ ...tdStyle(), whiteSpace: 'nowrap' }}>{lastPlayText(p.last_play_at)}</td>
              <td style={tdStyle('right')}>{num(p.gp)}</td>
              <td className="admin-cell-end" style={tdStyle('right')}>
                <ManageMenu
                  label={`จัดการ ${p.nickname}`}
                  items={[
                    { label: 'ออกรหัสชั่วคราว', icon: 'key', onSelect: () => onPin(p) },
                    { label: 'ปรับแต้ม GP', icon: 'plus', onSelect: () => onGp(p) },
                  ]}
                />
              </td>
            </tr>
          );
        })}
      </tbody>
    </TableWrap>
  );
}

interface NoPlayersProps {
  data: AdminPlayersPage;
  onAll: () => void;
  onToast: (kind: 'ok' | 'err', text: string) => void;
}

function NoPlayers({ data, onAll, onToast }: NoPlayersProps) {
  if (data.scope === 'today')
    return data.q ? (
      <EmptyState
        title="คนที่เล่นวันนี้ไม่มีเบอร์หรือชื่อนี้"
        hint="คนที่เคยเล่นวันอื่นอยู่ในแท็บทั้งหมด"
        action={<Button onClick={onAll}>ค้นในทั้งหมด</Button>}
      />
    ) : (
      <EmptyState title="วันนี้ยังไม่มีคนเล่น" hint="เมื่อมีคนเริ่มเล่น ชื่อจะขึ้นที่นี่ ถ้าหาคนเก่าให้เปิดแท็บทั้งหมด" />
    );
  if (!data.q) return <EmptyState title="ยังไม่มีผู้เล่น" hint="เมื่อมีคนสมัครเล่น ชื่อจะขึ้นที่นี่" />;
  const none = <EmptyState title="ไม่พบผู้เล่น" hint="ลองพิมพ์เบอร์โทรเต็ม เลข 4 ตัวท้าย หรือบางส่วนของชื่อเล่น" />;
  return isFullPhone(data.q) ? <LeftoverPin phone={data.q} fallback={none} onToast={onToast} /> : none;
}
