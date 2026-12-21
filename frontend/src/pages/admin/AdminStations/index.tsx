import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { CONFIG_TARGETS } from '@bcq/shared';
import type {
  AdminExploreSpot,
  AdminExploreSpotPatch,
  AdminExploreSpotsResponse,
  AdminStationPatch,
  AdminStationRow,
} from '@bcq/shared';
import {
  useAdminExploreSpots,
  useAdminStations,
  usePatchExploreSpot,
  usePatchStation,
  useRotateAllQr,
} from '@/api/walk';
import { P } from '@/app/paths';
import { ErrorLine, useSessionExpired } from '../_shared/AdminShell';
import Switch from '../_shared/Switch';
import { Toast, useToast } from '../_shared/Toast';
import { GAME_TH, errorText, stationLabel } from '../_shared/ui';
import {
  AdminShell,
  Button,
  ConfirmDialog,
  EmptyState,
  LoadError,
  Panel,
  Pill,
  Skeleton,
  SkeletonRows,
  TOURS,
  TableWrap,
  Tabs,
  Th,
  buttonClass,
  buttonStyle,
  tdStyle,
  useShellHead,
  useTab,
} from '../_shared/kit';
import { Problem, StationName } from './cells';
import { ExploreDialog, LensRow, SpotsError, pillButton, spotErrorText, spotLabel } from './ExploreSpots';
import GeoSection from './GeoSection';
import { isTouched, placeState, placesOf } from './places';
import type { Place, PlaceDrafts, PlacePatch } from './places';
import { problemsFirst, stationProblem } from './problems';
import { StationDialog } from './StationDialog';

const KEY = ['admin', 'stations'] as const;
const SPOT_KEY = ['admin', 'explore-spots'] as const;
const COLS = ['25%', '10%', '19%', '17%', '11%', '8%', '10%'];
const TABS = ['stations', 'geo'] as const;
type TabKey = (typeof TABS)[number];

export default function AdminStations() {
  const [tab, setTab] = useTab(TABS, 'stations');
  return (
    <AdminShell active="stations" title="สถานีและเกม" tour={tab === 'geo' ? TOURS.stationsGeo : TOURS.stations}>
      <Stations tab={tab} onTab={setTab} />
    </AdminShell>
  );
}

interface StationsProps {
  tab: TabKey;
  onTab: (tab: TabKey) => void;
}

function Stations({ tab, onTab }: StationsProps) {
  const qc = useQueryClient();
  const list = useAdminStations();
  const spotsQ = useAdminExploreSpots();
  useSessionExpired(list.error ?? spotsQ.error);
  useShellHead({ updatedAt: list.dataUpdatedAt || undefined });
  const patchM = usePatchStation();
  const spotM = usePatchExploreSpot();
  const rotateAll = useRotateAllQr();
  const [pending, setPending] = useState<Record<number, number>>({});
  const [spotPending, setSpotPending] = useState<Record<number, number>>({});
  const [openId, setOpenId] = useState<number | null>(null);
  const [lensOpen, setLensOpen] = useState(false);
  const [askRotateAll, setAskRotateAll] = useState(false);
  const [drafts, setDrafts] = useState<PlaceDrafts>({});
  const [order, setOrder] = useState<number[] | null>(null);
  const [toast, showToast, clearToast] = useToast();

  const data = list.data ?? [];
  const spots = spotsQ.data?.spots ?? [];
  if (data.length && !order) setOrder(problemsFirst(data));
  const rows = [...data].sort((a, b) => (order?.indexOf(a.id) ?? 0) - (order?.indexOf(b.id) ?? 0));
  const opened = openId == null ? undefined : data.find((r) => r.id === openId);
  const ready = !!list.data && !!spotsQ.data;
  const places = placesOf(data, spots);
  const unsaved = places.some((p) => drafts[p.key] && isTouched(placeState(p, drafts[p.key])));

  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  async function patch(id: number, p: AdminStationPatch, ok: string): Promise<boolean> {
    const before = qc.getQueryData<AdminStationRow[]>(KEY)?.find((r) => r.id === id);
    if (!before) return false;
    const undo: Partial<AdminStationRow> = Object.fromEntries(
      Object.keys(p).map((k) => [k, before[k as keyof AdminStationRow]]),
    );
    await qc.cancelQueries({ queryKey: KEY });
    const merge = (part: Partial<AdminStationRow>) =>
      qc.setQueryData<AdminStationRow[]>(KEY, (old) => old?.map((r) => (r.id === id ? { ...r, ...part } : r)));
    merge(p);
    setPending((x) => ({ ...x, [id]: (x[id] ?? 0) + 1 }));
    try {
      merge(await patchM.mutateAsync({ id, patch: p }));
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

  const mergeSpot = (id: number, part: Partial<AdminExploreSpot>) =>
    qc.setQueryData<AdminExploreSpotsResponse>(SPOT_KEY, (old) =>
      old ? { ...old, spots: old.spots.map((s) => (s.id === id ? { ...s, ...part } : s)) } : old,
    );

  async function patchSpot(id: number, p: AdminExploreSpotPatch, ok: string): Promise<boolean> {
    const before = qc.getQueryData<AdminExploreSpotsResponse>(SPOT_KEY)?.spots.find((s) => s.id === id);
    if (!before) return false;
    const { plant_id: _plant, ...quick } = p;
    const undo: Partial<AdminExploreSpot> = Object.fromEntries(
      Object.keys(quick).map((k) => [k, before[k as keyof AdminExploreSpot]]),
    );
    await qc.cancelQueries({ queryKey: SPOT_KEY });
    mergeSpot(id, quick);
    setSpotPending((x) => ({ ...x, [id]: (x[id] ?? 0) + 1 }));
    try {
      mergeSpot(id, await spotM.mutateAsync({ id, patch: p }));
      showToast('ok', ok);
      return true;
    } catch (e) {
      mergeSpot(id, undo);
      showToast('err', `${spotLabel(before)}: ${spotErrorText(e)}`);
      return false;
    } finally {
      setSpotPending((x) => ({ ...x, [id]: Math.max(0, (x[id] ?? 1) - 1) }));
    }
  }

  async function savePlace(place: Place, p: PlacePatch): Promise<string | null> {
    try {
      if (place.kind === 'spot') {
        mergeSpot(place.id, await spotM.mutateAsync({ id: place.id, patch: p }));
        return null;
      }
      const row = await patchM.mutateAsync({ id: place.id, patch: { lat: p.lat, lng: p.lng } });
      qc.setQueryData<AdminStationRow[]>(KEY, (old) => old?.map((r) => (r.id === place.id ? { ...r, ...row } : r)));
      return null;
    } catch (e) {
      return place.kind === 'spot' ? spotErrorText(e) : errorText(e);
    }
  }

  return (
    <>
      <Tabs
        label="สถานีและเกม"
        value={tab}
        onChange={onTab}
        tabs={[
          { key: 'stations', label: 'สถานี', count: ready ? data.length + (spots.length ? 1 : 0) : undefined },
          { key: 'geo', label: 'พิกัด', count: ready ? data.length + spots.length : undefined },
        ]}
      />
      {tab === 'geo' ? (
        <GeoSection
          places={places}
          drafts={drafts}
          onDrafts={setDrafts}
          onSave={savePlace}
          notify={showToast}
          loading={list.isPending || spotsQ.isPending}
          error={ready ? null : (list.error ?? spotsQ.error)}
          retrying={list.isFetching || spotsQ.isFetching}
          onRetry={() => {
            if (list.isError) void list.refetch();
            if (spotsQ.isError) void spotsQ.refetch();
          }}
        />
      ) : (
        <Panel
          attached
          label="สถานี"
          note="สถานีที่มีปัญหาอยู่บนสุด สถานีที่ปิด ผู้เล่นเห็นป้าย สถานีปิดชั่วคราว และได้คำแนะนำสถานีใกล้ที่สุดแทน"
          actions={
            <>
              <Button onClick={() => setAskRotateAll(true)}>เปลี่ยนรหัสตอนนี้</Button>
              <Link
                to="/admin/stations/qr-print"
                data-tour="qr-signs"
                className={buttonClass('primary')}
                style={buttonStyle('primary')}
              >
                พิมพ์ QR สถานี
              </Link>
            </>
          }
        >
          {list.isError && !list.data ? (
            <LoadError error={list.error} onRetry={() => void list.refetch()} retrying={list.isFetching} />
          ) : list.isPending ? (
            <SkeletonRows rows={11} height={48} label="กำลังโหลดสถานี" />
          ) : rows.length === 0 ? (
            <EmptyState
              title="ยังไม่มีสถานีในระบบ"
              hint="สถานีถูกสร้างตอนตั้งระบบ ลองโหลดหน้านี้ใหม่ หากยังว่างอยู่ให้แจ้งผู้ดูแลระบบ"
              action={
                <Button size="sm" onClick={() => void list.refetch()}>
                  ลองโหลดอีกครั้ง
                </Button>
              }
            />
          ) : (
            <TableWrap label="สถานี" minWidth={780} maxHeight="none">
              <colgroup>
                {COLS.map((w, i) => (
                  <col key={i} style={{ width: w }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <Th>สถานีและเกมหลัก</Th>
                  <Th align="right">อยู่ตอนนี้</Th>
                  <Th>ปัญหา</Th>
                  <Th>เกมสำรอง</Th>
                  <Th>ใช้เกมสำรอง</Th>
                  <Th>สถานะ</Th>
                  <Th aria-label="แก้ไข" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <StationRow key={r.id} r={r} busy={!!pending[r.id]} onPatch={patch} onOpen={() => setOpenId(r.id)} />
                ))}
                {spotsQ.data && spots.length ? (
                  <LensRow
                    data={spotsQ.data}
                    busy={Object.values(spotPending).some(Boolean)}
                    onOpen={() => setLensOpen(true)}
                  />
                ) : null}
                {!spotsQ.data ? (
                  <tr>
                    <td colSpan={COLS.length} style={tdStyle()}>
                      {spotsQ.isError ? (
                        <SpotsError
                          error={spotsQ.error}
                          onRetry={() => void spotsQ.refetch()}
                          retrying={spotsQ.isFetching}
                        />
                      ) : (
                        <Skeleton height={48} />
                      )}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </TableWrap>
          )}
        </Panel>
      )}

      {opened ? (
        <StationDialog
          key={opened.id}
          station={opened}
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
        body="ป้าย QR ที่ติดไว้แล้วของทุกสถานีจะสแกนไม่ได้ทันที ต้องพิมพ์ป้ายใหม่ไปติดแทนทุกโรงเรือน ใช้เมื่อรหัสหลุดหรือมีคนถ่ายป้ายไปใช้นอกสวน"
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

interface StationRowProps {
  r: AdminStationRow;
  busy: boolean;
  onPatch: (id: number, p: AdminStationPatch, ok: string) => Promise<boolean>;
  onOpen: () => void;
}

function StationRow({ r, busy, onPatch, onOpen }: StationRowProps) {
  const label = stationLabel(r);
  const target = CONFIG_TARGETS.find((t) => t === `station-${r.id}`);
  const page = target ? P.adminStationConfig(target) : '/admin/stations';
  return (
    <tr aria-busy={busy || undefined}>
      <td style={tdStyle()}>
        <StationName to={page} name={`${r.id} ${r.name.th ?? ''}`} sub={r.title?.th || GAME_TH[r.game]} />
      </td>
      <td style={tdStyle('right')}>{r.active_now ?? 0} คน</td>
      <td style={tdStyle()}>
        <Problem text={stationProblem(r)} />
      </td>
      <td style={tdStyle()}>{GAME_TH[r.fallback_game]}</td>
      <td style={tdStyle()}>
        <Switch
          checked={r.force_fallback}
          label={`ใช้เกมสำรองที่${label}`}
          disabled={busy}
          onChange={(next) =>
            void onPatch(r.id, { force_fallback: next }, next ? `${label} ใช้เกมสำรองแทนแล้ว` : `${label} กลับไปใช้เกมหลัก`)
          }
        />
      </td>
      <td style={tdStyle()}>
        <button
          type="button"
          onClick={onOpen}
          aria-haspopup="dialog"
          aria-label={`${label} ${r.active ? 'เปิด' : 'ปิด'} เปิดหรือปิดสถานีและดู QR`}
          style={pillButton}
        >
          <Pill tone={r.active ? 'ok' : 'danger'}>{r.active ? 'เปิด' : 'ปิด'}</Pill>
        </button>
      </td>
      <td style={tdStyle('right')}>
        <Link
          to={page}
          aria-label={`แก้รายละเอียดเกม${label}`}
          className={buttonClass('secondary', 'soft')}
          style={buttonStyle('secondary', 'md', false, 'soft')}
        >
          แก้ไข
        </Link>
      </td>
    </tr>
  );
}
