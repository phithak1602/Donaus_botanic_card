// AdminFinance (/admin/finance, admin only) · design: handoff/design/screens/AdminFinance.dc.html (docs/02, docs/08).
// Period (วันนี้ ▾) + CSV of the open tab · numbers of the period (sales, refunds, shop discounts, unpaid now) ·
// tabs: orders (search / status filter; buyer opens the order: invoice, runs, refunds, "invoice received"; คืนเงิน
// opens the refund form: full or unused seats), refunds (to do + done), names on the boards (reported, decided in
// AdminReview) · aside: player search by phone / nickname (masked phone) + manual GP change with a reason.
// Reports never count pending orders as sales (server).
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { AdminCsvType, AdminOrderRow, FinanceRange, OrderFilter } from '@bcq/shared';
import {
  csvUrl,
  useAdminOrders,
  useAdminRefunds,
  useFinanceSummary,
  useRefundCandidates,
  useReportedNames,
  useReviewBadge,
} from '@/api/adminFinance';
import { AdminShell, ErrorLine, useSessionExpired } from '../_shared/AdminShell';
import { Toast, useToast } from '../_shared/Toast';
import { C, HEAD, SANS, btnOutline, field } from '../_shared/ui';
import { METHOD_TH, STATUS_PILL, bkkDate, bkkDateTime, buyerName, fmt, money, orderKind } from './format';
import { OrderDialog, RefundDialog } from './OrderDialogs';
import { PlayerPanel } from './PlayerPanel';

export default function AdminFinance() {
  const badge = useReviewBadge();
  return (
    <AdminShell active="finance" role="admin" title="การเงินและผู้เล่น" reviewCount={badge}>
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

const PERIOD_MENU = Object.fromEntries(Object.entries(PERIOD_LABEL).map(([k, v]) => [k, v[0]])) as Record<Period, string>;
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

// line heights reproduce the design's box sizes (its screenshot used the system fallback fonts)
const panel: CSSProperties = { background: '#FFFFFF', borderRadius: 16, padding: '18px 20px', boxSizing: 'border-box' };
const headBtn: CSSProperties = { ...btnOutline, display: 'inline-flex', alignItems: 'center', boxSizing: 'border-box' };
const th: CSSProperties = { fontWeight: 500, padding: '8px 6px', lineHeight: '20px' };
const smallBtn: CSSProperties = { ...btnOutline, height: 32, fontSize: 13 };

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
  const kpiLabel = PERIOD_LABEL[period][1];
  const csvType: AdminCsvType = tab === 'refunds' ? 'refunds' : 'orders';

  const kpis: [string, string, string][] = s
    ? [
        [`ยอดขาย${kpiLabel}`, `${money(s.sales.amount)} ฿`, `${fmt(s.sales.seats)} รอบ`],
        ['คืนเงิน', `${fmt(s.refunds.count)} รายการ`, `${money(s.refunds.amount)} ฿`],
        ['ส่วนลดที่ร้านใช้', `${money(s.discounts.baht)} ฿`, `${fmt(s.discounts.gp)} GP`],
        [
          'รอชำระ',
          `${fmt(s.awaiting.count)} รายการ`,
          s.awaiting.count
            ? s.awaiting.methods.map((m) => METHOD_TH[m]).join(' · ') + (s.awaiting.overdue_invoices ? ` · เกินกำหนด ${s.awaiting.overdue_invoices}` : '')
            : 'ไม่มี',
        ],
      ]
    : [];

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <h1 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 26, lineHeight: '42px' }}>การเงินและผู้เล่น</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <MenuSelect value={period} options={PERIOD_MENU} onChange={setPeriod} label="ช่วงเวลา" />
          <a href={csvUrl(csvType, range)} download style={headBtn} title={tab === 'refunds' ? 'ส่งออกรายการคืนเงินของช่วงนี้' : 'ส่งออกคำสั่งซื้อของช่วงนี้'}>
            ส่งออก CSV
          </a>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        {kpis.map(([label, value, sub]) => (
          <div key={label} style={{ ...panel, flex: '1 1 180px' }}>
            <div style={{ fontSize: 13.5, lineHeight: '22px', color: C.muted }}>{label}</div>
            <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 26, lineHeight: '42px' }}>{value}</div>
            <div style={{ fontSize: 13, lineHeight: '20px', color: C.muted }}>{sub}</div>
          </div>
        ))}
        {summary.isError ? <ErrorLine error={summary.error} /> : null}
        {summary.isPending ? <div style={{ color: C.muted }}>กำลังโหลด…</div> : null}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
        <section aria-label="รายการ" style={{ ...panel, flex: '3 1 560px', minWidth: 0 }}>
          <div role="tablist" aria-label="มุมมอง" style={{ display: 'flex', gap: 6, marginBottom: 12, alignItems: 'center', flexWrap: 'wrap' }}>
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
                style={
                  tab === k
                    ? { ...btnOutline, border: 'none', background: C.ink, color: C.cream, padding: '0 16px' }
                    : btnOutline
                }
              >
                {label}
              </button>
            ))}
            {tab === 'orders' ? (
              // search + status filter: not in the design (its tab row has room on the right)
              <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
                <input
                  type="search"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="ชื่อ / เบอร์ / เลขคำสั่งซื้อ"
                  aria-label="ค้นหาคำสั่งซื้อ"
                  style={{ ...field, width: 220 }}
                />
                <MenuSelect value={status} options={FILTER_LABEL} onChange={setStatus} label="สถานะคำสั่งซื้อ" width={130} />
              </div>
            ) : null}
          </div>
          {tab === 'orders' ? (
            <Orders range={range} status={status} q={q} page={page} onPage={(p) => setFilters({ page: p > 1 ? String(p) : null })} onOpen={setOpenId} onRefund={setRefundFor} />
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

function MenuSelect<T extends string>({ value, options, onChange, label, width }: { value: T; options: Record<T, string>; onChange: (v: T) => void; label: string; width?: number }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${options[value]}`} onClick={() => setOpen((o) => !o)} style={{ ...headBtn, width, justifyContent: 'space-between', gap: 6 }}>
        <span>{options[value]}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open ? (
        <ul
          role="listbox"
          aria-label={label}
          style={{
            position: 'absolute',
            right: 0,
            top: 46,
            zIndex: 20,
            margin: 0,
            padding: 6,
            listStyle: 'none',
            background: '#FFFFFF',
            borderRadius: 12,
            boxShadow: '0 10px 30px rgba(27, 59, 43, 0.18)',
            minWidth: 160,
          }}
        >
          {(Object.keys(options) as T[]).map((p) => (
            <li key={p}>
              <button
                type="button"
                role="option"
                aria-selected={p === value}
                onClick={() => {
                  onChange(p);
                  setOpen(false);
                }}
                style={{
                  width: '100%',
                  minHeight: 40,
                  textAlign: 'left',
                  border: 0,
                  borderRadius: 8,
                  padding: '0 12px',
                  background: p === value ? C.okBg : 'transparent',
                  fontFamily: SANS,
                  fontSize: 15,
                  color: C.ink,
                }}
              >
                {options[p]}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function StatusPill({ o }: { o: AdminOrderRow }) {
  const [label, bg] = STATUS_PILL[o.status];
  return (
    <span
      style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 12.5, padding: '3px 10px', borderRadius: 999, background: bg, whiteSpace: 'nowrap' }}
      title={o.invoice_overdue ? `เกินกำหนดชำระ ${o.invoice_due}` : undefined}
    >
      {label}
      {o.invoice_overdue ? ' · เกินกำหนด' : ''}
    </span>
  );
}

function OrderTable({
  rows,
  onOpen,
  onRefund,
  empty,
}: {
  rows: AdminOrderRow[];
  onOpen: (id: number) => void;
  onRefund: (o: AdminOrderRow) => void;
  empty: string;
}) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', minWidth: 640, borderCollapse: 'collapse', fontSize: 14, lineHeight: '16px' }}>
        <thead>
          <tr style={{ textAlign: 'left', color: C.muted, fontSize: 13, borderBottom: `1px solid ${C.line}` }}>
            <th style={th}>วันที่ เวลา</th>
            <th style={th}>ผู้ซื้อ</th>
            <th style={th}>ประเภท</th>
            <th style={th}>ยอด</th>
            <th style={th}>ช่องทาง</th>
            <th style={th}>สถานะ</th>
            <th style={th}>
              <span className="sr-only">ทำรายการ</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => (
            <tr key={o.id} style={{ borderBottom: `1px solid ${C.rowLine}`, height: 37 }}>
              <td style={{ padding: '10px 6px' }}>
                {bkkDateTime(o.created_at)}
              </td>
              <td>
                <button
                  type="button"
                  onClick={() => onOpen(o.id)}
                  aria-label={`ดูคำสั่งซื้อ ${o.order_code} ของ ${buyerName(o)}`}
                  style={{ border: 0, padding: 0, background: 'none', font: 'inherit', color: 'inherit', textAlign: 'left', cursor: 'pointer' }}
                >
                  {buyerName(o)}
                </button>
              </td>
              <td>{orderKind(o)}</td>
              <td style={{ fontWeight: 600 }}>
                {money(o.amount)} ฿
                {o.refunded_amount > 0 && o.status === 'partially_refunded' ? (
                  <span style={{ fontWeight: 400, color: C.muted, fontSize: 12.5 }}> (คืน {fmt(o.refunded_amount)})</span>
                ) : null}
              </td>
              <td>{METHOD_TH[o.method]}</td>
              <td>
                <StatusPill o={o} />
              </td>
              <td>
                {o.status === 'paid' || o.status === 'partially_refunded' ? (
                  <button type="button" onClick={() => onRefund(o)} style={smallBtn} aria-label={`คืนเงิน ${o.order_code}`}>
                    คืนเงิน
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={7} style={{ padding: '14px 6px', color: C.muted }}>
                {empty}
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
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
  return (
    <>
      {list.isError ? <ErrorLine error={list.error} style={{ marginBottom: 8 }} /> : null}
      <OrderTable
        rows={list.data?.rows ?? []}
        onOpen={onOpen}
        onRefund={onRefund}
        empty={list.isPending ? 'กำลังโหลด…' : q || status !== 'all' ? 'ไม่พบคำสั่งซื้อที่ตรงกับการค้นหา' : 'ยังไม่มีคำสั่งซื้อในช่วงนี้'}
      />
      {pages > 1 ? (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'flex-end', marginTop: 10, fontSize: 14 }}>
          <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} style={smallBtn}>
            ‹ ก่อนหน้า
          </button>
          <span>
            หน้า {page}/{pages} · {fmt(list.data?.total)} รายการ
          </span>
          <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)} style={smallBtn}>
            ถัดไป ›
          </button>
        </div>
      ) : null}
    </>
  );
}

const WHY_TH = { duplicate: 'จ่ายซ้ำ (มีอีกรอบในวันเดียวกัน)', after_close: 'จ่ายหลังสวนปิด' } as const;

function Refunds({ range, onOpen, onRefund }: { range: Partial<FinanceRange>; onOpen: (id: number) => void; onRefund: (o: AdminOrderRow) => void }) {
  const todo = useRefundCandidates();
  const done = useAdminRefunds(range);
  useSessionExpired(todo.error ?? done.error);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <h2 style={{ margin: '0 0 6px', fontFamily: HEAD, fontWeight: 600, fontSize: 16 }}>รอคืนเงิน</h2>
        <p style={{ margin: '0 0 8px', fontSize: 13.5, color: C.muted }}>
          รอบที่จ่ายแล้วแต่ใช้ไม่ได้และยังไม่มีใครเช็กอิน คืนเต็มจำนวนได้ · ที่นั่งกลุ่มที่ไม่ได้ใช้คืนได้จากปุ่มคืนเงินของคำสั่งซื้อ
        </p>
        {todo.isError ? <ErrorLine error={todo.error} /> : null}
        {todo.data?.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {todo.data.map((c) => (
              <div
                key={c.order.id}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, border: `1px solid ${C.line}`, borderRadius: 10, padding: '8px 10px', fontSize: 14 }}
              >
                <button type="button" onClick={() => onOpen(c.order.id)} style={{ border: 0, padding: 0, background: 'none', font: 'inherit', color: 'inherit', textAlign: 'left' }}>
                  <b style={{ fontFamily: HEAD, fontWeight: 600 }}>{buyerName(c.order)}</b> · {orderKind(c.order)} · {money(c.order.amount)} ฿ ·{' '}
                  <span style={{ color: C.danger }}>{WHY_TH[c.why]}</span>
                </button>
                <button type="button" onClick={() => onRefund(c.order)} style={smallBtn}>
                  คืนเงิน
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 14, color: C.muted }}>{todo.isPending ? 'กำลังโหลด…' : 'ไม่มีรายการที่รอคืนเงิน'}</div>
        )}
      </div>
      <div>
        <h2 style={{ margin: '0 0 6px', fontFamily: HEAD, fontWeight: 600, fontSize: 16 }}>คืนเงินแล้ว</h2>
        {done.isError ? <ErrorLine error={done.error} /> : null}
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', minWidth: 640, borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: 'left', color: C.muted, fontSize: 13, borderBottom: `1px solid ${C.line}` }}>
                <th style={th}>วันที่ เวลา</th>
                <th style={th}>คำสั่งซื้อ</th>
                <th style={th}>แบบ</th>
                <th style={th}>ยอด</th>
                <th style={th}>เหตุผล</th>
                <th style={th}>ผู้ทำรายการ</th>
              </tr>
            </thead>
            <tbody>
              {(done.data?.rows ?? []).map((f) => (
                <tr key={f.id} style={{ borderBottom: `1px solid ${C.rowLine}` }}>
                  <td style={{ padding: '10px 6px' }}>{bkkDateTime(f.created_at)}</td>
                  <td>
                    <button type="button" onClick={() => onOpen(f.order_id)} style={{ border: 0, padding: 0, background: 'none', font: 'inherit', color: 'inherit', textAlign: 'left' }}>
                      {f.buyer_nickname} · {f.order_code}
                    </button>
                  </td>
                  <td>
                    {f.kind === 'full' ? 'เต็มจำนวน' : `${fmt(f.seats)} ที่นั่ง`}
                    {f.outage ? ' · ระบบล่ม' : ''}
                  </td>
                  <td style={{ fontWeight: 600 }}>
                    {money(f.amount)} ฿{f.gp_reversed ? <span style={{ fontWeight: 400, color: C.muted }}> · {fmt(f.gp_reversed)} GP</span> : null}
                  </td>
                  <td style={{ maxWidth: 220 }}>{f.reason}</td>
                  <td>{f.staff_name}</td>
                </tr>
              ))}
              {done.data && done.data.rows.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '14px 6px', color: C.muted }}>
                    ยังไม่มีการคืนเงินในช่วงนี้
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function reportLine(n: { kind: 'user' | 'group'; id: number; reason: string | null }) {
  return `${n.kind === 'user' ? 'ชื่อเล่น' : 'ชื่อกลุ่ม'} #${n.id} · ${n.reason?.trim() || 'ไม่ระบุเหตุผล'}`;
}

function Names() {
  const names = useReportedNames();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>
      <p style={{ margin: 0, color: C.muted, fontSize: 13.5 }}>
        ชื่อที่ถูกรายงานซ่อนจากกระดานคะแนนทันทีระหว่างรอตรวจ · ตัดสินใช้ได้/เปลี่ยนเป็นชื่อสุ่มที่หน้าตรวจสอบ
      </p>
      {names.isError ? <ErrorLine error={names.error} /> : null}
      {(names.data ?? []).map((n) => (
        <div key={`${n.kind}${n.id}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, border: `1px solid ${C.line}`, borderRadius: 10, padding: '8px 10px' }}>
          <span>
            <b style={{ fontFamily: HEAD, fontWeight: 600 }}>{n.name}</b> · {reportLine(n)} · รายงาน {fmt(n.reports)} ครั้ง
          </span>
          <Link to="/admin/review" style={{ fontFamily: HEAD, fontWeight: 600 }}>
            ตรวจ
          </Link>
        </div>
      ))}
      {names.data && names.data.length === 0 ? <div style={{ color: C.muted }}>ไม่มีชื่อที่รอตรวจ</div> : null}
    </div>
  );
}

function ReportedAside() {
  const names = useReportedNames();
  return (
    <section aria-labelledby="fin-names" style={{ ...panel, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <h2 id="fin-names" style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 18, lineHeight: '32px' }}>
        ชื่อที่ถูกรายงาน
      </h2>
      {names.isError ? <ErrorLine error={names.error} /> : null}
      {(names.data ?? []).slice(0, 5).map((n) => (
        <div
          key={`${n.kind}${n.id}`}
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 14, border: `1px solid ${C.line}`, borderRadius: 10, padding: '8px 10px' }}
        >
          <span title={n.name}>{reportLine(n)}</span>
          {/* reported names are already off the boards; the keep / replace decision is made in AdminReview */}
          <Link
            to="/admin/review"
            style={{ ...smallBtn, display: 'inline-flex', alignItems: 'center', boxSizing: 'border-box', borderColor: C.issue, color: C.issue }}
          >
            ซ่อนอยู่ · ตรวจ
          </Link>
        </div>
      ))}
      {names.data && names.data.length === 0 ? <div style={{ fontSize: 14, color: C.muted }}>ไม่มีชื่อที่รอตรวจ</div> : null}
    </section>
  );
}
