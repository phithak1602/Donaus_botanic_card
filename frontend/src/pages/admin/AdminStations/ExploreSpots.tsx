// The outdoor magnifier (◇, docs/08 "ตาราง 10 สถานี + แว่นขยาย"): its row in the station table and the panel its
// status pill opens (per spot E1–E3: open/close and which plant = which explorer card of the season on the map).
// Coordinates and alert radius of the spots are edited in the coordinates table (GeoSection).
// The magnifier has no fallback game (it plays on a picture without a camera, DECISIONS.md) and no check-in: the
// fallback column says "ไม่มี" with the live config version and the force switch is shown disabled; "อยู่ตอนนี้"
// counts players who played a spot within the check-in token window (settings.checkin_token_minutes), the window a
// station's count uses.
import { useState, type CSSProperties } from 'react';
import type {
  AdminExploreSpot,
  AdminExploreSpotPatch,
  AdminExploreSpotsResponse,
  AdminGameConfigListRow,
} from '@bcq/shared';
import { isApiError } from '@/api/client';
import { Dialog, DialogActions } from '../_shared/Dialog';
import { ErrorLine } from '../_shared/AdminShell';
import Choice from '../_shared/Choice';
import { C, GAME_TH, RADIUS, T, W, errorText } from '../_shared/ui';
import { Button, EmptyState, Field, Pill, tdStyle } from '../_shared/kit';
import { StationLink, VersionCell } from './VersionCell';

export const pillButton: CSSProperties = {
  border: 0,
  padding: 0,
  background: 'none',
  cursor: 'pointer',
  borderRadius: RADIUS.pill,
};

const switchTrack: CSSProperties = {
  position: 'relative',
  display: 'inline-block',
  flex: 'none',
  width: 44,
  height: 24,
  borderRadius: RADIUS.pill,
};

const switchKnob = (on: boolean): CSSProperties => ({
  position: 'absolute',
  top: 3,
  left: 3,
  width: 18,
  height: 18,
  borderRadius: '50%',
  background: C.card,
  transform: on ? 'translateX(20px)' : 'none',
  transition: 'transform 150ms',
});

export type SpotPatch = (id: number, p: AdminExploreSpotPatch, ok: string) => Promise<boolean>;

const REVIEW_TH: Record<NonNullable<AdminExploreSpot['card']>['review_status'], string> = {
  draft: 'ร่าง',
  review: 'รอตรวจ',
  approved: 'อนุมัติแล้ว',
  returned: 'ส่งกลับแก้',
};

/** "◇ หญ้าต้น" (coordinates table) */
export const spotName = (s: AdminExploreSpot) => `◇ ${s.plant.name_th}`;
/** "จุดสำรวจ E1 หญ้าต้น" (messages) */
export const spotLabel = (s: AdminExploreSpot) => `จุดสำรวจ ${s.code} ${s.plant.name_th}`;

export function spotErrorText(e: unknown): string {
  if (isApiError(e, 'SPOT_NOT_FOUND')) return 'ไม่พบจุดสำรวจนี้';
  if (isApiError(e, 'PLANT_NOT_FOUND')) return 'ไม่พบพืชนี้';
  if (isApiError(e, 'NO_EXPLORER_CARD')) return 'พืชนี้ไม่มีการ์ดนักสำรวจในฤดูกาลปัจจุบัน (เพิ่มในหน้าการ์ดและฤดูกาลก่อน)';
  if (isApiError(e, 'PLANT_IN_USE')) return 'พืชนี้อยู่ที่จุดสำรวจอื่นแล้ว';
  return errorText(e);
}

function statusOf(spots: AdminExploreSpot[]) {
  const open = spots.filter((s) => s.active).length;
  if (!open) return { text: 'ปิด', on: false };
  return { text: open === spots.length ? 'เปิด' : `เปิด ${open}/${spots.length}`, on: true };
}

/** Problems shown in the "แจ้งปัญหา" cell: closed spots, spots without coordinates or without a card this season. */
function issueOf(spots: AdminExploreSpot[]): string {
  const out: string[] = [];
  const closed = spots.filter((s) => !s.active);
  if (closed.length && closed.length < spots.length) out.push(`ปิด ${closed.map((s) => s.code).join(', ')}`);
  const noPlace = spots.filter((s) => s.active && (s.lat == null || s.lng == null)).length;
  if (noPlace) out.push(`ยังไม่มีพิกัด ${noPlace} จุด`);
  const noCard = spots.filter((s) => s.active && !s.card).length;
  if (noCard) out.push(`ไม่มีการ์ดฤดูกาลนี้ ${noCard} จุด`);
  return out.join(', ');
}

export function LensRow({
  data,
  config,
  configLoading,
  busy,
  onOpen,
}: {
  data: AdminExploreSpotsResponse;
  config: AdminGameConfigListRow | undefined;
  configLoading: boolean;
  busy: boolean;
  onOpen: () => void;
}) {
  const spots = data.spots;
  const st = statusOf(spots);
  const issue = issueOf(spots);
  const plays = spots.reduce((n, s) => n + s.plays_today, 0);
  return (
    <tr style={{ background: st.on ? 'transparent' : C.offRow }} aria-busy={busy || undefined}>
      <td style={tdStyle()}>
        <StationLink target="explorer" label="แว่นขยาย" />
      </td>
      <td style={tdStyle()}>{GAME_TH.explorer_lens}</td>
      <td style={tdStyle()}>
        <VersionCell row={config} loading={configLoading} title="แว่นขยายเล่นได้โดยไม่ใช้กล้อง (เล็งบนภาพแทน) จึงไม่มีเกมสำรอง" />
      </td>
      <td style={tdStyle()}>
        <button
          type="button"
          role="switch"
          aria-checked={false}
          disabled
          aria-label="บังคับเกมสำรอง แว่นขยาย (ไม่มีเกมสำรอง)"
          title="แว่นขยายไม่มีเกมสำรอง"
          style={{ ...switchTrack, padding: 0, border: 0, cursor: 'not-allowed', background: C.switchOff }}
        >
          <span style={switchKnob(false)} />
        </button>
      </td>
      <td style={tdStyle()} title={`ผู้เล่นที่เล่นแว่นขยายในช่วงเวลาเดียวกับอายุเช็กอินสถานี วันนี้เล่น ${plays} ครั้ง`}>
        {data.players_now}
      </td>
      <td style={{ ...tdStyle(), color: issue ? C.issue : C.muted }}>{issue || '–'}</td>
      <td style={tdStyle()}>
        <button
          type="button"
          onClick={onOpen}
          aria-haspopup="dialog"
          aria-label={`แว่นขยาย ${st.text} เปิด/ปิดและเลือกพืชของจุดสำรวจ`}
          style={pillButton}
        >
          <Pill tone={st.on ? 'ok' : 'danger'}>{st.text}</Pill>
        </button>
      </td>
    </tr>
  );
}

export function ExploreDialog({
  data,
  busy,
  onPatch,
  onClose,
}: {
  data: AdminExploreSpotsResponse;
  busy: Record<number, number>;
  onPatch: SpotPatch;
  onClose: () => void;
}) {
  return (
    <Dialog open onClose={onClose} title={`◇ ${GAME_TH.explorer_lens}`}>
      <div style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>
        จุดสำรวจกลางแจ้งใช้ตำแหน่ง ไม่ใช้ QR แต่ละจุดให้การ์ดนักสำรวจของพืชที่เลือก (ฤดูกาลปัจจุบัน) แก้พิกัดและรัศมีในตาราง
        &quot;พิกัดโรงเรือนและจุดสำรวจ&quot;
      </div>
      {data.spots.map((s) => (
        <SpotPanel key={s.id} spot={s} data={data} busy={!!busy[s.id]} onPatch={onPatch} />
      ))}
      {data.spots.length === 0 ? <EmptyState title="ยังไม่มีจุดสำรวจ" /> : null}
      <DialogActions>
        <Button variant="primary" onClick={onClose}>
          ปิดหน้าต่าง
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function SpotPanel({
  spot: s,
  data,
  busy,
  onPatch,
}: {
  spot: AdminExploreSpot;
  data: AdminExploreSpotsResponse;
  busy: boolean;
  onPatch: SpotPatch;
}) {
  const [plantId, setPlantId] = useState<number | null>(null);
  const picked = plantId == null ? null : data.plant_options.find((p) => p.id === plantId);
  const head = `st-spot-${s.id}`;
  const options = [...data.plant_options];
  if (!options.some((p) => p.id === s.plant.id))
    options.unshift({ ...s.plant, template_id: 0, card_no: 'ไม่มีการ์ด', spot_id: s.id });

  async function savePlant() {
    if (!picked) return;
    if (await onPatch(s.id, { plant_id: picked.id }, `${s.code} แสดง${picked.name_th} (การ์ด ${picked.card_no}) แล้ว`))
      setPlantId(null);
  }

  return (
    <section
      aria-labelledby={head}
      style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 12, borderTop: `1px solid ${C.line}` }}
      aria-busy={busy || undefined}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <h3 id={head} style={{ margin: 0, fontWeight: W.strong, fontSize: T.md, lineHeight: 1.6 }}>
          {s.code} {s.plant.name_th}
        </h3>
        <button
          type="button"
          role="switch"
          aria-checked={s.active}
          aria-label={`เปิดจุดสำรวจ ${s.code}`}
          disabled={busy}
          onClick={() =>
            void onPatch(s.id, { active: !s.active }, s.active ? `ปิด${spotLabel(s)}แล้ว` : `เปิด${spotLabel(s)}แล้ว`)
          }
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            border: 0,
            background: 'none',
            padding: 0,
            cursor: busy ? 'not-allowed' : 'pointer',
            fontWeight: W.strong,
            fontSize: T.xs,
            lineHeight: 1.6,
            color: s.active ? C.okFg : C.offFg,
          }}
        >
          <span style={{ display: 'inline-block', minWidth: 28, textAlign: 'right' }}>{s.active ? 'เปิด' : 'ปิด'}</span>
          <span aria-hidden style={{ ...switchTrack, background: s.active ? C.green : C.switchOff }}>
            <span style={switchKnob(s.active)} />
          </span>
        </button>
      </div>
      <div style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6, fontVariantNumeric: 'tabular-nums' }}>
        {s.card
          ? `การ์ด ${s.card.card_no} ${REVIEW_TH[s.card.review_status]}`
          : 'ไม่มีการ์ดนักสำรวจของพืชนี้ในฤดูกาลปัจจุบัน: ผู้เล่นไม่เห็นจุดนี้'}
        <br />
        {s.lat == null || s.lng == null
          ? 'ยังไม่มีพิกัด (ไม่แจ้งเตือนผู้เล่น ไม่ตรวจระยะ)'
          : `พิกัด ${s.lat}, ${s.lng}`} แจ้งเตือนในรัศมี {s.effective_radius_m} ม.
        {s.effective_radius_m > s.radius_m ? ` (ค่าตั้งขั้นต่ำ ${data.min_radius_m} ม.)` : ''}
        <br />
        อยู่ตอนนี้ {s.players_now} คน เล่นวันนี้ {s.plays_today} ครั้ง ผู้เล่น {s.players_today} คน
      </div>
      <Field label="พืชของจุดนี้">
        <Choice
          label="พืชของจุดนี้"
          value={String(plantId ?? s.plant.id)}
          disabled={busy}
          onChange={(x) => {
            const v = Number(x);
            setPlantId(v === s.plant.id ? null : v);
          }}
          options={options.map((p) => {
            const elsewhere = p.spot_id != null && p.spot_id !== s.id;
            const where = elsewhere ? data.spots.find((x) => x.id === p.spot_id)?.code : null;
            return {
              value: String(p.id),
              label: `${p.card_no} ${p.name_th}${elsewhere ? ` (อยู่ที่ ${where ?? 'จุดอื่น'})` : ''}`,
              disabled: elsewhere,
            };
          })}
        />
      </Field>
      {picked ? (
        <div
          role="group"
          aria-label={`ยืนยันเปลี่ยนพืช ${s.code}`}
          style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 12, borderTop: `1px solid ${C.line}` }}
        >
          <div style={{ fontSize: T.sm, color: C.label, lineHeight: 1.6 }}>
            เปลี่ยน {s.code} เป็น{picked.name_th}? ผู้เล่นที่มาจุดนี้จะได้การ์ด {picked.card_no} แทน การ์ดที่ผู้เล่นได้ไปแล้วยังอยู่
            ตรวจป้ายและพิกัดให้ตรงต้นจริงด้วย
          </div>
          <DialogActions>
            <Button onClick={() => setPlantId(null)}>ยกเลิก</Button>
            <Button variant="primary" busy={busy} onClick={() => void savePlant()}>
              ยืนยันเปลี่ยนพืช
            </Button>
          </DialogActions>
        </div>
      ) : null}
    </section>
  );
}

/** Load error of the spots, shown under the station table. */
export function SpotsError({
  error,
  onRetry,
  retrying = false,
}: {
  error: unknown;
  onRetry: () => void;
  retrying?: boolean;
}) {
  return (
    <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
      <ErrorLine error={`จุดสำรวจ: ${spotErrorText(error)}`} />
      <Button size="sm" busy={retrying} onClick={onRetry}>
        ลองใหม่
      </Button>
    </span>
  );
}
