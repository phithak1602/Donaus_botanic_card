import { useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { CONFIG_TARGETS, MODES, stationIdOf } from '@bcq/shared';
import type {
  AdminConfigDraft,
  AdminGameConfigDetail,
  AdminStationPatch,
  AdminStationRow,
  ConfigTarget,
  GameConfig,
  GameId,
} from '@bcq/shared';
import { isApiError } from '@/api/client';
import { useReviewBadge } from '@/api/adminFinance';
import {
  ADMIN_GAME_CONFIG_KEY,
  useCancelVersion,
  useDiscardDraft,
  useGameConfig,
  useSaveDraft,
} from '@/api/adminGameConfig';
import { useAdminStations, usePatchStation, useQrPrint } from '@/api/walk';
import { P } from '@/app/paths';
import { AdminShell, useSessionExpired } from '../_shared/AdminShell';
import { ConfirmDialog } from '../_shared/Dialog';
import Switch from '../_shared/Switch';
import { Toast, useToast } from '../_shared/Toast';
import { C, GAME_TH, MODE_TH, NUM, T, W, errorText } from '../_shared/ui';
import {
  Button,
  Card,
  EmptyState,
  LoadError,
  PageHeader,
  Pill,
  Skeleton,
  SkeletonRows,
  TableWrap,
  Th,
  buttonStyle,
  tdStyle,
} from '../_shared/kit';
import { REVIEW_PILL } from '../AdminCards/cardUi';
import { WarnSlot } from '../AdminSettings/fields';
import { fmt } from '../AdminFinance/format';
import { StationDialog } from '../AdminStations/StationDialog';
import ConfigForm, { Keep, type Notify } from './ConfigForm';
import History from './History';
import {
  BOOTSTRAP_TEXT,
  configChanges,
  configErrorText,
  gamesOf,
  isBootstrap,
  specsOf,
  stepRuleText,
  valueText,
  whenText,
} from './format';

const STATIONS_KEY = ['admin', 'stations'] as const;
const backLink: CSSProperties = { alignSelf: 'flex-start', fontSize: T.sm, lineHeight: 1.6, color: C.green };
const muted: CSSProperties = { fontSize: T.sm, color: C.muted, lineHeight: 1.6 };
const h3: CSSProperties = { margin: 0, fontWeight: W.black, fontSize: T.md, lineHeight: 1.6, color: C.ink };

export default function AdminStationConfig() {
  return (
    <AdminShell active="stations" title="ตั้งค่าเกมของด่าน" reviewCount={useReviewBadge()}>
      <StationConfig />
    </AdminShell>
  );
}

function StationConfig() {
  const { target: raw } = useParams();
  const target = CONFIG_TARGETS.find((t) => t === raw);
  if (!target) return <NotFound />;
  return <Loaded key={target} target={target} />;
}

function Back() {
  return (
    <Link to="/admin/stations" style={backLink}>
      ‹ สถานีและเกม
    </Link>
  );
}

function NotFound() {
  return (
    <>
      <Back />
      <PageHeader title="ตั้งค่าเกมของด่าน" />
      <Card>
        <EmptyState
          title="ไม่พบด่านนี้"
          hint="ลิงก์นี้อาจพิมพ์ผิดหรือด่านถูกลบไปแล้ว เลือกด่านจากตารางในหน้าสถานีและเกม"
          action={
            <Link to="/admin/stations" style={buttonStyle('secondary', 'sm')}>
              กลับไปหน้าสถานีและเกม
            </Link>
          }
        />
      </Card>
    </>
  );
}

function Loaded({ target }: { target: ConfigTarget }) {
  const q = useGameConfig(target);
  useSessionExpired(q.error);
  const [toast, showToast, clearToast] = useToast();
  if (isApiError(q.error, 'TARGET_NOT_FOUND')) return <NotFound />;
  if (q.isError)
    return (
      <>
        <Back />
        <PageHeader title="ตั้งค่าเกมของด่าน" />
        <Card>
          <LoadError error={q.error} onRetry={() => void q.refetch()} retrying={q.isFetching} />
        </Card>
      </>
    );
  if (q.isPending) return <PageSkeleton />;
  const detail = q.data;
  return (
    <>
      <Back />
      <PageHeader
        title={detail.name_th}
        subtitle={`เกมหลัก ${GAME_TH[detail.live.config.game]} แก้ค่าเกมในร่าง แล้วเผยแพร่เป็นฉบับใหม่`}
      />
      <OpsCard target={target} detail={detail} notify={showToast} />
      <LiveCard detail={detail} />
      {detail.pending ? <PendingCard target={target} detail={detail} notify={showToast} /> : null}
      <DraftSection target={target} detail={detail} notify={showToast} refetch={async () => (await q.refetch()).data} />
      <StatsCard detail={detail} />
      {target === 'explorer' ? null : <PlantCard detail={detail} />}
      <History target={target} detail={detail} notify={showToast} />
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}

function PageSkeleton() {
  return (
    <>
      <Back />
      <PageHeader title={<Skeleton width={280} height={38} />} subtitle={<Skeleton width={420} height={22} />} />
      <Card title="สถานะการใช้งาน">
        <SkeletonRows rows={2} height={36} label="กำลังโหลดหน้าด่าน" />
      </Card>
      <Card title="ใช้อยู่">
        <SkeletonRows rows={6} height={30} label="กำลังโหลดฉบับที่ใช้อยู่" />
      </Card>
      <Card title="ร่าง">
        <SkeletonRows rows={2} height={36} label="กำลังโหลดร่าง" />
      </Card>
    </>
  );
}

function OpsCard({ target, detail, notify }: { target: ConfigTarget; detail: AdminGameConfigDetail; notify: Notify }) {
  const id = stationIdOf(target);
  if (id === null)
    return (
      <Card title="สถานะการใช้งาน" subtitle="จุดสำรวจกลางแจ้งไม่มีเกมสำรอง">
        <div
          style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
        >
          <span style={{ fontSize: T.md, color: C.label, lineHeight: 1.6 }}>
            เปิดหรือปิดจุดสำรวจแต่ละจุดได้ที่ตารางในหน้าสถานีและเกม มีผลทันทีเมื่อกด
          </span>
          <Link to="/admin/stations" style={buttonStyle('secondary', 'sm')}>
            ไปหน้าสถานีและเกม
          </Link>
        </div>
      </Card>
    );
  return <StationOps id={id} detail={detail} notify={notify} />;
}

function StationOps({ id, detail, notify }: { id: number; detail: AdminGameConfigDetail; notify: Notify }) {
  const qc = useQueryClient();
  const list = useAdminStations();
  const patchM = usePatchStation();
  const [open, setOpen] = useState(false);
  const s = list.data?.find((r) => r.id === id);
  const fallback = detail.live.config.fallback_game;
  const game = detail.live.config.game;
  const label = `สถานี ${id}`;

  async function patch(p: AdminStationPatch, ok: string): Promise<boolean> {
    try {
      const row = await patchM.mutateAsync({ id, patch: p });
      qc.setQueryData<AdminStationRow[]>(STATIONS_KEY, (old) => old?.map((r) => (r.id === id ? row : r)));
      void qc.invalidateQueries({ queryKey: ADMIN_GAME_CONFIG_KEY, exact: true });
      notify('ok', ok);
      return true;
    } catch (e) {
      notify('err', `${label}: ${errorText(e)}`);
      return false;
    }
  }

  return (
    <Card title="สถานะการใช้งาน" subtitle="ปิดด่านและใช้เกมสำรองแทน มีผลทันทีเมื่อกด ไม่ต้องเผยแพร่">
      {list.isError ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} retrying={list.isFetching} />
      ) : !s ? (
        list.isPending ? (
          <SkeletonRows rows={2} height={36} label="กำลังโหลดสถานะด่าน" />
        ) : (
          <EmptyState title="ไม่พบสถานีนี้ในตารางสถานี" hint="โหลดหน้านี้ใหม่ หากยังไม่พบให้แจ้งผู้ดูแลระบบ" />
        )
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px 32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: '1 1 380px', minWidth: 0 }}>
            <Pill tone={s.active ? 'ok' : 'danger'}>{s.active ? 'เปิดอยู่' : 'ปิดอยู่'}</Pill>
            <span style={{ ...muted, flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
              {s.closed_reason?.trim() || (s.active ? 'ไม่มีปัญหาที่แจ้งไว้' : 'ยังไม่ได้ใส่เหตุผล')}
            </span>
            <Button
              size="sm"
              variant={s.active ? 'secondary' : 'primary'}
              onClick={() => setOpen(true)}
              aria-haspopup="dialog"
              style={{ minWidth: 150 }}
            >
              {s.active ? 'ปิดด่านชั่วคราว' : 'เปิดด่าน'}
            </Button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: '1 1 380px', minWidth: 0 }}>
            <Switch
              checked={s.force_fallback}
              label={`ใช้เกมสำรองแทน ${label}`}
              disabled={patchM.isPending || fallback === null}
              onChange={(on) =>
                void patch({ force_fallback: on }, on ? `${label} ใช้เกมสำรองแทนแล้ว` : `${label} กลับไปใช้เกมหลัก`)
              }
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: T.sm, fontWeight: W.strong, color: C.label, lineHeight: 1.6 }}>
                ใช้เกมสำรองแทน: {s.force_fallback ? 'เปิดอยู่' : 'ปิดอยู่'}
              </div>
              <div style={muted}>
                {fallback ? (
                  <>
                    ใช้เมื่อ<Keep>{GAME_TH[game]}</Keep>มีปัญหา ผู้เล่นที่เปิดด่านครั้งถัดไปจะเล่น
                    <Keep>{GAME_TH[fallback]}แทน</Keep>
                  </>
                ) : (
                  'ด่านนี้ยังไม่มีเกมสำรอง เลือกเกมสำรองในร่างแล้วเผยแพร่ก่อน'
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {open && s ? (
        <StationDialogHost
          station={s}
          fallback={fallback}
          busy={patchM.isPending}
          onPatch={patch}
          onClose={() => setOpen(false)}
          onRotated={(t) => notify('ok', t)}
        />
      ) : null}
    </Card>
  );
}

interface StationDialogHostProps {
  station: AdminStationRow;
  fallback: GameId | null;
  busy: boolean;
  onPatch: (p: AdminStationPatch, ok: string) => Promise<boolean>;
  onClose: () => void;
  onRotated: (text: string) => void;
}

function StationDialogHost({ station, fallback, busy, onPatch, onClose, onRotated }: StationDialogHostProps) {
  const qr = useQrPrint();
  return (
    <StationDialog
      station={station}
      fallback={fallback}
      qr={qr.data?.find((x) => x.station_id === station.id)}
      qrError={qr.error}
      busy={busy}
      onPatch={onPatch}
      onClose={onClose}
      onRotated={onRotated}
    />
  );
}

function ConfigSummary({ config, detail }: { config: GameConfig; detail: AdminGameConfigDetail }) {
  return (
    <>
      {gamesOf(config).map((g, i) => {
        const block = config.difficulty[g];
        const rule = config.step_rules[g];
        const specs = specsOf(detail, g).filter((s) => block && MODES.some((m) => block[m]?.[s.key] !== undefined));
        return (
          <section
            key={g}
            aria-label={`${i === 0 ? 'เกมหลัก' : 'เกมสำรอง'} ${GAME_TH[g]}`}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              ...(i > 0 ? { borderTop: `1px solid ${C.line}`, paddingTop: 16 } : null),
            }}
          >
            <h3 style={h3}>
              {i === 0 ? 'เกมหลัก' : 'เกมสำรอง'}: {GAME_TH[g]}
            </h3>
            <TableWrap label={`ค่าที่ใช้อยู่ ${GAME_TH[g]}`} minWidth={640} maxHeight="none">
              <colgroup>
                {['28%', '24%', '24%', '24%'].map((w, j) => (
                  <col key={j} style={{ width: w }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <Th>ค่า</Th>
                  {MODES.map((m) => (
                    <Th key={m}>{MODE_TH[m]}</Th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {specs.map((spec) => (
                  <tr key={spec.key}>
                    <td style={{ ...tdStyle(), fontWeight: W.strong }}>{spec.label}</td>
                    {MODES.map((m) => (
                      <td key={m} style={tdStyle()}>
                        {valueText(spec, block?.[m]?.[spec.key])}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <td style={{ ...tdStyle(), fontWeight: W.strong }}>การให้ขั้น</td>
                  {rule?.type === 'thresholds' ? (
                    MODES.map((m) => (
                      <td key={m} style={{ ...tdStyle(), fontSize: T.xs }}>
                        {(rule.thresholds[m] ?? []).map((n) => fmt(n)).join(' ')}
                      </td>
                    ))
                  ) : (
                    <td colSpan={3} style={tdStyle()}>
                      {stepRuleText(rule, g)}
                    </td>
                  )}
                </tr>
              </tbody>
            </TableWrap>
          </section>
        );
      })}
    </>
  );
}

function LiveCard({ detail }: { detail: AdminGameConfigDetail }) {
  const live = detail.live;
  return (
    <Card
      title={`ใช้อยู่: ฉบับที่ ${live.version_no}`}
      subtitle={`${isBootstrap(live) ? BOOTSTRAP_TEXT : `มีผลตั้งแต่ ${whenText(live.effective_at)}`} โดย ${live.created_by_name ?? 'ระบบ (ค่าตั้งต้น)'}${live.note ? ` หมายเหตุ: ${live.note}` : ''}`}
    >
      <ConfigSummary config={live.config} detail={detail} />
    </Card>
  );
}

function PendingCard({
  target,
  detail,
  notify,
}: {
  target: ConfigTarget;
  detail: AdminGameConfigDetail;
  notify: Notify;
}) {
  const cancelM = useCancelVersion();
  const [ask, setAsk] = useState(false);
  const p = detail.pending;
  if (!p) return null;
  const changes = configChanges(p.config, detail.live.config, (g) => specsOf(detail, g));
  return (
    <Card
      title={`ฉบับรอมีผล: ฉบับที่ ${p.version_no}`}
      subtitle={`มีผล ${whenText(p.effective_at)} โดย ${p.created_by_name ?? 'ระบบ'}${p.note ? ` หมายเหตุ: ${p.note}` : ''}`}
      actions={<Button onClick={() => setAsk(true)}>ยกเลิกฉบับที่รอมีผล</Button>}
    >
      {changes.length ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={muted}>
            ต่างจากฉบับที่ใช้อยู่ (ฉบับที่ {detail.live.version_no}) {changes.length} ช่อง
          </div>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: T.sm, lineHeight: 1.6, color: C.label, ...NUM }}>
            {changes.map((c) => (
              <li key={c.path}>
                {c.label}: {c.after} <span style={{ color: C.muted }}>(เดิม {c.before})</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div style={muted}>ค่าเท่ากับฉบับที่ใช้อยู่ทุกช่อง</div>
      )}
      <ConfirmDialog
        open={ask}
        title={`ยกเลิกฉบับที่ ${p.version_no}?`}
        body={
          <>
            ฉบับที่ {p.version_no} ของ {detail.name_th} จะไม่มีผล ค่าที่เปลี่ยนในฉบับนี้ {changes.length} ช่องจะไม่ถูกใช้ ผู้เล่นยังใช้ฉบับที่{' '}
            {detail.live.version_no} ต่อไป ฉบับที่ยกเลิกยังอยู่ในประวัติและใช้อีกครั้งได้
            {detail.draft?.base_version_no === p.version_no
              ? ` ร่างที่คัดลอกจากฉบับที่ ${p.version_no} จะเผยแพร่ไม่ได้ ต้องเริ่มร่างใหม่จากฉบับที่ ${detail.live.version_no}`
              : ''}
          </>
        }
        confirmLabel="ยกเลิกฉบับที่รอมีผล"
        danger
        busy={cancelM.isPending}
        error={<WarnSlot msg={cancelM.error ? configErrorText(cancelM.error) : null} lines={2} />}
        onConfirm={() =>
          cancelM.mutate(
            { target, versionNo: p.version_no },
            {
              onSuccess: () => {
                setAsk(false);
                notify('ok', `ยกเลิกฉบับที่ ${p.version_no} แล้ว ${detail.name_th} ใช้ฉบับที่ ${detail.live.version_no} ต่อไป`);
              },
            },
          )
        }
        onClose={() => {
          if (cancelM.isPending) return;
          setAsk(false);
          cancelM.reset();
        }}
      />
    </Card>
  );
}

interface DraftSectionProps {
  target: ConfigTarget;
  detail: AdminGameConfigDetail;
  notify: Notify;
  refetch: () => Promise<AdminGameConfigDetail | undefined>;
}

function DraftSection({ target, detail, notify, refetch }: DraftSectionProps) {
  const saveM = useSaveDraft();
  const discardM = useDiscardDraft();
  const [restarting, setRestarting] = useState(false);
  const [held, setHeld] = useState<AdminConfigDraft | null>(null);
  const [generation, setGeneration] = useState(0);
  const latest = detail.pending ?? detail.live;
  const draft = detail.draft ?? held;

  function start() {
    saveM.mutate(
      { target, body: { config: latest.config, revision: null } },
      {
        onSuccess: () => notify('ok', `สร้างร่างจากฉบับที่ ${latest.version_no} แล้ว แก้ค่าแล้วกดบันทึกร่าง`),
        onError: (e) => notify('err', configErrorText(e)),
      },
    );
  }

  async function restart() {
    setRestarting(true);
    try {
      await discardM.mutateAsync({ target });
      setHeld(null);
      const fresh = (await refetch()) ?? detail;
      const from = fresh.pending ?? fresh.live;
      await saveM.mutateAsync({ target, body: { config: from.config, revision: null } });
      setGeneration((g) => g + 1);
      notify('ok', `เริ่มร่างใหม่จากฉบับที่ ${from.version_no} แล้ว ค่าที่แก้ในร่างเดิมไม่ถูกเก็บ`);
    } catch (e) {
      notify('err', configErrorText(e));
    } finally {
      setRestarting(false);
    }
  }

  if (!draft)
    return (
      <Card title="ร่าง" subtitle="ยังไม่มีร่าง">
        <div
          style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}
        >
          <span style={{ fontSize: T.md, color: C.label, lineHeight: 1.6, ...NUM }}>
            กดแก้ค่าเกมเพื่อคัดลอกค่าจากฉบับที่ {latest.version_no} มาแก้ในร่าง ร่างยังไม่มีผลกับผู้เล่นจนกว่าจะเผยแพร่
          </span>
          <Button variant="primary" busy={saveM.isPending || restarting} onClick={start} style={{ minWidth: 160 }}>
            แก้ค่าเกม
          </Button>
        </div>
      </Card>
    );
  return (
    <ConfigForm
      key={`${target}:${generation}`}
      target={target}
      detail={detail}
      draft={draft}
      notify={notify}
      restarting={restarting}
      onRestart={restart}
      onRefresh={refetch}
      onHold={setHeld}
    />
  );
}

function StatsCard({ detail }: { detail: AdminGameConfigDetail }) {
  const liveNo = detail.live.version_no;
  const prevNo = Object.keys(detail.stats)
    .map(Number)
    .filter((n) => n !== liveNo)
    .sort((a, b) => b - a)[0];
  const liveStats = detail.stats[liveNo] ?? {};
  const prevStats = prevNo === undefined ? undefined : (detail.stats[prevNo] ?? {});
  const total = MODES.reduce((n, m) => n + (liveStats[m]?.plays ?? 0), 0);
  const prevTotal = prevStats ? MODES.reduce((n, m) => n + (prevStats[m]?.plays ?? 0), 0) : 0;
  const cell = (v: number | undefined, digits = 0) => (v === undefined ? '–' : digits ? v.toFixed(digits) : fmt(v));
  return (
    <Card title="ผลเล่นจริง" subtitle="จำนวนครั้งและขั้นเฉลี่ยต่อระดับ ไม่นับผลที่ถูกยกเลิกในหน้าตรวจผล">
      {total === 0 ? (
        <EmptyState
          title={`ฉบับที่ ${liveNo} ยังไม่มีผลเล่น`}
          hint={`ตัวเลขจะขึ้นเมื่อผู้เล่นเล่นด่านนี้ด้วยฉบับนี้ ถ้าฉบับนี้เพิ่งมีผล ลองกลับมาดูหลังมีผู้เล่นผ่านด่านสักพัก${
            prevNo !== undefined && prevTotal ? ` (ฉบับที่ ${prevNo} มีผลเล่น ${fmt(prevTotal)} ครั้ง)` : ''
          }`}
        />
      ) : (
        <TableWrap label="ผลเล่นจริง" minWidth={640} maxHeight="none">
          <thead>
            <tr>
              <Th>ระดับ</Th>
              <Th align="right">ฉบับที่ {liveNo} (ใช้อยู่) ครั้ง</Th>
              <Th align="right">ขั้นเฉลี่ย</Th>
              {prevNo !== undefined ? (
                <>
                  <Th align="right">ฉบับที่ {prevNo} ครั้ง</Th>
                  <Th align="right">ขั้นเฉลี่ย</Th>
                </>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {MODES.map((m) => (
              <tr key={m}>
                <td style={{ ...tdStyle(), fontWeight: W.strong }}>{MODE_TH[m]}</td>
                <td style={tdStyle('right')}>{cell(liveStats[m]?.plays ?? 0)}</td>
                <td style={tdStyle('right')}>{cell(liveStats[m]?.avg_step, 1)}</td>
                {prevStats ? (
                  <>
                    <td style={tdStyle('right')}>{cell(prevStats[m]?.plays ?? 0)}</td>
                    <td style={tdStyle('right')}>{cell(prevStats[m]?.avg_step, 1)}</td>
                  </>
                ) : null}
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </Card>
  );
}

function PlantCard({ detail }: { detail: AdminGameConfigDetail }) {
  const c = detail.card;
  const pill = c ? Object.entries(REVIEW_PILL).find(([k]) => k === c.review_status)?.[1] : undefined;
  return (
    <Card title="การ์ดและพืช" subtitle="การ์ดของด่านนี้ในฤดูกาลล่าสุด ข้อความ รูป และคำถามแก้ที่หน้าแก้การ์ด">
      {c ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: T.md, fontWeight: W.strong, color: C.ink, lineHeight: 1.6 }}>{c.plant_name_th}</span>
          <Pill tone={pill?.[1] ?? 'neutral'}>{pill?.[0] ?? 'ไม่ทราบสถานะตรวจ'}</Pill>
          <Link to={P.adminCard(c.template_id)} style={{ ...buttonStyle('secondary', 'sm'), marginLeft: 'auto' }}>
            แก้การ์ดใบนี้
          </Link>
        </div>
      ) : (
        <EmptyState
          title="ด่านนี้ยังไม่มีการ์ดในฤดูกาลล่าสุด"
          hint="เพิ่มพืชและการ์ดของด่านนี้ได้ที่หน้าการ์ดและฤดูกาล"
          action={
            <Link to="/admin/cards" style={buttonStyle('secondary', 'sm')}>
              ไปหน้าการ์ดและฤดูกาล
            </Link>
          }
        />
      )}
    </Card>
  );
}
