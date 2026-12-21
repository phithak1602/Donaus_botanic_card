// AdminFinance (/admin/finance, admin only) · design: handoff/design/screens/AdminFinance.dc.html (docs/02, docs/08).
// Period (วันนี้ ▾) + CSV of the open tab · numbers of the period (sales, refunds, shop discounts, unpaid now) ·
// tabs: orders (search / status filter; buyer opens the order: invoice, runs, refunds, "invoice received"; คืนเงิน
// opens the refund form: full or unused seats), refunds (to do + done), names on the boards (reported, decided in
// AdminReview) · aside: player search by phone / nickname (masked phone) + manual GP change with a reason.
// Reports never count pending orders as sales (server).
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { AdminCsvType, AdminOrderRow, FinanceRange, OrderFilter } from '@bcq/shared';
import {
  csvUrl,
  useAdminOrders,
  useAdminRefunds,
  useFinanceSummary,
  useRefundCandidates,
  useReportedNames,
} from '@/api/adminFinance';
import { AdminShell, useSessionExpired, useShellHead } from '../_shared/AdminShell';
import { Toast, useToast } from '../_shared/Toast';
import Choice from '../_shared/Choice';
import { C, NUM, T, W } from '../_shared/ui';
import {
  Button,
  Card,
  EmptyState,
  LoadError,
  Panel,
  Pill,
  SkeletonRows,
  StatTile,
  TableWrap,
  Th,
  buttonStyle,
  cardStyle,
  inputStyle,
  tdStyle,
  tabStyle,
} from '../_shared/kit';
import { METHOD_TH, STATUS_PILL, bkkDate, bkkDateTime, buyerName, fmt, money, orderKind } from './format';
import { OrderDialog, RefundDialog } from './OrderDialogs';
import { PlayerPanel } from './PlayerPanel';

export default function AdminFinance() {
  return (
    <AdminShell active="finance" role="admin" title="การเงิน">
      <Finance />
    </AdminShell>
  );
}

type Tab = 'orders' | 'refunds' | 'names';
type Period = 'today' | 'yesterday' | 'week' | 'month';

const PERIOD_LABEL: Record<Period, [menu: string, kpi: string]> = {
  today: ['วันนี้', 'วันนี้'],
  yesterday: ['เมื่อวาน', 'เมื่อวาน'],
  week: ['7 วันล่าสุด', ' 7 วันล่าสุด'],
  month: ['เดือนนี้', 'เดือนนี้'],
};

const asPeriod = (v: string | null): Period => (v != null && v in PERIOD_LABEL ? (v as Period) : 'today');
const asFilter = (v: string | null): OrderFilter => (v != null && v in FILTER_LABEL ? (v as OrderFilter) : 'all');

function addDays(ymd: string, n: number) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function rangeOf(p: Period): Partial<FinanceRange> {
  const today = bkkDate(new Date().toISOString());
  if (p === 'today') return {};
  if (p === 'yesterday') return { from: addDays(today, -1), to: addDays(today, -1) };
  if (p === 'week') return { from: addDays(today, -6), to: today };
  return { from: `${today.slice(0, 8)}01`, to: today };
}

const linkBtn: CSSProperties = {
  border: 0,
  padding: 0,
  background: 'none',
  font: 'inherit',
  color: 'inherit',
  textAlign: 'left',
  cursor: 'pointer',
};
const listRow: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 10,
  padding: '10px 0',
  borderBottom: `1px solid ${C.rowLine}`,
  fontSize: T.sm,
  lineHeight: 1.6,
};
const h3Style: CSSProperties = { margin: 0, fontWeight: W.strong, fontSize: T.md, lineHeight: 1.6, color: C.ink };
const noteStyle: CSSProperties = { margin: 0, fontSize: T.sm, lineHeight: 1.6, color: C.muted };

function Finance() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'refunds' ? 'refunds' : params.get('tab') === 'names' ? 'names' : 'orders';
  const setFilters = useCallback(
    (next: Record<string, string | null>) =>
      setParams(
        (prev) => {
          const out = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(next)) {
            if (v == null || v === '') out.delete(k);
            else out.set(k, v);
          }
          return out;
        },
        { replace: true },
      ),
    [setParams],
  );
  const setTab = (t: Tab) => {
    setText('');
    setFilters({ tab: t === 'orders' ? null : t, status: null, q: null, page: null });
  };
  const period = asPeriod(params.get('period'));
  const setPeriod = (p: Period) => setFilters({ period: p === 'today' ? null : p, page: null });
  const range = useMemo(() => rangeOf(period), [period]);
  const summary = useFinanceSummary(range);
  useSessionExpired(summary.error);
  const [toast, showToast, clearToast] = useToast();
  const [openId, setOpenId] = useState<number | null>(null);
  const [refundFor, setRefundFor] = useState<AdminOrderRow | null>(null);
  const status = asFilter(params.get('status'));
  const setStatus = (f: OrderFilter) => setFilters({ status: f === 'all' ? null : f, page: null });
  const q = params.get('q') ?? '';
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1);
  const [text, setText] = useState(q);
  useEffect(() => {
    const t = setTimeout(() => {
      if (text.trim() !== q) setFilters({ q: text.trim() || null, page: null });
    }, 300);
    return () => clearTimeout(t);
  }, [text, q, setFilters]);

  const s = summary.data;
  useShellHead({ updatedAt: summary.dataUpdatedAt || undefined });
  const kpiLabel = PERIOD_LABEL[period][1];
  const csvType: AdminCsvType = tab === 'refunds' ? 'refunds' : 'orders';

  const kpis: [string, string, string][] = s
    ? [
        [`ยอดขาย${kpiLabel}`, `${money(s.sales.amount)} บาท`, `${fmt(s.sales.seats)} รอบ`],
        ['คืนเงิน', `${fmt(s.refunds.count)} รายการ`, `${money(s.refunds.amount)} บาท`],
        ['ส่วนลดที่ร้านใช้', `${money(s.discounts.baht)} บาท`, `${fmt(s.discounts.gp)} GP`],
        [
          'รอชำระ',
          `${fmt(s.awaiting.count)} รายการ`,
          s.awaiting.count
            ? s.awaiting.methods.map((m) => METHOD_TH[m]).join(', ') +
              (s.awaiting.overdue_invoices ? ` เกินกำหนด ${s.awaiting.overdue_invoices}` : '')
            : 'ไม่มี',
        ],
      ]
    : [];

  return (
    <>
      <Panel
        label="ช่วงเวลา"
        note="ยอดรวมด้านล่างและไฟล์ CSV ใช้ช่วงเวลานี้"
        actions={
          <>
            <Choice
              label="ช่วงเวลา"
              value={period}
              onChange={setPeriod}
              style={{ width: 160 }}
              options={(Object.keys(PERIOD_LABEL) as Period[]).map((p) => ({ value: p, label: PERIOD_LABEL[p][0] }))}
            />
            <a
              href={csvUrl(csvType, range)}
              download
              style={buttonStyle('secondary')}
              title={tab === 'refunds' ? 'ส่งออกรายการคืนเงินของช่วงนี้' : 'ส่งออกคำสั่งซื้อของช่วงนี้'}
            >
              ส่งออก CSV
            </a>
          </>
        }
      />

      {summary.isError ? (
        <LoadError error={summary.error} onRetry={() => summary.refetch()} retrying={summary.isFetching} />
      ) : null}
      {s || summary.isPending ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
          {s
            ? kpis.map(([label, value, sub]) => <StatTile key={label} label={label} value={value} sub={sub} />)
            : [0, 1, 2, 3].map((i) => <StatTile key={i} label="กำลังโหลด" value="" loading />)}
        </div>
      ) : null}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
        <section
          aria-label="รายการ"
          style={{ ...cardStyle, flex: '3 1 560px', display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <div
            role="tablist"
            aria-label="มุมมอง"
            style={{ display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap' }}
          >
            {(
              [
                ['orders', 'คำสั่งซื้อ'],
                ['refunds', 'คืนเงิน'],
                ['names', 'ชื่อในอันดับ'],
              ] as [Tab, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                style={tabStyle(tab === k)}
              >
                {label}
              </button>
            ))}
            {tab === 'orders' ? (
              <div
                style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginLeft: 'auto', flex: '0 1 auto', minWidth: 0 }}
              >
                <input
                  type="search"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="ชื่อ / เบอร์ / เลขคำสั่งซื้อ"
                  aria-label="ค้นหาคำสั่งซื้อ"
                  style={{ ...inputStyle, flex: '1 1 180px', width: 220, minWidth: 0 }}
                />
                <Choice
                  label="สถานะคำสั่งซื้อ"
                  value={status}
                  onChange={setStatus}
                  style={{ width: 150 }}
                  options={(Object.keys(FILTER_LABEL) as OrderFilter[]).map((f) => ({
                    value: f,
                    label: FILTER_LABEL[f],
                  }))}
                />
              </div>
            ) : null}
          </div>
          {tab === 'orders' ? (
            <Orders
              range={range}
              status={status}
              q={q}
              page={page}
              onPage={(p) => setFilters({ page: p > 1 ? String(p) : null })}
              onOpen={setOpenId}
              onRefund={setRefundFor}
            />
          ) : tab === 'refunds' ? (
            <Refunds range={range} onOpen={setOpenId} onRefund={setRefundFor} />
          ) : (
            <Names />
          )}
        </section>
        <aside style={{ flex: '1 1 320px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <PlayerPanel onToast={showToast} />
          <ReportedAside />
        </aside>
      </div>

      <OrderDialog
        id={openId}
        onClose={() => setOpenId(null)}
        onRefund={(o) => {
          setOpenId(null);
          setRefundFor(o);
        }}
        onToast={showToast}
      />
      <RefundDialog order={refundFor} onClose={() => setRefundFor(null)} onDone={(t) => showToast('ok', t)} />
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}

function StatusPill({ o }: { o: AdminOrderRow }) {
  const [label, tone] = STATUS_PILL[o.status];
  return (
    <Pill tone={tone} title={o.invoice_overdue ? `เกินกำหนดชำระ ${o.invoice_due}` : undefined}>
      {label}
      {o.invoice_overdue ? ' เกินกำหนด' : ''}
    </Pill>
  );
}

function OrderTable({
  rows,
  onOpen,
  onRefund,
}: {
  rows: AdminOrderRow[];
  onOpen: (id: number) => void;
  onRefund: (o: AdminOrderRow) => void;
}) {
  return (
    <TableWrap label="คำสั่งซื้อ" minWidth={680}>
      <thead>
        <tr>
          <Th>วันที่ เวลา</Th>
          <Th>ผู้ซื้อ</Th>
          <Th align="right">ยอด</Th>
          <Th>ช่องทาง</Th>
          <Th>สถานะ</Th>
          <Th>
            <span className="sr-only">ทำรายการ</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((o) => (
          <tr key={o.id}>
            <td style={{ ...tdStyle(), whiteSpace: 'nowrap' }}>{bkkDateTime(o.created_at)}</td>
            <td style={tdStyle()}>
              <button
                type="button"
                onClick={() => onOpen(o.id)}
                aria-label={`ดูคำสั่งซื้อ ${o.order_code} ของ ${buyerName(o)}`}
                style={{ ...linkBtn, minWidth: 96, fontWeight: W.strong, color: C.green }}
              >
                {buyerName(o)}
              </button>
              <span style={{ display: 'block', color: C.muted, fontSize: T.sm, whiteSpace: 'nowrap' }}>
                {orderKind(o)}
              </span>
            </td>
            <td style={{ ...tdStyle('right'), whiteSpace: 'nowrap' }}>
              <span style={{ fontWeight: W.strong }}>{money(o.amount)} บาท</span>
              {o.refunded_amount > 0 && o.status === 'partially_refunded' ? (
                <span style={{ display: 'block', color: C.muted, fontSize: T.xs }}>คืน {fmt(o.refunded_amount)}</span>
              ) : null}
            </td>
            <td style={tdStyle()}>{METHOD_TH[o.method]}</td>
            <td style={tdStyle()}>
              <StatusPill o={o} />
            </td>
            <td style={tdStyle('right')}>
              {o.status === 'paid' || o.status === 'partially_refunded' ? (
                <Button size="sm" onClick={() => onRefund(o)} aria-label={`คืนเงิน ${o.order_code}`}>
                  คืนเงิน
                </Button>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}

const FILTER_LABEL: Record<OrderFilter, string> = {
  all: 'ทุกสถานะ',
  paid: 'ชำระแล้ว',
  awaiting: 'รอชำระ',
  refunded: 'คืนเงิน',
  failed: 'ไม่สำเร็จ',
};

function Orders({
  range,
  status,
  q,
  page,
  onPage,
  onOpen,
  onRefund,
}: {
  range: Partial<FinanceRange>;
  status: OrderFilter;
  q: string;
  page: number;
  onPage: (p: number) => void;
  onOpen: (id: number) => void;
  onRefund: (o: AdminOrderRow) => void;
}) {
  const list = useAdminOrders({ ...range, status, q, page });
  useSessionExpired(list.error);
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.per_page)) : 1;
  const rows = list.data?.rows ?? [];
  const filtered = Boolean(q) || status !== 'all';
  return (
    <>
      {list.isError ? <LoadError error={list.error} onRetry={() => list.refetch()} retrying={list.isFetching} /> : null}
      {rows.length ? (
        <OrderTable rows={rows} onOpen={onOpen} onRefund={onRefund} />
      ) : list.isPending ? (
        <SkeletonRows rows={8} />
      ) : list.isError ? null : (
        <EmptyState
          title={filtered ? 'ไม่พบคำสั่งซื้อที่ตรงกับการค้นหา' : 'ยังไม่มีคำสั่งซื้อในช่วงนี้'}
          hint={filtered ? 'ลองเปลี่ยนคำค้นหรือเลือกทุกสถานะ' : 'เลือกช่วงเวลาอื่นจากเมนูช่วงเวลาด้านบน'}
        />
      )}
      {pages > 1 ? (
        <div
          style={{
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            justifyContent: 'flex-end',
            fontSize: T.sm,
            lineHeight: 1.6,
            ...NUM,
          }}
        >
          <Button size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            ‹ ก่อนหน้า
          </Button>
          <span>
            หน้า {page}/{pages} จากทั้งหมด {fmt(list.data?.total)} รายการ
          </span>
          <Button size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
            ถัดไป ›
          </Button>
        </div>
      ) : null}
    </>
  );
}

const WHY_TH = { duplicate: 'จ่ายซ้ำ (มีอีกรอบในวันเดียวกัน)', after_close: 'จ่ายหลังสวนปิด' } as const;

function Refunds({
  range,
  onOpen,
  onRefund,
}: {
  range: Partial<FinanceRange>;
  onOpen: (id: number) => void;
  onRefund: (o: AdminOrderRow) => void;
}) {
  const todo = useRefundCandidates();
  const done = useAdminRefunds(range);
  useSessionExpired(todo.error ?? done.error);
  const doneRows = done.data?.rows ?? [];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <h2 style={h3Style}>รอคืนเงิน</h2>
        <p style={noteStyle}>รอบที่จ่ายแล้วแต่ใช้ไม่ได้และยังไม่มีใครเช็กอิน คืนเต็มจำนวนได้ ที่นั่งกลุ่มที่ไม่ได้ใช้คืนได้จากปุ่มคืนเงินของคำสั่งซื้อ</p>
        {todo.isError ? (
          <LoadError error={todo.error} onRetry={() => todo.refetch()} retrying={todo.isFetching} />
        ) : null}
        {todo.data?.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', borderTop: `1px solid ${C.rowLine}` }}>
            {todo.data.map((c) => (
              <div key={c.order.id} style={listRow}>
                <button type="button" onClick={() => onOpen(c.order.id)} style={linkBtn}>
                  <b style={{ fontWeight: W.strong }}>{buyerName(c.order)}</b> {orderKind(c.order)}{' '}
                  <span style={NUM}>{money(c.order.amount)} บาท</span>{' '}
                  <span style={{ color: C.danger }}>{WHY_TH[c.why]}</span>
                </button>
                <Button size="sm" onClick={() => onRefund(c.order)}>
                  คืนเงิน
                </Button>
              </div>
            ))}
          </div>
        ) : todo.isPending ? (
          <SkeletonRows rows={2} />
        ) : todo.isError ? null : (
          <EmptyState title="ไม่มีรายการที่รอคืนเงิน" hint="รอบที่จ่ายแล้วแต่ใช้ไม่ได้จะขึ้นที่นี่ให้คืนเงิน" />
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <h2 style={h3Style}>คืนเงินแล้ว</h2>
        {done.isError ? (
          <LoadError error={done.error} onRetry={() => done.refetch()} retrying={done.isFetching} />
        ) : null}
        {doneRows.length ? (
          <TableWrap label="คืนเงินแล้ว" minWidth={680}>
            <thead>
              <tr>
                <Th>วันที่ เวลา</Th>
                <Th>คำสั่งซื้อ</Th>
                <Th>แบบ</Th>
                <Th align="right">ยอด</Th>
                <Th>เหตุผล</Th>
                <Th>ผู้ทำรายการ</Th>
              </tr>
            </thead>
            <tbody>
              {doneRows.map((f) => (
                <tr key={f.id}>
                  <td style={{ ...tdStyle(), whiteSpace: 'nowrap' }}>{bkkDateTime(f.created_at)}</td>
                  <td style={tdStyle()}>
                    <button type="button" onClick={() => onOpen(f.order_id)} style={{ ...linkBtn, color: C.green }}>
                      {f.buyer_nickname} {f.order_code}
                    </button>
                  </td>
                  <td style={tdStyle()}>
                    {f.kind === 'full' ? 'เต็มจำนวน' : `${fmt(f.seats)} ที่นั่ง`}
                    {f.outage ? ' ระบบล่ม' : ''}
                  </td>
                  <td style={{ ...tdStyle('right'), whiteSpace: 'nowrap' }}>
                    <span style={{ fontWeight: W.strong }}>{money(f.amount)} บาท</span>
                    {f.gp_reversed ? (
                      <span style={{ display: 'block', color: C.muted, fontSize: T.xs }}>{fmt(f.gp_reversed)} GP</span>
                    ) : null}
                  </td>
                  <td style={{ ...tdStyle(), maxWidth: 220 }}>{f.reason}</td>
                  <td style={tdStyle()}>{f.staff_name}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        ) : done.isPending ? (
          <SkeletonRows rows={4} />
        ) : done.isError ? null : (
          <EmptyState title="ยังไม่มีการคืนเงินในช่วงนี้" hint="เลือกช่วงเวลาอื่นจากเมนูช่วงเวลาด้านบน" />
        )}
      </div>
    </div>
  );
}

function reportLine(n: { kind: 'user' | 'group'; id: number; reason: string | null }) {
  return `${n.kind === 'user' ? 'ชื่อเล่น' : 'ชื่อกลุ่ม'} #${n.id} ${n.reason?.trim() || 'ไม่ระบุเหตุผล'}`;
}

function Names() {
  const names = useReportedNames();
  const list = names.data ?? [];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <p style={noteStyle}>ชื่อที่ถูกรายงานซ่อนจากกระดานคะแนนทันทีระหว่างรอตรวจ ตัดสินใช้ได้/เปลี่ยนเป็นชื่อสุ่มที่หน้าตรวจสอบ</p>
      {names.isError ? (
        <LoadError error={names.error} onRetry={() => names.refetch()} retrying={names.isFetching} />
      ) : null}
      {list.length ? (
        <div style={{ display: 'flex', flexDirection: 'column', borderTop: `1px solid ${C.rowLine}` }}>
          {list.map((n) => (
            <div key={`${n.kind}${n.id}`} style={listRow}>
              <span>
                <b style={{ fontWeight: W.strong }}>{n.name}</b> {reportLine(n)} รายงาน{' '}
                <span style={NUM}>{fmt(n.reports)}</span> ครั้ง
              </span>
              <Link to="/admin/review" style={buttonStyle('secondary', 'sm')}>
                ตรวจ
              </Link>
            </div>
          ))}
        </div>
      ) : names.isPending ? (
        <SkeletonRows rows={3} />
      ) : names.isError ? null : (
        <EmptyState title="ไม่มีชื่อที่รอตรวจ" hint="ชื่อที่ผู้เล่นรายงานจะขึ้นที่นี่และที่หน้าตรวจสอบ" />
      )}
    </div>
  );
}

function ReportedAside() {
  const names = useReportedNames();
  const list = names.data ?? [];
  return (
    <Card title="ชื่อที่ถูกรายงาน" style={{ gap: 8 }}>
      {names.isError ? (
        <LoadError error={names.error} onRetry={() => names.refetch()} retrying={names.isFetching} />
      ) : null}
      {list.length ? (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {list.slice(0, 5).map((n, i) => (
            <div
              key={`${n.kind}${n.id}`}
              style={{ ...listRow, borderBottom: i === Math.min(list.length, 5) - 1 ? 'none' : listRow.borderBottom }}
            >
              <span title={n.name} style={{ minWidth: 0 }}>
                {reportLine(n)}
              </span>
              <Link to="/admin/review" style={{ ...buttonStyle('secondary', 'sm'), color: C.danger }}>
                ซ่อนอยู่: ตรวจ
              </Link>
            </div>
          ))}
        </div>
      ) : names.isPending ? (
        <SkeletonRows rows={3} />
      ) : names.isError ? null : (
        <EmptyState title="ไม่มีชื่อที่รอตรวจ" hint="ชื่อที่ผู้เล่นรายงานจะซ่อนจากกระดานและขึ้นที่นี่" />
      )}
    </Card>
  );
}
