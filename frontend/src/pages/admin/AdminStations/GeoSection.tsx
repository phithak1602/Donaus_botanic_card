import { useRef, useState, type CSSProperties } from 'react';
import { C, NUM, T } from '../_shared/ui';
import {
  Button,
  EmptyState,
  LoadError,
  Panel,
  Pill,
  SkeletonRows,
  TableWrap,
  Th,
  cellKey,
  inputStyle,
  tdStyle,
} from '../_shared/kit';
import { missingFirst, placeState, tidyText } from './places';
import type { Place, PlaceDraft, PlaceDrafts, PlacePatch } from './places';

export interface GeoSectionProps {
  places: Place[];
  drafts: PlaceDrafts;
  onDrafts: (change: (drafts: PlaceDrafts) => PlaceDrafts) => void;
  onSave: (place: Place, patch: PlacePatch) => Promise<string | null>;
  notify: (kind: 'ok' | 'err', text: string) => void;
  loading: boolean;
  error: unknown;
  retrying: boolean;
  onRetry: () => void;
}

const COLS = ['24%', '12%', '33%', '14%', '17%'];

export default function GeoSection({
  places,
  drafts,
  onDrafts,
  onSave,
  notify,
  loading,
  error,
  retrying,
  onRetry,
}: GeoSectionProps) {
  const [saving, setSaving] = useState(false);
  const [order, setOrder] = useState<string[] | null>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  if (!loading && places.length && !order) setOrder(missingFirst(places));
  const rows = [...places]
    .sort((a, b) => (order?.indexOf(a.key) ?? 0) - (order?.indexOf(b.key) ?? 0))
    .map((place) => ({ place, state: placeState(place, drafts[place.key]) }));
  const changed = rows.some((r) => r.state.patch || r.state.badPoint || r.state.badRadius);

  const edit = (key: string, part: PlaceDraft) => onDrafts((d) => ({ ...d, [key]: { ...d[key], ...part } }));

  async function save() {
    const bad = rows.filter((r) => r.state.badPoint || r.state.badRadius);
    if (bad.length) {
      notify('err', `ยังบันทึกไม่ได้ แก้ช่องที่มีกรอบแดงก่อน: ${bad.map((r) => r.place.name).join(', ')}`);
      body.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    setSaving(true);
    const failed: string[] = [];
    let saved = 0;
    for (const { place, state } of rows) {
      if (!state.patch) continue;
      const problem = await onSave(place, state.patch);
      if (problem) {
        failed.push(`${place.name}: ${problem}`);
        continue;
      }
      saved += 1;
      onDrafts((d) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== place.key)));
    }
    setSaving(false);
    if (failed.length) notify('err', `บันทึกไม่สำเร็จ ${failed.length} จุด กดบันทึกอีกครั้ง ${failed.join(', ')}`);
    else notify('ok', `บันทึกพิกัดแล้ว ${saved} จุด`);
  }

  const box = (bad: boolean, size: CSSProperties): CSSProperties => ({
    ...inputStyle,
    ...NUM,
    ...size,
    ...(bad ? { borderColor: C.danger } : null),
  });

  return (
    <Panel
      attached
      label="พิกัด"
      note="คลิกขวาที่จุดใน Google Maps แล้วกดตัวเลขบรรทัดแรกเพื่อคัดลอก นำมาวางในช่องพิกัดได้ทั้งบรรทัด"
      actions={
        <Button variant="primary" busy={saving} disabled={!changed} onClick={() => void save()}>
          บันทึกพิกัด
        </Button>
      }
    >
      {error ? (
        <LoadError error={error} onRetry={onRetry} retrying={retrying} />
      ) : loading ? (
        <SkeletonRows rows={13} height={44} label="กำลังโหลดพิกัด" />
      ) : rows.length === 0 ? (
        <EmptyState title="ยังไม่มีสถานีหรือจุดสำรวจ" hint="ลองโหลดหน้านี้ใหม่ หากยังว่างอยู่ให้แจ้งผู้ดูแลระบบ" />
      ) : (
        <TableWrap label="พิกัดสถานีและจุดสำรวจ" minWidth={860} maxHeight="none">
          <colgroup>
            {COLS.map((w, i) => (
              <col key={i} style={{ width: w }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <Th>จุด</Th>
              <Th>ประเภท</Th>
              <Th>พิกัด</Th>
              <Th>รัศมีเตือน (เมตร)</Th>
              <Th align="right">สถานะ</Th>
            </tr>
          </thead>
          <tbody ref={body}>
            {rows.map(({ place, state }) => {
              const helpId = `geo-help-${place.key}`;
              return (
                <tr key={place.key}>
                  <td style={cellKey()}>{place.name}</td>
                  <td style={tdStyle()}>{place.kind === 'spot' ? 'จุดสำรวจ' : 'สถานี'}</td>
                  <td style={tdStyle()}>
                    <input
                      aria-label={`พิกัด ${place.name}`}
                      aria-invalid={state.badPoint || undefined}
                      aria-describedby={state.badPoint ? helpId : undefined}
                      placeholder="วางพิกัดจาก Google Maps"
                      value={state.text}
                      disabled={saving}
                      onChange={(e) => edit(place.key, { text: e.target.value })}
                      onBlur={() => {
                        if (drafts[place.key]?.text !== undefined) edit(place.key, { text: tidyText(state.text) });
                      }}
                      style={box(state.badPoint, { minWidth: 230, maxWidth: 320 })}
                    />
                  </td>
                  <td style={tdStyle()}>
                    {place.radius == null ? (
                      <span style={{ color: C.muted }}>ไม่ใช้</span>
                    ) : (
                      <input
                        aria-label={`รัศมีเตือน ${place.name}`}
                        aria-invalid={state.badRadius || undefined}
                        aria-describedby={state.badRadius ? helpId : undefined}
                        inputMode="numeric"
                        value={state.radiusText}
                        disabled={saving}
                        onChange={(e) => edit(place.key, { radius: e.target.value })}
                        style={box(state.badRadius, { width: 90 })}
                      />
                    )}
                  </td>
                  <td style={{ ...tdStyle('right'), paddingTop: 4, paddingBottom: 4 }}>
                    <Pill tone={state.status.tone}>{state.status.label}</Pill>
                    {state.status.help ? (
                      <div id={helpId} style={{ fontSize: T.sm, lineHeight: '20px', color: C.offFg }}>
                        {state.status.help}
                      </div>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      )}
    </Panel>
  );
}
