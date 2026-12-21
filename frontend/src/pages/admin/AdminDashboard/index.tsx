import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { AdminDashStation, AdminDashboard as Dash, AdminTodayStatus, StaffMe } from '@bcq/shared';
import { csvUrl, useAdminDashboard, useReviewBadge, useTodayPlayers } from '@/api/adminFinance';
import { usePatchStation, useStaffMe } from '@/api/walk';
import { AdminShell, ErrorLine, useSessionExpired } from '../_shared/AdminShell';
import { Toast, useToast } from '../_shared/Toast';
import { C, NUM, T, W, errorText } from '../_shared/ui';
import {
  Button,
  Card,
  EmptyState,
  LoadError,
  PageHeader,
  Pill,
  SkeletonRows,
  TableWrap,
  Th,
  buttonStyle,
  tdStyle,
  type PillTone,
} from '../_shared/kit';
import { KIND_TH, bkkTime, fmt, money } from '../AdminFinance/format';
import { Donut, HourlyChart } from './charts';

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
  busy: ['แน่น', 'warn'],
  camera: ['กล้องมีปัญหา', 'danger'],
  forced: ['ใช้เกมสำรอง', 'info'],
  closed: ['ปิดอยู่', 'danger'],
};

const OUTCOME: Record<AdminTodayStatus, [string, PillTone]> = {
  completed: ['ครบแล้ว', 'ok'],
  playing: ['กำลังเล่น', 'info'],
  stopped: ['เลิกก่อนครบ', 'neutral'],
};

const STATIONS_PER_RUN = 10;
const CAMERA_ROWS = 3;
const PLAYER_ROWS = 8;

function Dashboard() {
  const me = useStaffMe().data as StaffMe | undefined;
  const d = useAdminDashboard();
  useSessionExpired(d.error);
  const qc = useQueryClient();
  const patch = usePatchStation();
  const [toast, showToast, clearToast] = useToast();
  const data = d.data;
  const isAdmin = me?.role === 'admin';
  const stamp = data?.generated_at;
  const seen = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!stamp) return;
    if (seen.current && seen.current !== stamp) void qc.invalidateQueries({ queryKey: ['admin', 'today-players'] });
    seen.current = stamp;
  }, [stamp, qc]);

  function forceFallback(id: number) {
    patch.mutate(
      { id, patch: { force_fallback: true } },
      {
        onSuccess: () => {
          showToast('ok', `สถานี ${id} ใช้เกมสำรองกับทุกคนแล้ว ปิดได้ที่หน้าสถานีและเกม`);
          void qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
        },
        onError: (e) => showToast('err', `สถานี ${id}: ${errorText(e)}`),
      },
    );
  }

  const first = me?.display_name.trim().split(/\s+/)[0];
  return (
    <>
      <PageHeader
        title="ภาพรวมวันนี้"
        subtitle={first ? `สวัสดี ${first}` : undefined}
        status={data ? `อัปเดต ${bkkTime(data.generated_at)} น.` : undefined}
      />
      {d.isError ? <LoadError error={d.error} onRetry={() => d.refetch()} retrying={d.isFetching} /> : null}
      {data ? (
        <div className="admin-dash">
          <div className="admin-dash-col">
            <Hero d={data} />
            <TodayPlayers />
            <Shops d={data} isAdmin={isAdmin} />
          </div>
          <div className="admin-dash-col">
            <Attention d={data} busy={patch.isPending} onForce={forceFallback} />
            <Rounds d={data} />
            <Stations d={data} />
          </div>
        </div>
      ) : d.isPending ? (
        <DashboardSkeleton />
      ) : null}
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
      <span style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>{label}</span>
      <span
        style={{ fontWeight: W.black, fontSize: T.xl, color: C.ink, lineHeight: 1.6, whiteSpace: 'nowrap', ...NUM }}
      >
        {value}
      </span>
      <span style={{ fontSize: T.xs, color: C.muted, lineHeight: 1.6 }}>{sub}</span>
    </div>
  );
}

function Hero({ d }: { d: Dash }) {
  const t = d.today;
  const pct = t.started ? Math.round((t.completed / t.started) * 100) : null;
  return (
    <Card id="dash-today" title="ผู้เล่นวันนี้" style={{ gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <span style={{ fontWeight: W.black, fontSize: 44, lineHeight: 1.6, color: C.ink, ...NUM }}>
          {fmt(t.started)}
        </span>
        <span style={{ fontSize: T.lg, color: C.label, lineHeight: 1.6 }}>คน</span>
        <Pill tone="info">{`กำลังเล่นอยู่ ${fmt(t.playing)} คน`}</Pill>
      </div>
      <HourlyChart data={d.hourly} nowHour={Number(bkkTime(d.generated_at).slice(0, 2))} />
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
          gap: 20,
          paddingTop: 20,
          borderTop: `1px solid ${C.rowLine}`,
        }}
      >
        <Stat
          label={`เล่นครบ ${STATIONS_PER_RUN} สถานี`}
          value={`${fmt(t.completed)} คน`}
          sub={pct == null ? 'ยังไม่มีผู้เริ่มเล่น' : `${pct}% ของผู้เริ่มเล่น`}
        />
        <Stat label="คะแนนรวมวันนี้" value={fmt(t.score_total)} sub="รวมทุกรอบวันนี้" />
        <Stat
          label="ความพึงพอใจ"
          value={t.avg_stars == null ? '–' : `${t.avg_stars} จาก 5`}
          sub={t.reviews ? `จาก ${fmt(t.reviews)} ความเห็น` : 'ยังไม่มีผู้ตอบแบบรีวิว'}
        />
        <Stat label="ส่วนลดที่ใช้ที่ร้าน" value={`${money(d.discounts.baht)} บาท`} sub={`${fmt(d.discounts.count)} ครั้ง`} />
      </div>
    </Card>
  );
}

function Rounds({ d }: { d: Dash }) {
  const t = d.today;
  return (
    <Card id="dash-rounds" title="รอบเล่นวันนี้">
      <Donut
        centre={fmt(t.started)}
        unit="รอบ"
        parts={[
          { label: `เล่นครบ ${STATIONS_PER_RUN} สถานี`, n: t.completed, color: C.chartDone },
          { label: 'กำลังเล่น', n: t.playing, color: C.chartPlaying },
          { label: 'เลิกก่อนครบ', n: t.stopped, color: C.chartStopped },
        ]}
      />
    </Card>
  );
}

function TodayPlayers() {
  const q = useTodayPlayers();
  useSessionExpired(q.error);
  const [all, setAll] = useState(false);
  const rows = q.data?.pages.flatMap((p) => p.rows) ?? [];
  const folded = !all && rows.length > PLAYER_ROWS;
  const shown = folded ? rows.slice(0, PLAYER_ROWS) : rows;
  return (
    <Card id="dash-players" title="ผู้เล่นวันนี้ทั้งหมด" subtitle="ใหม่สุดอยู่บน คะแนนคือคะแนนรอบ">
      {q.isError && !rows.length ? (
        <LoadError error={q.error} onRetry={() => q.refetch()} retrying={q.isFetching} />
      ) : q.isPending ? (
        <SkeletonRows rows={6} />
      ) : rows.length === 0 ? (
        <EmptyState title="ยังไม่มีผู้เล่นวันนี้" hint="รายชื่อจะขึ้นที่นี่เมื่อมีผู้เริ่มเล่นรอบแรกของวัน" />
      ) : (
        <>
          <TableWrap label="ผู้เล่นวันนี้" minWidth={520} maxHeight="none">
            <thead>
              <tr>
                <Th>ผู้เล่น</Th>
                <Th>เริ่มเล่น</Th>
                <Th align="right">สถานี</Th>
                <Th align="right">คะแนน</Th>
                <Th>สถานะ</Th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const [label, tone] = OUTCOME[r.status];
                return (
                  <tr key={r.run_id}>
                    <td style={tdStyle()}>
                      <div style={{ fontWeight: W.strong, color: C.ink }}>{r.nickname}</div>
                      {r.group_name ? <div style={{ fontSize: T.xs, color: C.muted }}>{r.group_name}</div> : null}
                    </td>
                    <td style={tdStyle()}>{bkkTime(r.started_at)} น.</td>
                    <td style={tdStyle('right')}>{`${r.stations}/${STATIONS_PER_RUN}`}</td>
                    <td style={{ ...tdStyle('right'), fontWeight: W.strong }}>{fmt(r.score)}</td>
                    <td style={tdStyle()}>
                      <Pill tone={tone}>{label}</Pill>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
          {q.isError ? <ErrorLine error={q.error} /> : null}
          {folded ? (
            <Button onClick={() => setAll(true)} style={{ alignSelf: 'center', minWidth: 160 }}>
              ดูรายชื่อที่เหลือ
            </Button>
          ) : q.hasNextPage ? (
            <Button
              busy={q.isFetchingNextPage}
              onClick={() => void q.fetchNextPage()}
              style={{ alignSelf: 'center', minWidth: 160 }}
            >
              แสดงเพิ่ม
            </Button>
          ) : null}
        </>
      )}
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <div className="admin-dash">
      <div className="admin-dash-col">
        <Card id="dash-today" title="ผู้เล่นวันนี้">
          <SkeletonRows rows={10} height={28} />
        </Card>
      </div>
      <div className="admin-dash-col">
        <Card id="dash-attention" title="ต้องดูแล">
          <SkeletonRows rows={2} height={28} />
        </Card>
        <Card id="dash-rounds" title="รอบเล่นวันนี้">
          <SkeletonRows rows={4} height={28} />
        </Card>
      </div>
    </div>
  );
}

function Stations({ d }: { d: Dash }) {
  const max = Math.max(1, d.bar_max_players);
  return (
    <Card id="dash-stations" title="คนในแต่ละสถานีตอนนี้" subtitle={`แถบแดงเมื่อมีผู้เล่นตั้งแต่ ${fmt(d.busy_players)} คน`}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {d.stations.map((s) => {
          const [label, tone] = STATUS[s.status];
          const w = Math.min(100, Math.round((s.now / max) * 100));
          const bar = !s.active ? C.switchOff : s.now >= d.busy_players ? C.issue : C.green;
          return (
            <div
              key={s.id}
              style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: T.sm, lineHeight: 1.6 }}
              title={`เช็กอินวันนี้ ${fmt(s.checkins_today)} ครั้ง เล่น ${fmt(s.plays_today)} ครั้ง (เกมสำรอง ${fmt(s.fallback_plays_today)})`}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 24 }}>
                <span style={{ width: 20, flex: 'none', color: C.muted, ...NUM }}>{s.id}</span>
                <span style={{ flex: '1 1 auto', minWidth: 0, fontWeight: W.strong }}>{s.name}</span>
                {s.status === 'ok' ? null : (
                  <Pill tone={tone} style={{ flex: 'none', padding: '0 8px' }}>
                    {label}
                  </Pill>
                )}
                <span style={{ flex: 'none', minWidth: 44, textAlign: 'right', fontWeight: W.strong, ...NUM }}>
                  {fmt(s.now)} คน
                </span>
              </div>
              {s.status === 'closed' && s.closed_reason ? (
                <div style={{ paddingLeft: 28, color: C.muted }}>{s.closed_reason}</div>
              ) : null}
              <span
                role="meter"
                aria-label={`สถานี ${s.id} มีผู้เล่น ${s.now} คน`}
                aria-valuemin={0}
                aria-valuemax={max}
                aria-valuenow={Math.min(s.now, max)}
                style={{ height: 6, borderRadius: 999, background: C.rowLine, overflow: 'hidden' }}
              >
                <span
                  style={{ display: 'block', height: '100%', width: `${w}%`, background: bar, borderRadius: 999 }}
                />
              </span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function Matter({ title, sub, first, children }: { title: string; sub?: string; first: boolean; children: ReactNode }) {
  return (
    <li
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        padding: first ? '0 0 12px' : '12px 0',
        borderTop: first ? undefined : `1px solid ${C.line}`,
        lineHeight: 1.6,
      }}
    >
      <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <span style={{ fontWeight: W.strong, fontSize: T.sm, color: C.ink }}>{title}</span>
        {sub ? <span style={{ fontSize: T.xs, color: C.muted }}>{sub}</span> : null}
      </span>
      <span style={{ flex: 'none' }}>{children}</span>
    </li>
  );
}

function Attention({ d, busy, onForce }: { d: Dash; busy: boolean; onForce: (id: number) => void }) {
  const a = d.alerts;
  const rest = a.camera.length - CAMERA_ROWS;
  const link = (to: string, text: string, about?: string) => (
    <Link to={to} style={buttonStyle('secondary', 'sm')} aria-label={about ? `${text} ${about}` : undefined}>
      {text}
    </Link>
  );
  const matters: { key: string; title: string; sub?: string; action: ReactNode }[] = [];
  if (a.review_plays > 0) {
    const title = `คะแนนผิดปกติ ${fmt(a.review_plays)} รายการ`;
    matters.push({
      key: 'plays',
      title,
      sub: 'พักไว้ ยังไม่ขึ้นอันดับ',
      action: link('/admin/review', 'ตรวจ', title),
    });
  }
  if (a.reported_names > 0) {
    const title = `ชื่อเล่นถูกรายงาน ${fmt(a.reported_names)} ชื่อ`;
    matters.push({
      key: 'names',
      title,
      sub: 'ซ่อนจากอันดับระหว่างตรวจ',
      action: link('/admin/review', 'ตรวจ', title),
    });
  }
  if (a.refund_candidates) {
    const title = `รอคืนเงิน ${fmt(a.refund_candidates)} รายการ`;
    matters.push({
      key: 'refunds',
      title,
      sub: 'ยังไม่เช็กอินสถานีแรก',
      action: link('/admin/finance?tab=refunds', 'ดู', title),
    });
  }
  for (const c of a.camera.slice(0, CAMERA_ROWS))
    matters.push({
      key: `camera-${c.station_id}`,
      title: `สถานี ${c.station_id} กล้องมีปัญหา`,
      sub: `ผู้เล่น ${fmt(c.pct)}% ใช้เกมสำรอง`,
      action: (
        <Button
          size="sm"
          busy={busy}
          aria-label={`เปิดเกมสำรองที่สถานี ${c.station_id} กับทุกคน`}
          onClick={() => onForce(c.station_id)}
        >
          เปิดเกมสำรอง
        </Button>
      ),
    });
  if (rest > 0)
    matters.push({
      key: 'camera-rest',
      title: `อีก ${fmt(rest)} สถานีมีปัญหากล้อง`,
      action: link('/admin/stations', 'ดูทุกสถานี'),
    });
  return (
    <Card id="dash-attention" title="ต้องดูแล">
      {matters.length === 0 ? (
        <div style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>
          ไม่มีเรื่องค้าง กล้องทุกสถานีปกติ และไม่มีคะแนนหรือชื่อที่รอตรวจ
        </div>
      ) : (
        <ul style={{ listStyle: 'none', margin: '0 0 -12px', padding: 0 }}>
          {matters.map((m, i) => (
            <Matter key={m.key} title={m.title} sub={m.sub} first={i === 0}>
              {m.action}
            </Matter>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Shops({ d, isAdmin }: { d: Dash; isAdmin: boolean }) {
  return (
    <Card
      id="dash-shops"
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
        <TableWrap label="ร้านค้าที่ร่วมรายการวันนี้" minWidth={520} maxHeight="none">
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
