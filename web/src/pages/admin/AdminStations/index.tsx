// AdminStations (/admin/stations) · design: handoff/design/screens/AdminStations.dc.html (docs/02, docs/08, docs/05).
// Table of the 10 stations: fallback game (only the games that fit the station, from fallback_options), force the
// fallback switch, players there now, issue note, open/closed. The status pill opens the station panel
// (open/close with a reason, today's QR, rotate that station's code). Header: rotate every code now, print today's QR.
// Coordinates of the greenhouses are edited in place (saved on blur / Enter).
// The outdoor magnifier (◇) row and the explorer spots' coordinates/radius come from GET /admin/explore-spots; its
// status pill opens the spots panel (open/close, plant of each spot).
// Updates are optimistic: the row changes at once, goes back and shows the error if the server refuses.
import { useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  FALLBACK_GAMES,
  type AdminExploreSpot,
  type AdminExploreSpotPatch,
  type AdminExploreSpotsResponse,
  type AdminStationPatch,
  type AdminStationRow,
  type GameId,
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
import { AdminShell, ErrorLine, useSessionExpired } from '../_shared/AdminShell';
import { ConfirmDialog } from '../_shared/Dialog';
import { Toast, useToast } from '../_shared/Toast';
import {
  C,
  GAME_TH,
  HEAD,
  btnOutline,
  btnPrimary,
  errorText,
  isLens,
  stationLabel,
  stationNo,
} from '../_shared/ui';
import { StationDialog } from './StationDialog';
import { GeoSection } from './GeoSection';
import { ExploreDialog, LensRow, SpotsError, spotErrorText, spotLabel } from './ExploreSpots';

const KEY = ['admin', 'stations'] as const;
const SPOT_KEY = ['admin', 'explore-spots'] as const;

// line heights reproduce the design's box sizes (its screenshot used the system fallback fonts)
const th = { fontWeight: 500, padding: '8px 6px', lineHeight: '21px' } as const;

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
    const undo = Object.fromEntries(Object.keys(quick).map((k) => [k, before[k as keyof AdminExploreSpot]])) as Partial<AdminExploreSpot>;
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
      <div
        style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}
      >
        <div>
          <h1 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 26, lineHeight: '42px' }}>สถานีและ QR</h1>
          <div style={{ fontSize: 14, lineHeight: '21px', color: C.muted }}>
            QR ถาวร พิมพ์ครั้งเดียวติดที่โรงเรือน รหัสเปลี่ยนเฉพาะเมื่อกด &quot;เปลี่ยนรหัสตอนนี้&quot;
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={() => setAskRotateAll(true)} style={btnOutline}>
            เปลี่ยนรหัสตอนนี้
          </button>
          <Link to="/admin/stations/qr-print" style={btnPrimary}>
            พิมพ์ QR สถานี
          </Link>
        </div>
      </div>

      <section
        aria-label="สถานี"
        style={{ background: '#FFFFFF', borderRadius: 16, padding: '18px 20px', boxSizing: 'border-box' }}
      >
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', minWidth: 860, borderCollapse: 'collapse', fontSize: 14 }}>
            {/* column widths of the design table (its 11th row, the outdoor lens, widened them) */}
            <colgroup>
              {['6.2%', '18.5%', '24%', '15.6%', '8.7%', '21.1%', '5.9%'].map((w, i) => (
                <col key={i} style={{ width: w }} />
              ))}
            </colgroup>
            <thead>
              <tr style={{ textAlign: 'left', color: C.muted, fontSize: 13, borderBottom: `1px solid ${C.line}` }}>
                <th style={th}>สถานี</th>
                <th style={th}>เกมหลัก</th>
                <th style={th}>เกมสำรอง</th>
                <th style={th}>ใช้เกมสำรองแทน</th>
                <th style={th}>อยู่ตอนนี้</th>
                <th style={th}>แจ้งปัญหา</th>
                <th style={th}>สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <StationRow key={r.id} r={r} busy={!!pending[r.id]} onPatch={patch} onOpen={() => setOpenId(r.id)} />
              ))}
              {rows.length && spotsQ.data?.spots.length ? (
                <LensRow
                  data={spotsQ.data}
                  busy={Object.values(spotPending).some(Boolean)}
                  onOpen={() => setLensOpen(true)}
                />
              ) : null}
              {rows.length && spotsQ.isError ? (
                <tr>
                  <td colSpan={7} style={{ padding: '14px 6px' }}>
                    <SpotsError error={spotsQ.error} onRetry={() => spotsQ.refetch()} />
                  </td>
                </tr>
              ) : null}
              {list.isPending || list.isError ? (
                <tr>
                  <td colSpan={7} style={{ padding: '14px 6px', color: C.muted }}>
                    {list.isError ? (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <ErrorLine error={list.error} />
                        <button type="button" onClick={() => list.refetch()} style={btnOutline}>
                          ลองใหม่
                        </button>
                      </span>
                    ) : (
                      'กำลังโหลด…'
                    )}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
      <p style={{ margin: 0, fontSize: 13.5, lineHeight: '22px', color: C.muted }}>
        ปิดสถานี = ผู้เล่นเห็นป้าย &quot;สถานีปิดชั่วคราว&quot; และระบบแนะนำสถานีที่ใกล้ที่สุดแทน · จุดสำรวจกลางแจ้งใช้ตำแหน่ง ไม่ใช้ QR
      </p>

      <GeoSection
        rows={rows}
        busy={pending}
        onPatch={patch}
        spots={spotsQ.data?.spots}
        spotBusy={spotPending}
        onPatchSpot={patchSpot}
        onInvalid={(t) => showToast('err', t)}
      />

      {opened ? (
        <StationDialog
          key={opened.id}
          station={opened}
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
        body={
          <>
            ป้าย QR ที่ติดไว้แล้วของทุกสถานีจะสแกนไม่ได้ทันที ต้องพิมพ์ป้ายใหม่ไปติดแทนทุกโรงเรือน ·
            ใช้เมื่อรหัสหลุดหรือมีคนถ่ายป้ายไปใช้นอกสวน
          </>
        }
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
  busy,
  onPatch,
  onOpen,
}: {
  r: AdminStationRow;
  busy: boolean;
  onPatch: (id: number, p: AdminStationPatch, ok: string) => Promise<boolean>;
  onOpen: () => void;
}) {
  const options: GameId[] = r.fallback_options?.length ? [...r.fallback_options] : [...FALLBACK_GAMES];
  if (!options.includes(r.fallback_game)) options.unshift(r.fallback_game);
  const on = r.force_fallback;
  const issue = r.closed_reason?.trim();
  const label = stationLabel(r);
  return (
    <tr
      style={{ borderBottom: `1px solid ${C.rowLine}`, background: r.active ? 'transparent' : C.offRow }}
      aria-busy={busy || undefined}
    >
      <td style={{ padding: '10px 6px', fontWeight: 600, lineHeight: '16px' }}>{stationNo(r)}</td>
      <td>{GAME_TH[r.game] ?? r.game}</td>
      <td>
        <select
          aria-label={`เกมสำรอง${label}`}
          value={r.fallback_game}
          disabled={busy}
          onChange={(e) => {
            const g = e.target.value as GameId;
            void onPatch(r.id, { fallback_game: g }, `${label} ใช้เกมสำรอง ${GAME_TH[g] ?? g}`);
          }}
          style={{
            padding: '0 12px',
            borderRadius: 10,
            border: `1.5px solid ${C.field}`,
            background: '#FFFFFF',
            color: C.ink,
            boxSizing: 'border-box',
            width: 168,
            height: 34,
            display: 'inline-flex',
            alignItems: 'center',
            fontSize: 13.5,
          }}
        >
          {options.map((g) => (
            <option key={g} value={g}>
              {GAME_TH[g] ?? g}
            </option>
          ))}
        </select>
      </td>
      <td>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={`บังคับเกมสำรอง ${label}`}
          disabled={busy}
          onClick={() =>
            void onPatch(r.id, { force_fallback: !on }, on ? `${label} กลับไปใช้เกมหลัก` : `${label} ใช้เกมสำรองแทนแล้ว`)
          }
          style={{
            position: 'relative',
            display: 'inline-block',
            width: 44,
            height: 24,
            padding: 0,
            border: 0,
            cursor: 'pointer',
            borderRadius: 999,
            background: on ? C.green : C.switchOff,
          }}
        >
          <span
            style={{
              position: 'absolute',
              top: 3,
              left: on ? 23 : 3,
              width: 18,
              height: 18,
              borderRadius: '50%',
              background: '#FFFFFF',
            }}
          />
        </button>
      </td>
      <td title={`เช็กอินวันนี้ ${r.checkins_today} ครั้ง`}>{r.active_now ?? '–'}</td>
      <td style={{ color: issue ? C.issue : C.muted }}>{issue || '–'}</td>
      <td>
        <button
          type="button"
          onClick={onOpen}
          aria-haspopup="dialog"
          aria-label={`${label} ${r.active ? 'เปิด' : 'ปิด'} · เปิด/ปิด${isLens(r) ? '' : 'และดู QR'}`}
          style={{
            border: 0,
            fontFamily: HEAD,
            fontWeight: 600,
            fontSize: 12.5,
            lineHeight: 'normal',
            padding: '3px 10px',
            borderRadius: 999,
            background: r.active ? C.okBg : C.offBg,
            color: r.active ? C.okFg : C.offFg,
          }}
        >
          {r.active ? 'เปิด' : 'ปิด'}
        </button>
      </td>
    </tr>
  );
}
