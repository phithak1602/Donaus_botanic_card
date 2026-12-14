// AdminDashboard (/admin) · design: handoff/design/screens/AdminDashboard.dc.html (docs/02, docs/08).
// Today in numbers (players by kind, net sales, shop discounts, runs that passed all 10 stations), players at each
// station now (density bar; busy / camera trouble / closed), what needs attention (camera trouble → force the
// fallback game at that station, review queues, refunds to do, reported names) and the shops today.
// Role staff: no money (sales card, refund card and CSV are left out; the server sends null for them).
import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { AdminDashStation, AdminDashboard as Dash, StaffMe } from '@bcq/shared';
import { csvUrl, useAdminDashboard, useReviewBadge } from '@/api/adminFinance';
import { usePatchStation, useStaffMe } from '@/api/walk';
import { AdminShell, ErrorLine, useSessionExpired } from '../_shared/AdminShell';
import { Toast, useToast } from '../_shared/Toast';
import { C, HEAD, errorText } from '../_shared/ui';
import { KIND_TH, bkkTime, fmt, money } from '../AdminFinance/format';

export default function AdminDashboard() {
  const badge = useReviewBadge();
  return (
    <AdminShell active="dashboard" title="ภาพรวม" reviewCount={badge}>
      <Dashboard />
    </AdminShell>
  );
}

const card: CSSProperties = { background: '#FFFFFF', borderRadius: 14, padding: '14px 16px' };
const panel: CSSProperties = { background: '#FFFFFF', borderRadius: 16, padding: '18px 20px', boxSizing: 'border-box' };
// line heights reproduce the design's box sizes (its screenshot used the system fallback fonts)
const h2: CSSProperties = { margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 18, lineHeight: '30px' };
const smallBtn: CSSProperties = {
  height: 38,
  padding: '0 14px',
  borderRadius: 10,
  border: `1.5px solid ${C.ink}`,
  background: '#FFFFFF',
  fontFamily: HEAD,
  fontWeight: 600,
  fontSize: 13.5,
  color: C.ink,
  display: 'inline-flex',
  alignItems: 'center',
  boxSizing: 'border-box',
};

const STATUS: Record<AdminDashStation['status'], [string, string]> = {
  ok: ['ปกติ', C.muted],
  busy: ['แน่น แนะนำจุดอื่น', C.danger],
  camera: ['กล้องมีปัญหา', C.danger],
  forced: ['ใช้เกมสำรองอยู่', C.muted],
  closed: ['ปิดอยู่', C.danger],
};

function Dashboard() {
  const me = useStaffMe().data as StaffMe | undefined;
  const d = useAdminDashboard();
  useSessionExpired(d.error);
  const qc = useQueryClient();
  const patch = usePatchStation();
  const [toast, showToast, clearToast] = useToast();
  const data = d.data;
  const isAdmin = me?.role === 'admin';

  function forceFallback(id: number) {
    patch.mutate(
      { id, patch: { force_fallback: true } },
      {
        onSuccess: () => {
          showToast('ok', `สถานี ${id} ใช้เกมสำรองกับทุกคนแล้ว · ปิดได้ที่หน้าสถานีและ QR`);
          void qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
        },
        onError: (e) => showToast('err', `สถานี ${id}: ${errorText(e)}`),
      },
    );
  }

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <h1 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 26, lineHeight: '41px' }}>ภาพรวมวันนี้</h1>
        <span style={{ fontSize: 13.5, color: C.muted }} aria-live="polite">
          {data ? `ข้อมูลวันนี้ · อัปเดต ${bkkTime(data.generated_at)} น.` : d.isError ? '' : 'กำลังโหลด…'}
        </span>
      </div>
      {d.isError ? (
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <ErrorLine error={d.error} />
          <button type="button" onClick={() => d.refetch()} style={smallBtn}>
            ลองใหม่
          </button>
        </div>
      ) : null}
      {data ? (
        <>
          <Kpis d={data} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
            <Stations d={data} />
            <Attention d={data} isAdmin={isAdmin} busy={patch.isPending} onForce={forceFallback} />
          </div>
          <Shops d={data} isAdmin={isAdmin} />
        </>
      ) : null}
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}

function Kpis({ d }: { d: Dash }) {
  const items: { label: string; value: string; sub: string }[] = [
    {
      label: 'ผู้เล่นวันนี้',
      value: fmt(d.players.total),
      sub: `คนเดียว ${fmt(d.players.solo)} · ทีม ${fmt(d.players.team)} · โรงเรียน ${fmt(d.players.school)}`,
    },
  ];
  if (d.sales) items.push({ label: 'รายได้วันนี้', value: `${money(d.sales.net)} บาท`, sub: `คืนเงินแล้ว ${money(d.sales.refunded)} บาท` });
  items.push(
    { label: 'ส่วนลดที่ใช้ที่ร้าน', value: `${money(d.discounts.baht)} บาท`, sub: `${fmt(d.discounts.gp)} GP` },
    {
      label: 'เล่นครบ 10 สถานี',
      value: d.completion.pct == null ? '–' : `${d.completion.pct}%`,
      sub: d.completion.avg_minutes == null ? 'ยังไม่มีผู้เล่นที่ครบ' : `ใช้เวลาเฉลี่ย ${fmt(d.completion.avg_minutes)} นาที`,
    },
  );
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
      {items.map((k) => (
        <div key={k.label} style={card}>
          <div style={{ fontSize: 13.5, lineHeight: '22px', color: C.muted }}>{k.label}</div>
          <div style={{ fontFamily: HEAD, fontWeight: 700, fontSize: 28, lineHeight: '45px' }}>{k.value}</div>
          <div style={{ fontSize: 13, lineHeight: '20px', color: C.muted }}>{k.sub}</div>
        </div>
      ))}
    </div>
  );
}

function Stations({ d }: { d: Dash }) {
  const max = Math.max(1, d.bar_max_players);
  return (
    <section id="stations" aria-labelledby="dash-stations" style={{ ...panel, flex: '3 1 560px', minWidth: 0 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
        <h2 id="dash-stations" style={h2}>
          สถานี: คนที่กำลังเล่นตอนนี้
        </h2>
        <Link to="/admin/stations/qr-print" style={smallBtn}>
          พิมพ์ QR สถานี
        </Link>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {d.stations.map((s) => {
          const [label, color] = STATUS[s.status];
          const w = Math.min(100, Math.round((s.now / max) * 100));
          const bar = !s.active ? C.switchOff : s.now >= d.busy_players ? C.issue : C.green;
          return (
            <div
              key={s.id}
              style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 14, lineHeight: '22px', flexWrap: 'wrap' }}
              title={`เช็กอินวันนี้ ${fmt(s.checkins_today)} ครั้ง · เล่น ${fmt(s.plays_today)} ครั้ง (เกมสำรอง ${fmt(s.fallback_plays_today)})`}
            >
              <span style={{ width: 170, fontWeight: 600 }}>
                {s.id} {s.name}
              </span>
              <span
                role="meter"
                aria-label={`สถานี ${s.id} มีผู้เล่น ${s.now} คน`}
                aria-valuemin={0}
                aria-valuemax={max}
                aria-valuenow={Math.min(s.now, max)}
                style={{ flex: '1 1 160px', height: 12, borderRadius: 999, background: C.rowLine, overflow: 'hidden' }}
              >
                <span style={{ display: 'block', height: '100%', width: `${w}%`, background: bar }} />
              </span>
              <span style={{ width: 56, textAlign: 'right', fontFamily: HEAD, fontWeight: 600 }}>{fmt(s.now)} คน</span>
              <span style={{ width: 130, fontSize: 13, color }}>{s.status === 'closed' && s.closed_reason ? `ปิด · ${s.closed_reason}` : label}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function AlertCard({ title, sub, to, link }: { title: string; sub: string; to: string; link: string }) {
  return (
    <div style={{ ...card, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
      <span style={{ fontSize: 14, lineHeight: '22px', display: 'flex', flexDirection: 'column' }}>
        <b style={{ fontFamily: HEAD, fontWeight: 600 }}>{title}</b>
        <span>{sub}</span>
      </span>
      <Link to={to} style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 14 }} aria-label={`${link} ${title}`}>
        {link}
      </Link>
    </div>
  );
}

function Attention({ d, isAdmin, busy, onForce }: { d: Dash; isAdmin: boolean; busy: boolean; onForce: (id: number) => void }) {
  const a = d.alerts;
  return (
    <section aria-labelledby="dash-attention" style={{ flex: '2 1 340px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h2 id="dash-attention" style={h2}>
        ต้องดูแล
      </h2>
      {a.camera.map((c) => (
        <div key={c.station_id} role="alert" style={{ ...card, background: '#FBE9E4', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 15, lineHeight: '22px' }}>สถานี {c.station_id}: เปิดกล้องไม่ได้บ่อย</div>
          {/* max width: the design's line breaks before "ชั่วคราวไหม" */}
          <div style={{ fontSize: 13.5, lineHeight: 1.5, maxWidth: 360 }}>
            ผู้เล่น 1 ใน {Math.max(1, Math.round(100 / Math.max(1, c.pct)))} สลับไปเกมสำรองเอง ควรเปิดเกมสำรองให้ทุกคนชั่วคราวไหม
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => onForce(c.station_id)}
            style={{
              alignSelf: 'flex-start',
              height: 38,
              padding: '0 14px',
              borderRadius: 10,
              border: 'none',
              background: C.danger,
              color: '#FFFFFF',
              fontFamily: HEAD,
              fontWeight: 600,
              fontSize: 13.5,
              opacity: busy ? 0.6 : 1,
            }}
          >
            ใช้เกมสำรองที่สถานี {c.station_id}
          </button>
        </div>
      ))}
      <AlertCard title={`คะแนนผิดปกติ ${fmt(a.review_plays)} รายการ`} sub="พักไว้ ยังไม่ขึ้นอันดับ" to="/admin/review" link="ตรวจ" />
      {isAdmin && a.refund_candidates != null ? (
        <AlertCard
          title={`รอคืนเงิน ${fmt(a.refund_candidates)} รายการ`}
          sub="ยังไม่เช็กอินสถานีแรก คืนได้ทันที"
          to="/admin/finance?tab=refunds"
          link="ดู"
        />
      ) : null}
      <AlertCard title={`ชื่อเล่นถูกรายงาน ${fmt(a.reported_names)} ชื่อ`} sub="ซ่อนจากอันดับระหว่างตรวจ" to="/admin/review" link="ดู" />
    </section>
  );
}

function Shops({ d, isAdmin }: { d: Dash; isAdmin: boolean }) {
  const btn: CSSProperties = { ...smallBtn, border: `1.5px solid ${C.field}` };
  return (
    <section id="shops" aria-labelledby="dash-shops" style={panel}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
        <h2 id="dash-shops" style={h2}>
          ร้านค้าที่ร่วมรายการ
        </h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {isAdmin ? (
            <a href={csvUrl('shops', { from: d.date, to: d.date })} download style={btn}>
              ส่งออก CSV
            </a>
          ) : null}
          <Link to="/admin/shops" style={{ ...btn, border: 'none', background: C.green, color: '#FFFFFF' }}>
            + เพิ่มร้าน
          </Link>
        </div>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', minWidth: 620, borderCollapse: 'collapse', fontSize: 14, lineHeight: '22px' }}>
          {/* column widths of the design table */}
          <colgroup>
            {['33.2%', '14.7%', '22.4%', '14%', '15.7%'].map((w, i) => (
              <col key={i} style={{ width: w }} />
            ))}
          </colgroup>
          <thead>
            <tr style={{ textAlign: 'left', color: C.muted, fontSize: 13, lineHeight: '20px', borderBottom: `1px solid ${C.line}` }}>
              <th style={{ fontWeight: 500, padding: '8px 6px' }}>ร้าน</th>
              <th style={{ fontWeight: 500 }}>ประเภท</th>
              <th style={{ fontWeight: 500 }}>พนักงานในระบบ</th>
              <th style={{ fontWeight: 500, textAlign: 'right' }}>รายการวันนี้</th>
              <th style={{ fontWeight: 500, textAlign: 'right', paddingRight: 6 }}>ส่วนลดวันนี้</th>
            </tr>
          </thead>
          <tbody>
            {d.shops.map((r) => (
              <tr key={r.id} style={{ borderBottom: `1px solid ${C.rowLine}`, color: r.active ? undefined : C.muted }}>
                <td style={{ padding: '9px 6px', fontWeight: 600 }}>
                  {r.name}
                  {r.active ? '' : ' (พักร่วมรายการ)'}
                </td>
                <td>{KIND_TH[r.kind]}</td>
                <td>{fmt(r.staff)} คน</td>
                <td style={{ textAlign: 'right' }}>{fmt(r.count)}</td>
                <td style={{ textAlign: 'right', paddingRight: 6, fontFamily: HEAD, fontWeight: 600 }}>{money(r.discount_baht)} บาท</td>
              </tr>
            ))}
            {d.shops.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: '12px 6px', color: C.muted }}>
                  ยังไม่มีร้านค้า · เพิ่มได้ที่หน้าร้านค้า
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}
