// "พิกัดโรงเรือนและจุดสำรวจ": latitude/longitude of each greenhouse (map pins, nearest open station).
// Below them the outdoor explorer spots (◇): latitude/longitude and the alert radius (PATCH /admin/explore-spots/:id).
// A field is saved when it loses focus or on Enter; an invalid number stays in the field, marked, and is not sent.
import { useState, type CSSProperties } from 'react';
import type { AdminExploreSpot, AdminStationPatch, AdminStationRow } from '@bcq/shared';
import { C, W, isLens } from '../_shared/ui';
import { Card, EmptyState, LoadError, Pill, SkeletonRows, TableWrap, Th, inputStyle, tdStyle } from '../_shared/kit';
import { spotName, type SpotPatch } from './ExploreSpots';

type Axis = 'lat' | 'lng';
/** the radius range the server takes (explore_spots.radius_m) */
const RADIUS = { min: 5, max: 1000 };

/** a row of the table: a greenhouse (no radius) or an explorer spot */
interface Place {
  key: string;
  name: string;
  /** "สถานี 3" / "จุดสำรวจ E1" in messages */
  label: string;
  kind: 'สถานี' | 'จุดสำรวจ';
  lat: number | null;
  lng: number | null;
  radius: number | null;
  busy: boolean;
  save: (p: { lat?: number | null; lng?: number | null; radius_m?: number }, ok: string) => void;
}
const LIMIT: Record<Axis, number> = { lat: 90, lng: 180 };
const AXIS_TH: Record<Axis, string> = { lat: 'ละติจูด', lng: 'ลองจิจูด' };

const input: CSSProperties = {
  ...inputStyle,
  height: 36,
  padding: '0 8px',
  width: 120,
  fontVariantNumeric: 'tabular-nums',
};
const COLS = ['24.4%', '11.4%', '23.1%', '23.2%', '17.9%'];

/** 18.8872 → "18.88720" (5 decimals as the design, 6 when the value has them) */
export function fmtCoord(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '';
  return Number(n.toFixed(5)) === n ? n.toFixed(5) : n.toFixed(6);
}

/** parse a typed coordinate: '' → null, bad → undefined */
export function parseCoord(text: string, axis: Axis): number | null | undefined {
  const t = text.trim().replace(',', '.');
  if (t === '') return null;
  if (!/^-?\d{1,3}(\.\d+)?$/.test(t)) return undefined;
  const v = Number(t);
  if (!Number.isFinite(v) || Math.abs(v) > LIMIT[axis]) return undefined;
  return Math.round(v * 1e6) / 1e6;
}

/** parse a typed radius in metres: whole number in RADIUS, else undefined */
export function parseRadius(text: string): number | undefined {
  const t = text.trim();
  if (!/^\d{1,4}$/.test(t)) return undefined;
  const v = Number(t);
  return v >= RADIUS.min && v <= RADIUS.max ? v : undefined;
}

export function GeoSection({
  rows,
  busy,
  onPatch,
  spots = [],
  spotBusy = {},
  onPatchSpot,
  onInvalid,
  loading = false,
  error,
  onRetry,
}: {
  rows: AdminStationRow[];
  busy: Record<number, number>;
  onPatch: (id: number, p: AdminStationPatch, ok: string) => Promise<boolean>;
  spots?: AdminExploreSpot[];
  spotBusy?: Record<number, number>;
  onPatchSpot?: SpotPatch;
  onInvalid: (text: string) => void;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [bad, setBad] = useState<Record<string, boolean>>({});
  const places: Place[] = [
    ...rows
      .filter((r) => !isLens(r))
      .map((r): Place => ({
        key: `s${r.id}`,
        name: `${r.id} ${r.name.th ?? ''}`,
        label: `สถานี ${r.id}`,
        kind: 'สถานี',
        lat: r.lat,
        lng: r.lng,
        radius: null,
        busy: !!busy[r.id],
        save: (p, ok) => void onPatch(r.id, p, ok),
      })),
    ...spots.map((s): Place => ({
      key: `e${s.id}`,
      name: spotName(s),
      label: `จุดสำรวจ ${s.code}`,
      kind: 'จุดสำรวจ',
      lat: s.lat,
      lng: s.lng,
      radius: s.radius_m,
      busy: !!spotBusy[s.id],
      save: (p, ok) => void onPatchSpot?.(s.id, p, ok),
    })),
  ];
  const missing = places.filter((r) => r.lat == null || r.lng == null).length;

  const setDraft = (key: string, v: string | undefined) =>
    setDrafts((d) => {
      const n = { ...d };
      if (v === undefined) delete n[key];
      else n[key] = v;
      return n;
    });

  function commit(r: Place, axis: Axis | 'radius') {
    const key = `${r.key}:${axis}`;
    const text = drafts[key];
    if (text === undefined) return;
    if (axis === 'radius') {
      const v = parseRadius(text);
      if (v === undefined) {
        setBad((b) => ({ ...b, [key]: true }));
        onInvalid(`รัศมี${r.label} ไม่ถูกต้อง ใส่เป็นเมตร จำนวนเต็ม ${RADIUS.min}–${RADIUS.max}`);
        return;
      }
      setBad((b) => ({ ...b, [key]: false }));
      setDraft(key, undefined);
      if (v !== r.radius) r.save({ radius_m: v }, `บันทึกรัศมี${r.label}แล้ว`);
      return;
    }
    const v = parseCoord(text, axis);
    if (v === undefined) {
      setBad((b) => ({ ...b, [key]: true }));
      onInvalid(`${AXIS_TH[axis]}${r.label} ไม่ถูกต้อง ใส่เป็นองศาทศนิยม เช่น ${axis === 'lat' ? '18.88720' : '98.86105'}`);
      return;
    }
    setBad((b) => ({ ...b, [key]: false }));
    setDraft(key, undefined);
    if (v === r[axis]) return;
    r.save({ [axis]: v }, `บันทึก${AXIS_TH[axis]}${r.label}แล้ว`);
  }

  /** text box of one value (saved on blur / Enter, Esc puts the stored value back) */
  const box = (r: Place, axis: Axis | 'radius', shown: string, label: string, width?: number) => {
    const key = `${r.key}:${axis}`;
    const invalid = !!bad[key] && drafts[key] !== undefined;
    const st = width ? { ...input, width } : input;
    return (
      <input
        value={drafts[key] ?? shown}
        aria-label={label}
        aria-invalid={invalid || undefined}
        inputMode={axis === 'radius' ? 'numeric' : 'decimal'}
        disabled={r.busy && drafts[key] === undefined}
        placeholder="ยังไม่มี"
        onChange={(e) => setDraft(key, e.target.value)}
        onBlur={() => commit(r, axis)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit(r, axis);
          if (e.key === 'Escape') {
            setDraft(key, undefined);
            setBad((b) => ({ ...b, [key]: false }));
          }
        }}
        style={invalid ? { ...st, borderColor: C.danger } : st}
      />
    );
  };

  return (
    <Card
      title="พิกัดโรงเรือนและจุดสำรวจ"
      subtitle="ใช้วาดหมุดบนแผนที่ แนะนำสถานีที่ใกล้ที่สุด และแจ้งเตือนจุดสำรวจกลางแจ้ง (ไม่ใช้ยืนยันการเช็กอิน)"
      actions={
        loading || error ? null : (
          <Pill tone={missing ? 'danger' : 'warn'} style={{ fontVariantNumeric: 'tabular-nums' }}>
            {missing ? `ยังไม่มีพิกัด ${missing} จุด ใส่พิกัดจริงก่อนเปิด` : 'ค่าตัวอย่าง ใส่พิกัดจริงก่อนเปิด'}
          </Pill>
        )
      }
    >
      {error ? (
        <LoadError error={error} onRetry={onRetry} />
      ) : loading ? (
        <SkeletonRows rows={13} height={30} label="กำลังโหลดพิกัด" />
      ) : places.length === 0 ? (
        <EmptyState
          title="ยังไม่มีโรงเรือนหรือจุดสำรวจ"
          hint="พิกัดแก้ได้เมื่อมีสถานีในระบบ ลองโหลดหน้านี้ใหม่ หากยังว่างอยู่ให้แจ้งผู้ดูแลระบบ"
        />
      ) : (
        <TableWrap label="พิกัดโรงเรือนและจุดสำรวจ" minWidth={760} maxHeight="none">
          <colgroup>
            {COLS.map((w, i) => (
              <col key={i} style={{ width: w }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <Th>จุด</Th>
              <Th>ประเภท</Th>
              <Th>ละติจูด</Th>
              <Th>ลองจิจูด</Th>
              <Th>รัศมีแจ้งเตือน (ม.)</Th>
            </tr>
          </thead>
          <tbody>
            {places.map((r) => (
              <tr key={r.key}>
                <td style={{ ...tdStyle(), fontWeight: W.strong }}>{r.name}</td>
                <td style={tdStyle()}>{r.kind}</td>
                {(['lat', 'lng'] as const).map((axis) => (
                  <td key={axis} style={tdStyle()}>
                    {box(r, axis, fmtCoord(r[axis]), `${AXIS_TH[axis]} ${r.name}`)}
                  </td>
                ))}
                <td style={tdStyle()}>
                  {r.radius == null ? (
                    <input
                      value="—"
                      readOnly
                      aria-label={`รัศมี ${r.name} (สถานีใช้ QR ไม่ใช้รัศมี)`}
                      style={{ ...input, width: 70 }}
                    />
                  ) : (
                    box(r, 'radius', String(r.radius), `รัศมี ${r.name}`, 70)
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </Card>
  );
}
