// AdminDashboard (/admin) · design: handoff/design/screens/AdminDashboard.dc.html (docs/02, docs/08).
// Today in numbers (players by kind, net sales, shop discounts, runs that passed all 10 stations), players at each
// station now (density bar; busy / camera trouble / closed), what needs attention (camera trouble → force the
// fallback game at that station, review queues, refunds to do, reported names) and the shops today.
// Role staff: no money (sales card, refund card and CSV are left out; the server sends null for them).
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { AdminDashStation, AdminDashboard as Dash, StaffMe } from '@bcq/shared';
import { csvUrl, useAdminDashboard, useReviewBadge } from '@/api/adminFinance';
import { usePatchStation, useStaffMe } from '@/api/walk';
import { AdminShell, useSessionExpired } from '../_shared/AdminShell';
import { Toast, useToast } from '../_shared/Toast';
import { C, T, W, errorText } from '../_shared/ui';
import {
  Button,
  Card,
  EmptyState,
  LoadError,
  PageHeader,
  Pill,
  SkeletonRows,
  StatTile,
  TableWrap,
  Th,
  buttonStyle,
  tdStyle,
  type PillTone,
} from '../_shared/kit';
import { KIND_TH, bkkTime, fmt, money } from '../AdminFinance/format';

export default function AdminDashboard() {
  const badge = useReviewBadge();
  return (
    <AdminShell active="dashboard" title="ภาพรวม" reviewCount={badge}>
      <Dashboard />
    </AdminShell>
  );
}

const STATUS: Record<AdminDashStation['status'], [string, PillTone]> = {
  ok: ['ปกติ', 'ok'],
  busy: ['แน่น แนะนำจุดอื่น', 'warn'],
  camera: ['กล้องมีปัญหา', 'danger'],
  forced: ['ใช้เกมสำรองอยู่', 'info'],
  closed: ['ปิดอยู่', 'danger'],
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
          showToast('ok', `สถานี ${id} ใช้เกมสำรองกับทุกคนแล้ว ปิดได้ที่หน้าสถานีและ QR`);
          void qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
        },
        onError: (e) => showToast('err', `สถานี ${id}: ${errorText(e)}`),
      },
    );
  }

  return (
    <>
      <PageHeader title="ภาพรวมวันนี้" status={data ? `ข้อมูลวันนี้ อัปเดต ${bkkTime(data.generated_at)} น.` : undefined} />
      {d.isError ? <LoadError error={d.error} onRetry={() => d.refetch()} retrying={d.isFetching} /> : null}
      {data ? (
        <>
          <Kpis d={data} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
            <Stations d={data} />
            <Attention d={data} isAdmin={isAdmin} busy={patch.isPending} onForce={forceFallback} />
          </div>
          <Shops d={data} isAdmin={isAdmin} />
        </>
      ) : d.isPending ? (
        <DashboardSkeleton />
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
      sub: `คนเดียว ${fmt(d.players.solo)} ทีม ${fmt(d.players.team)} โรงเรียน ${fmt(d.players.school)}`,
    },
  ];
  if (d.sales)
    items.push({
      label: 'รายได้วันนี้',
      value: `${money(d.sales.net)} บาท`,
      sub: `คืนเงินแล้ว ${money(d.sales.refunded)} บาท`,
    });
  items.push(
    { label: 'ส่วนลดที่ใช้ที่ร้าน', value: `${money(d.discounts.baht)} บาท`, sub: `${fmt(d.discounts.gp)} GP` },
    {
      label: 'เล่นครบ 10 สถานี',
      value: d.completion.pct == null ? '–' : `${d.completion.pct}%`,
      sub: d.completion.avg_minutes == null ? 'ยังไม่มีผู้เล่นที่ครบ' : `ใช้เวลาเฉลี่ย ${fmt(d.completion.avg_minutes)} นาที`,
    },
  );
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
      {items.map((k) => (
        <StatTile key={k.label} label={k.label} value={k.value} sub={k.sub} />
      ))}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
        {[0, 1, 2, 3].map((i) => (
          <StatTile key={i} label="กำลังโหลด" value="" loading />
        ))}
      </div>
      <Card title="สถานี: คนที่กำลังเล่นตอนนี้">
        <SkeletonRows rows={10} />
      </Card>
    </>
  );
}

function Stations({ d }: { d: Dash }) {
  const max = Math.max(1, d.bar_max_players);
  return (
    <Card
      id="stations"
      title="สถานี: คนที่กำลังเล่นตอนนี้"
      subtitle={`แถบแดงเมื่อมีผู้เล่นตั้งแต่ ${fmt(d.busy_players)} คน`}
      actions={
        <Link to="/admin/stations/qr-print" style={buttonStyle('secondary', 'sm')}>
          พิมพ์ QR สถานี
        </Link>
      }
      style={{ flex: '3 1 560px' }}
    >
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {d.stations.map((s) => {
          const [label, tone] = STATUS[s.status];
          const w = Math.min(100, Math.round((s.now / max) * 100));
          const bar = !s.active ? C.switchOff : s.now >= d.busy_players ? C.issue : C.green;
          return (
            <div
              key={s.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                fontSize: T.sm,
                lineHeight: 1.6,
                flexWrap: 'wrap',
                padding: '8px 0',
                borderBottom: `1px solid ${C.rowLine}`,
              }}
              title={`เช็กอินวันนี้ ${fmt(s.checkins_today)} ครั้ง เล่น ${fmt(s.plays_today)} ครั้ง (เกมสำรอง ${fmt(s.fallback_plays_today)})`}
            >
              <span style={{ width: 180, fontWeight: W.strong }}>
                <span
                  style={{ display: 'inline-block', width: 24, color: C.muted, fontVariantNumeric: 'tabular-nums' }}
                >
                  {s.id}
                </span>
                {s.name}
              </span>
              <span
                role="meter"
                aria-label={`สถานี ${s.id} มีผู้เล่น ${s.now} คน`}
                aria-valuemin={0}
                aria-valuemax={max}
                aria-valuenow={Math.min(s.now, max)}
                style={{ flex: '1 1 160px', height: 10, borderRadius: 999, background: C.rowLine, overflow: 'hidden' }}
              >
                <span
                  style={{ display: 'block', height: '100%', width: `${w}%`, background: bar, borderRadius: 999 }}
                />
              </span>
              <span style={{ width: 64, textAlign: 'right', fontWeight: W.strong, fontVariantNumeric: 'tabular-nums' }}>
                {fmt(s.now)} คน
              </span>
              <span style={{ width: 150 }}>
                <Pill tone={tone}>{s.status === 'closed' && s.closed_reason ? `ปิด ${s.closed_reason}` : label}</Pill>
              </span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function AlertCard({
  title,
  sub,
  to,
  link,
  tone,
}: {
  title: string;
  sub: string;
  to: string;
  link: string;
  tone: PillTone;
}) {
  return (
    <Card style={{ padding: '14px 16px', gap: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <b style={{ fontWeight: W.strong, fontSize: T.sm, lineHeight: 1.6 }}>{title}</b>
            {tone !== 'ok' ? <Pill tone={tone}>ต้องดู</Pill> : null}
          </span>
          <span style={{ fontSize: T.xs, color: C.muted, lineHeight: 1.6 }}>{sub}</span>
        </span>
        <Link to={to} style={buttonStyle('secondary', 'sm')} aria-label={`${link} ${title}`}>
          {link}
        </Link>
      </div>
    </Card>
  );
}

function Attention({
  d,
  isAdmin,
  busy,
  onForce,
}: {
  d: Dash;
  isAdmin: boolean;
  busy: boolean;
  onForce: (id: number) => void;
}) {
  const a = d.alerts;
  const nothing =
    a.camera.length === 0 && a.review_plays === 0 && a.reported_names === 0 && !(isAdmin && a.refund_candidates);
  return (
    <section
      aria-labelledby="dash-attention"
      style={{ flex: '2 1 340px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <h2 id="dash-attention" style={{ margin: 0, fontWeight: W.strong, fontSize: T.lg, lineHeight: 1.5 }}>
        ต้องดูแล
      </h2>
      {a.camera.map((c) => (
        <Card key={c.station_id} tone="alert" style={{ padding: '14px 16px', gap: 8 }}>
          <div role="alert" style={{ fontWeight: W.strong, fontSize: T.sm, lineHeight: 1.6 }}>
            สถานี {c.station_id}: เปิดกล้องไม่ได้บ่อย
          </div>
          <div style={{ fontSize: T.sm, lineHeight: 1.6, maxWidth: 380 }}>
            ผู้เล่น 1 ใน {Math.max(1, Math.round(100 / Math.max(1, c.pct)))} สลับไปเกมสำรองเอง ควรเปิดเกมสำรองให้ทุกคนชั่วคราวไหม
          </div>
          <Button
            variant="danger"
            size="sm"
            busy={busy}
            onClick={() => onForce(c.station_id)}
            style={{ alignSelf: 'flex-start' }}
          >
            ใช้เกมสำรองที่สถานี {c.station_id}
          </Button>
        </Card>
      ))}
      {nothing ? (
        <Card style={{ padding: '14px 16px' }}>
          <EmptyState title="ไม่มีเรื่องที่ต้องดูแลตอนนี้" hint="กล้องทุกสถานีปกติ ไม่มีคะแนนหรือชื่อที่รอตรวจ" />
        </Card>
      ) : (
        <>
          <AlertCard
            title={`คะแนนผิดปกติ ${fmt(a.review_plays)} รายการ`}
            sub="พักไว้ ยังไม่ขึ้นอันดับ"
            to="/admin/review"
            link="ตรวจ"
            tone={a.review_plays > 0 ? 'warn' : 'ok'}
          />
          {isAdmin && a.refund_candidates != null ? (
            <AlertCard
              title={`รอคืนเงิน ${fmt(a.refund_candidates)} รายการ`}
              sub="ยังไม่เช็กอินสถานีแรก คืนได้ทันที"
              to="/admin/finance?tab=refunds"
              link="ดู"
              tone={a.refund_candidates > 0 ? 'warn' : 'ok'}
            />
          ) : null}
          <AlertCard
            title={`ชื่อเล่นถูกรายงาน ${fmt(a.reported_names)} ชื่อ`}
            sub="ซ่อนจากอันดับระหว่างตรวจ"
            to="/admin/review"
            link="ดู"
            tone={a.reported_names > 0 ? 'warn' : 'ok'}
          />
        </>
      )}
    </section>
  );
}

function Shops({ d, isAdmin }: { d: Dash; isAdmin: boolean }) {
  return (
    <Card
      id="shops"
      title="ร้านค้าที่ร่วมรายการ"
      actions={
        <>
          {isAdmin ? (
            <a href={csvUrl('shops', { from: d.date, to: d.date })} download style={buttonStyle('secondary', 'sm')}>
              ส่งออก CSV
            </a>
          ) : null}
          <Link to="/admin/shops" style={buttonStyle('accent', 'sm')}>
            + เพิ่มร้าน
          </Link>
        </>
      }
    >
      {d.shops.length === 0 ? (
        <EmptyState
          title="ยังไม่มีร้านค้าที่ร่วมรายการ"
          hint="เพิ่มร้านได้ที่หน้าร้านค้า แล้วสร้างบัญชีพนักงานร้านเพื่อสแกนส่วนลด"
          action={
            <Link to="/admin/shops" style={buttonStyle('accent', 'sm')}>
              ไปหน้าร้านค้า
            </Link>
          }
        />
      ) : (
        <TableWrap label="ร้านค้าที่ร่วมรายการวันนี้" minWidth={620} maxHeight="none">
          <thead>
            <tr>
              <Th>ร้าน</Th>
              <Th>ประเภท</Th>
              <Th>พนักงานในระบบ</Th>
              <Th align="right">รายการวันนี้</Th>
              <Th align="right">ส่วนลดวันนี้</Th>
            </tr>
          </thead>
          <tbody>
            {d.shops.map((r) => (
              <tr key={r.id} style={{ color: r.active ? undefined : C.muted }}>
                <td style={{ ...tdStyle(), fontWeight: W.strong }}>
                  {r.name}
                  {r.active ? null : (
                    <Pill tone="neutral" style={{ marginLeft: 8 }}>
                      พักร่วมรายการ
                    </Pill>
                  )}
                </td>
                <td style={tdStyle()}>{KIND_TH[r.kind]}</td>
                <td style={tdStyle()}>{fmt(r.staff)} คน</td>
                <td style={tdStyle('right')}>{fmt(r.count)}</td>
                <td style={{ ...tdStyle('right'), fontWeight: W.strong }}>{money(r.discount_baht)} บาท</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </Card>
  );
}
