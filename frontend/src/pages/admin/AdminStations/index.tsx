// AdminStations (/admin/stations) design: handoff/design/screens/AdminStations.dc.html (docs/02, docs/08, docs/05).
// Table of the 10 stations: the station links to its game settings page (/admin/stations/:target), fallback game of
// the live config version (changed on that page), force the fallback switch, players there now, issue note,
// open/closed. The status pill opens the station panel (open/close with a reason, today's QR, rotate that station's code). Header: rotate every code now, print today's QR.
// Coordinates of the greenhouses are edited in place (saved on blur / Enter).
// The outdoor magnifier (◇) row and the explorer spots' coordinates/radius come from GET /admin/explore-spots; its
// status pill opens the spots panel (open/close, plant of each spot).
// Updates are optimistic: the row changes at once, goes back and shows the error if the server refuses.
import { useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  CONFIG_TARGETS,
  type AdminExploreSpot,
  type AdminExploreSpotPatch,
  type AdminExploreSpotsResponse,
  type AdminGameConfigListRow,
  type AdminStationPatch,
  type AdminStationRow,
} from '@bcq/shared';
import {
  useAdminExploreSpots,
  useAdminStations,
  usePatchExploreSpot,
  usePatchStation,
  useQrPrint,
  useRotateAllQr,
} from '@/api/walk';
import { useReviewBadge } from '@/api/adminFinance';
import { useGameConfigList } from '@/api/adminGameConfig';
import { AdminShell, ErrorLine, useSessionExpired } from '../_shared/AdminShell';
import { ConfirmDialog } from '../_shared/Dialog';
import { Toast, useToast } from '../_shared/Toast';
import { C, GAME_TH, T, errorText, isLens, stationLabel } from '../_shared/ui';
import {
  Button,
  EmptyState,
  LoadError,
  PageHeader,
  Pill,
  Skeleton,
  SkeletonRows,
  TableWrap,
  Th,
  buttonStyle,
  cardStyle,
  tdStyle,
} from '../_shared/kit';
import Switch from '../_shared/Switch';
import { StationDialog } from './StationDialog';
import { GeoSection } from './GeoSection';
import { ExploreDialog, LensRow, SpotsError, pillButton, spotErrorText, spotLabel } from './ExploreSpots';
import { StationLink, VersionCell } from './VersionCell';

const KEY = ['admin', 'stations'] as const;
const SPOT_KEY = ['admin', 'explore-spots'] as const;
const targetOf = (id: number) => CONFIG_TARGETS.find((t) => t === `station-${id}`);
const COLS = ['9%', '18.5%', '22%', '14.6%', '8.7%', '21.3%', '5.9%'];

export default function AdminStations() {
  return (
    <AdminShell active="stations" title="สถานีและ QR" reviewCount={useReviewBadge()}>
      <Stations />
    </AdminShell>
  );
}

function Stations() {
  const qc = useQueryClient();
  const list = useAdminStations();
  const qr = useQrPrint();
  useSessionExpired(list.error ?? qr.error);
  const patchM = usePatchStation();
  const [pending, setPending] = useState<Record<number, number>>({});
  const [openId, setOpenId] = useState<number | null>(null);
  const [askRotateAll, setAskRotateAll] = useState(false);
  const [toast, showToast, clearToast] = useToast();
  const rotateAll = useRotateAllQr();
  const spotsQ = useAdminExploreSpots();
  const spotM = usePatchExploreSpot();
  const [spotPending, setSpotPending] = useState<Record<number, number>>({});
  const [lensOpen, setLensOpen] = useState(false);
  const configQ = useGameConfigList();
  const configOf = (t: string | undefined): AdminGameConfigListRow | undefined =>
    t === undefined ? undefined : configQ.data?.find((c) => c.target === t);

  const rows = list.data ?? [];
  const opened = openId == null ? undefined : rows.find((r) => r.id === openId);

  /** optimistic PATCH of one station; resolves true when the server accepted it */
  async function patch(id: number, p: AdminStationPatch, ok: string): Promise<boolean> {
    const before = qc.getQueryData<AdminStationRow[]>(KEY)?.find((r) => r.id === id);
    if (!before) return false;
    const undo = Object.fromEntries(
      Object.keys(p).map((k) => [k, before[k as keyof AdminStationRow]]),
    ) as Partial<AdminStationRow>;
    await qc.cancelQueries({ queryKey: KEY });
    const merge = (part: Partial<AdminStationRow>) =>
      qc.setQueryData<AdminStationRow[]>(KEY, (old) => old?.map((r) => (r.id === id ? { ...r, ...part } : r)));
    merge(p as Partial<AdminStationRow>);
    setPending((x) => ({ ...x, [id]: (x[id] ?? 0) + 1 }));
    try {
      const row = await patchM.mutateAsync({ id, patch: p });
      merge(row);
      showToast('ok', ok);
      return true;
    } catch (e) {
      merge(undo);
      showToast('err', `${stationLabel(before)}: ${errorText(e)}`);
      return false;
    } finally {
      setPending((x) => ({ ...x, [id]: Math.max(0, (x[id] ?? 1) - 1) }));
    }
  }

  /** optimistic PATCH of one explorer spot (a new plant waits for the server: the card comes with it) */
  async function patchSpot(id: number, p: AdminExploreSpotPatch, ok: string): Promise<boolean> {
    const before = qc.getQueryData<AdminExploreSpotsResponse>(SPOT_KEY)?.spots.find((s) => s.id === id);
    if (!before) return false;
    const { plant_id: _plant, ...quick } = p;
    const undo = Object.fromEntries(
      Object.keys(quick).map((k) => [k, before[k as keyof AdminExploreSpot]]),
    ) as Partial<AdminExploreSpot>;
    await qc.cancelQueries({ queryKey: SPOT_KEY });
    const merge = (part: Partial<AdminExploreSpot>) =>
      qc.setQueryData<AdminExploreSpotsResponse>(SPOT_KEY, (old) =>
        old ? { ...old, spots: old.spots.map((s) => (s.id === id ? { ...s, ...part } : s)) } : old,
      );
    merge(quick);
    setSpotPending((x) => ({ ...x, [id]: (x[id] ?? 0) + 1 }));
    try {
      const row = await spotM.mutateAsync({ id, patch: p });
      merge(row);
      showToast('ok', ok);
      return true;
    } catch (e) {
      merge(undo);
      showToast('err', `${spotLabel(before)}: ${spotErrorText(e)}`);
      return false;
    } finally {
      setSpotPending((x) => ({ ...x, [id]: Math.max(0, (x[id] ?? 1) - 1) }));
    }
  }

  return (
    <>
      <PageHeader
        title="สถานีและ QR"
        subtitle={<>QR ถาวร พิมพ์ครั้งเดียวติดที่โรงเรือน รหัสเปลี่ยนเฉพาะเมื่อกด &quot;เปลี่ยนรหัสตอนนี้&quot;</>}
        actions={
          <>
            <Button onClick={() => setAskRotateAll(true)}>เปลี่ยนรหัสตอนนี้</Button>
            <Link to="/admin/stations/qr-print" style={buttonStyle('primary')}>
              พิมพ์ QR สถานี
            </Link>
          </>
        }
      />

      <section aria-label="สถานี" style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {list.isError ? (
          <LoadError error={list.error} onRetry={() => list.refetch()} retrying={list.isFetching} />
        ) : list.isPending ? (
          <SkeletonRows rows={11} height={30} label="กำลังโหลดสถานี" />
        ) : rows.length === 0 ? (
          <EmptyState
            title="ยังไม่มีสถานีในระบบ"
            hint="สถานีถูกสร้างตอนตั้งระบบ ลองโหลดหน้านี้ใหม่ หากยังว่างอยู่ให้แจ้งผู้ดูแลระบบ"
            action={
              <Button size="sm" onClick={() => list.refetch()}>
                ลองโหลดอีกครั้ง
              </Button>
            }
          />
        ) : (
          <TableWrap label="สถานี" minWidth={860} maxHeight="none">
            <colgroup>
              {COLS.map((w, i) => (
                <col key={i} style={{ width: w }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <Th>สถานี</Th>
                <Th>เกมหลัก</Th>
                <Th>เกมสำรอง</Th>
                <Th>ใช้เกมสำรองแทน</Th>
                <Th>อยู่ตอนนี้</Th>
                <Th>แจ้งปัญหา</Th>
                <Th>สถานะ</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <StationRow
                  key={r.id}
                  r={r}
                  config={configOf(targetOf(r.id))}
                  configLoading={configQ.isPending}
                  busy={!!pending[r.id]}
                  onPatch={patch}
                  onOpen={() => setOpenId(r.id)}
                />
              ))}
              {spotsQ.data?.spots.length ? (
                <LensRow
                  data={spotsQ.data}
                  config={configOf('explorer')}
                  configLoading={configQ.isPending}
                  busy={Object.values(spotPending).some(Boolean)}
                  onOpen={() => setLensOpen(true)}
                />
              ) : null}
              {spotsQ.isPending ? (
                <tr>
                  <td colSpan={7} style={tdStyle()}>
                    <Skeleton height={34} />
                  </td>
                </tr>
              ) : null}
              {spotsQ.isError ? (
                <tr>
                  <td colSpan={7} style={tdStyle()}>
                    <SpotsError error={spotsQ.error} onRetry={() => spotsQ.refetch()} retrying={spotsQ.isFetching} />
                  </td>
                </tr>
              ) : null}
            </tbody>
          </TableWrap>
        )}
      </section>
      <p style={{ margin: 0, fontSize: T.xs, lineHeight: 1.6, color: C.muted }}>
        ปิดสถานี = ผู้เล่นเห็นป้าย &quot;สถานีปิดชั่วคราว&quot; และระบบแนะนำสถานีที่ใกล้ที่สุดแทน จุดสำรวจกลางแจ้งใช้ตำแหน่ง ไม่ใช้ QR
      </p>

      <GeoSection
        rows={rows}
        busy={pending}
        onPatch={patch}
        spots={spotsQ.data?.spots}
        spotBusy={spotPending}
        onPatchSpot={patchSpot}
        onInvalid={(t) => showToast('err', t)}
        loading={list.isPending}
        error={list.error}
        onRetry={() => list.refetch()}
      />

      {opened ? (
        <StationDialog
          key={opened.id}
          station={opened}
          fallback={configQ.data ? (configOf(targetOf(opened.id))?.fallback_game ?? null) : undefined}
          qr={qr.data?.find((q) => q.station_id === opened.id)}
          qrError={qr.error}
          busy={!!pending[opened.id]}
          onPatch={(p, ok) => patch(opened.id, p, ok)}
          onClose={() => setOpenId(null)}
          onRotated={(t) => showToast('ok', t)}
        />
      ) : null}
      {lensOpen && spotsQ.data ? (
        <ExploreDialog data={spotsQ.data} busy={spotPending} onPatch={patchSpot} onClose={() => setLensOpen(false)} />
      ) : null}
      <ConfirmDialog
        open={askRotateAll}
        title="เปลี่ยนรหัส QR ทุกสถานีตอนนี้?"
        body={<>ป้าย QR ที่ติดไว้แล้วของทุกสถานีจะสแกนไม่ได้ทันที ต้องพิมพ์ป้ายใหม่ไปติดแทนทุกโรงเรือน ใช้เมื่อรหัสหลุดหรือมีคนถ่ายป้ายไปใช้นอกสวน</>}
        confirmLabel="เปลี่ยนรหัสทุกสถานี"
        danger
        busy={rotateAll.isPending}
        error={<ErrorLine error={rotateAll.error} />}
        onClose={() => {
          setAskRotateAll(false);
          rotateAll.reset();
        }}
        onConfirm={() =>
          rotateAll.mutate(undefined, {
            onSuccess: () => {
              setAskRotateAll(false);
              showToast('ok', 'เปลี่ยนรหัส QR ทุกสถานีแล้ว พิมพ์ป้ายใหม่ไปติดแทน');
            },
          })
        }
      />
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}

function StationRow({
  r,
  config,
  configLoading,
  busy,
  onPatch,
  onOpen,
}: {
  r: AdminStationRow;
  config: AdminGameConfigListRow | undefined;
  configLoading: boolean;
  busy: boolean;
  onPatch: (id: number, p: AdminStationPatch, ok: string) => Promise<boolean>;
  onOpen: () => void;
}) {
  const on = r.force_fallback;
  const issue = r.closed_reason?.trim();
  const label = stationLabel(r);
  return (
    <tr style={{ background: r.active ? 'transparent' : C.offRow }} aria-busy={busy || undefined}>
      <td style={tdStyle()}>
        <StationLink target={targetOf(r.id)} label={label} />
      </td>
      <td style={tdStyle()}>{GAME_TH[r.game] ?? r.game}</td>
      <td style={tdStyle()}>
        <VersionCell row={config} loading={configLoading} />
      </td>
      <td style={tdStyle()}>
        <Switch
          checked={on}
          label={`บังคับเกมสำรอง ${label}`}
          disabled={busy}
          onChange={(next) =>
            void onPatch(r.id, { force_fallback: next }, next ? `${label} ใช้เกมสำรองแทนแล้ว` : `${label} กลับไปใช้เกมหลัก`)
          }
        />
      </td>
      <td style={tdStyle()} title={`เช็กอินวันนี้ ${r.checkins_today} ครั้ง`}>
        {r.active_now ?? '–'}
      </td>
      <td style={{ ...tdStyle(), color: issue ? C.issue : C.muted }}>{issue || '–'}</td>
      <td style={tdStyle()}>
        <button
          type="button"
          onClick={onOpen}
          aria-haspopup="dialog"
          aria-label={`${label} ${r.active ? 'เปิด' : 'ปิด'} เปิด/ปิด${isLens(r) ? '' : 'และดู QR'}`}
          style={pillButton}
        >
          <Pill tone={r.active ? 'ok' : 'danger'}>{r.active ? 'เปิด' : 'ปิด'}</Pill>
        </button>
      </td>
    </tr>
  );
}
