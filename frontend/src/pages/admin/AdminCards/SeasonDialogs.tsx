// AdminCards dialogs: create a season (copies the plants and cards of a season), manage a season (names, dates,
// publish = draft → live (admin; every card approved; ends the live season after a confirm), end a live season),
// and change the plant of a station (draft seasons; "ต้องมีภาพครบชุด" needs the graphics team's pictures first).
import { useState, type CSSProperties, type ReactNode } from 'react';
import type { AdminSeason, AdminSeasonStation, MascotId } from '@bcq/shared';
import { MASCOT_IDS } from '@bcq/shared';
import { isApiError } from '@/api/client';
import { useAdminPlants, useCreatePlant, useCreateSeason, usePatchSeason, usePutSeasonStation } from '@/api/adminCards';
import { Dialog, DialogActions } from '../_shared/Dialog';
import { ErrorLine } from '../_shared/AdminShell';
import Choice from '../_shared/Choice';
import { C, T, thaiDate } from '../_shared/ui';
import { Button, Field, buttonStyle, inputStyle } from '../_shared/kit';
import { CHANGE_LABEL, MASCOT_TH, cardErrorText, gameName } from './cardUi';

const col: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 12 };
const note: CSSProperties = { margin: 0, fontSize: T.sm, color: C.muted, lineHeight: 1.6 };
const pair: CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 };

function ErrorSlot({ error }: { error: ReactNode }) {
  return (
    <div style={{ minHeight: 22 }}>
      <ErrorLine error={error} />
    </div>
  );
}

const BLOCKER_TH: Record<string, string> = {
  NOT_APPROVED: 'ยังมีการ์ดที่ไม่ได้อนุมัติ',
  STATION_WITHOUT_PLANT: 'ยังมีสถานีที่ไม่มีพืช/การ์ด',
  ENDED_IN_PAST: 'วันจบผ่านไปแล้ว',
};

export function CreateSeasonDialog({
  open,
  seasons,
  onClose,
  onCreated,
}: {
  open: boolean;
  seasons: AdminSeason[];
  onClose: () => void;
  onCreated: (s: AdminSeason) => void;
}) {
  const newest = seasons.at(-1);
  const [name, setName] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [from, setFrom] = useState<string>('newest');
  const [err, setErr] = useState('');
  const create = useCreateSeason();
  const defaultName = `ฤดูกาล ${seasons.length + 1}`;
  async function submit() {
    if (!start || !end) return setErr('ใส่วันเริ่มและวันจบ');
    if (end < start) return setErr('วันจบต้องไม่ก่อนวันเริ่ม');
    setErr('');
    try {
      const s = await create.mutateAsync({
        name_th: name.trim() || defaultName,
        start_date: start,
        end_date: end,
        copy_from: from === 'newest' ? undefined : from === 'none' ? null : Number(from),
      });
      setName('');
      setStart('');
      setEnd('');
      onCreated(s);
    } catch {
      /* shown below */
    }
  }
  return (
    <Dialog open={open} onClose={onClose} title="สร้างฤดูกาล">
      <div style={col}>
        <Field label="ชื่อฤดูกาล (ไทย)">
          <input value={name} placeholder={defaultName} onChange={(e) => setName(e.target.value)} style={inputStyle} />
        </Field>
        <div style={pair}>
          <Field label="วันเริ่ม">
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} style={inputStyle} />
          </Field>
          <Field label="วันจบ">
            <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} style={inputStyle} />
          </Field>
        </div>
        <Field label="เริ่มจากพืชและการ์ดของ">
          <Choice
            label="เริ่มจากพืชและการ์ดของ"
            value={from}
            onChange={setFrom}
            options={[
              ...(newest ? [{ value: 'newest', label: `${newest.name_th} (ล่าสุด)` }] : []),
              ...seasons.filter((s) => s.id !== newest?.id).map((s) => ({ value: String(s.id), label: s.name_th })),
              { value: 'none', label: 'ว่างเปล่า (เลือกพืชเองทุกสถานี)' },
            ]}
          />
        </Field>
        <p style={note}>คัดลอกพืชประจำสถานีและเนื้อหาการ์ดทั้งหมด (ข้อความ ภาพ คำถาม) การอนุมัติต้องทำใหม่ทุกใบ</p>
        <ErrorSlot error={err || (create.error ? cardErrorText(create.error) : '')} />
        <DialogActions>
          <Button onClick={onClose}>ยกเลิก</Button>
          <Button variant="primary" busy={create.isPending} onClick={() => void submit()}>
            สร้างฉบับร่าง
          </Button>
        </DialogActions>
      </div>
    </Dialog>
  );
}

export function ManageSeasonDialog({
  season: s,
  seasons,
  isAdmin,
  onClose,
  onDone,
}: {
  season: AdminSeason;
  seasons: AdminSeason[];
  isAdmin: boolean;
  onClose: () => void;
  onDone: (t: string) => void;
}) {
  const [name, setName] = useState(s.name_th);
  const [nameEn, setNameEn] = useState(s.name_en ?? '');
  const [nameZh, setNameZh] = useState(s.name_zh ?? '');
  const [start, setStart] = useState(s.start_date);
  const [end, setEnd] = useState(s.end_date);
  const [confirm, setConfirm] = useState<'publish' | 'end' | null>(null);
  const patch = usePatchSeason();
  const live = seasons.find((x) => x.status === 'live' && x.id !== s.id);
  const ended = s.status === 'ended';
  const patchError = patch.error ? cardErrorText(patch.error) : '';

  async function save() {
    await patch.mutateAsync({
      id: s.id,
      patch: {
        name_th: name.trim() || s.name_th,
        name_en: nameEn.trim() || null,
        name_zh: nameZh.trim() || null,
        ...(s.status === 'draft' ? { start_date: start } : {}),
        end_date: end,
      },
    });
    onDone('บันทึกฤดูกาลแล้ว');
  }
  async function publish() {
    await patch.mutateAsync({ id: s.id, patch: { status: 'live', end_live: !!live } });
    onDone(`เผยแพร่${s.name_th}แล้ว`);
  }
  async function end_() {
    await patch.mutateAsync({ id: s.id, patch: { status: 'ended' } });
    onDone(`ปิด${s.name_th}แล้ว`);
  }
  const run = (f: () => Promise<void>) => () => void f().catch(() => undefined);

  return (
    <>
      <Dialog open onClose={onClose} title={`จัดการ${s.name_th}`}>
        <div style={col}>
          <Field label="ชื่อ (ไทย)">
            <input value={name} disabled={ended} onChange={(e) => setName(e.target.value)} style={inputStyle} />
          </Field>
          <div style={pair}>
            <Field label="ชื่อ (English)">
              <input value={nameEn} disabled={ended} onChange={(e) => setNameEn(e.target.value)} style={inputStyle} />
            </Field>
            <Field label="ชื่อ (中文)">
              <input
                value={nameZh}
                lang="zh-Hans"
                disabled={ended}
                onChange={(e) => setNameZh(e.target.value)}
                style={inputStyle}
              />
            </Field>
            <Field label="วันเริ่ม">
              <input
                type="date"
                value={start}
                disabled={s.status !== 'draft'}
                onChange={(e) => setStart(e.target.value)}
                style={inputStyle}
              />
            </Field>
            <Field label="วันจบ">
              <input
                type="date"
                value={end}
                disabled={ended}
                onChange={(e) => setEnd(e.target.value)}
                style={inputStyle}
              />
            </Field>
          </div>
          {s.status === 'draft' ? (
            <p style={note}>
              {s.blockers.length
                ? `ยังเผยแพร่ไม่ได้: ${s.blockers.map((b) => BLOCKER_TH[b] ?? b).join(', ')}`
                : 'การ์ดอนุมัติครบแล้ว พร้อมเผยแพร่'}{' '}
              เผยแพร่แล้วฤดูกาลเริ่มทันที (ถ้าวันเริ่มยังไม่ถึง) และเปลี่ยนพืช/เลขการ์ดไม่ได้อีก
            </p>
          ) : s.status === 'live' ? (
            <p style={note}>เผยแพร่อยู่ ปิดฤดูกาลแล้วการ์ดของฤดูกาลนี้แก้ไขไม่ได้อีก</p>
          ) : (
            <p style={note}>จบเมื่อ {thaiDate(s.end_date)} อ่านอย่างเดียว</p>
          )}
          <ErrorSlot error={confirm ? '' : patchError} />
          <DialogActions>
            {isAdmin && s.status === 'draft' ? (
              <Button
                disabled={!!s.blockers.length || patch.isPending}
                onClick={() => setConfirm('publish')}
                style={{ borderColor: C.green, color: C.green }}
              >
                เผยแพร่ฤดูกาล
              </Button>
            ) : null}
            {isAdmin && s.status === 'live' ? (
              <Button
                disabled={patch.isPending}
                onClick={() => setConfirm('end')}
                style={{ borderColor: C.danger, color: C.danger }}
              >
                ปิดฤดูกาล
              </Button>
            ) : null}
            <Button onClick={onClose}>ปิด</Button>
            {!ended ? (
              <Button variant="primary" busy={patch.isPending} onClick={run(save)}>
                บันทึก
              </Button>
            ) : null}
          </DialogActions>
          {!isAdmin && s.status !== 'ended' ? <p style={note}>เผยแพร่/ปิดฤดูกาลได้เฉพาะผู้ดูแลระบบ</p> : null}
        </div>
      </Dialog>
      <Dialog open={confirm !== null} onClose={() => setConfirm(null)} title="ยืนยัน" labelledBy="season-confirm-title">
        <div role="alert" style={{ fontSize: T.md, lineHeight: 1.6, color: C.label }}>
          {confirm === 'publish'
            ? live
              ? `${live.name_th} ที่เผยแพร่อยู่จะจบทันที แล้ว${s.name_th}เริ่มใช้แทน ยืนยัน?`
              : `เผยแพร่${s.name_th} รอบที่เริ่มหลังจากนี้จะได้การ์ดชุดนี้ ยืนยัน?`
            : `ปิด${s.name_th}ตอนนี้? ผู้เล่นใหม่จะไม่ได้การ์ดชุดนี้อีก`}
        </div>
        <ErrorSlot error={confirm ? patchError : ''} />
        <DialogActions>
          <Button onClick={() => setConfirm(null)}>ยกเลิก</Button>
          <Button variant="danger" busy={patch.isPending} onClick={run(confirm === 'publish' ? publish : end_)}>
            {confirm === 'publish' ? 'ยืนยันเผยแพร่' : 'ยืนยันปิดฤดูกาล'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export function PlantDialog({
  season,
  row,
  onClose,
  onDone,
}: {
  season: AdminSeason;
  row: AdminSeasonStation;
  onClose: () => void;
  onDone: (t: string) => void;
}) {
  const plants = useAdminPlants();
  const put = usePutSeasonStation();
  const create = useCreatePlant();
  const [plantId, setPlantId] = useState<string>(row.plant ? String(row.plant.id) : '');
  const [mascot, setMascot] = useState<MascotId>(row.host_mascot ?? 'pruk');
  const [artReady, setArtReady] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSci, setNewSci] = useState('');
  const [err, setErr] = useState('');
  const [group] = CHANGE_LABEL[row.plant_change];
  const changing = plantId !== '' && Number(plantId) !== row.plant?.id;
  const replacing = changing || adding;

  async function save() {
    setErr('');
    let id = plantId ? Number(plantId) : null;
    try {
      if (adding) {
        if (!newName.trim() || !newSci.trim()) return setErr('ใส่ชื่อไทยและชื่อวิทยาศาสตร์ของพืชใหม่');
        id = (
          await create.mutateAsync({
            name_th: newName.trim(),
            scientific: newSci.trim(),
            default_role: row.station_id === 6 ? 'heritage' : 'hero',
          })
        ).id;
      }
      if (id == null) return setErr('เลือกพืช');
      if (row.plant_change === 'needs_art' && id !== row.plant?.id && !artReady)
        return setErr('ติ๊กยืนยันว่าทีมกราฟิกเตรียมภาพของเกมครบแล้ว');
      await put.mutateAsync({
        seasonId: season.id,
        stationId: row.station_id,
        body: {
          ...(id !== row.plant?.id ? { plant_id: id, art_ready: artReady || undefined } : {}),
          host_mascot: mascot,
        },
      });
      onDone(`บันทึกสถานี ${row.station_id} แล้ว`);
    } catch (e) {
      if (isApiError(e)) setErr(cardErrorText(e));
    }
  }

  return (
    <Dialog open onClose={onClose} title={`พืชของสถานี ${row.station_id} ${season.name_th}`}>
      <div style={col}>
        <p style={note}>
          เกม {gameName(row.game)} กลุ่ม &quot;{group}&quot;
          {row.plant_change === 'needs_art' ? ' เปลี่ยนได้เมื่อทีมกราฟิกทำภาพเฉพาะของเกมให้พืชใหม่ครบแล้ว' : ''}
          {row.plant_change === 'fixed' ? ' เกมสร้างจากพืชชนิดนี้ เปลี่ยนพืชไม่ได้' : ''}
        </p>
        {!adding ? (
          <Field label="พืช">
            <Choice
              label="พืช"
              value={plantId}
              disabled={row.plant_change === 'fixed'}
              onChange={setPlantId}
              options={[
                { value: '', label: 'เลือกพืช' },
                ...(plants.data ?? []).map((p) => ({
                  value: String(p.id),
                  label: `${p.id}. ${p.name_th} (${p.scientific})`,
                })),
              ]}
            />
          </Field>
        ) : (
          <div style={pair}>
            <Field label="ชื่อไทยของพืชใหม่">
              <input value={newName} onChange={(e) => setNewName(e.target.value)} style={inputStyle} />
            </Field>
            <Field label="ชื่อวิทยาศาสตร์">
              <input
                value={newSci}
                onChange={(e) => setNewSci(e.target.value)}
                style={{ ...inputStyle, fontStyle: 'italic' }}
              />
            </Field>
          </div>
        )}
        {row.plant_change !== 'fixed' ? (
          <button
            type="button"
            onClick={() => setAdding((x) => !x)}
            style={{ ...buttonStyle('ghost', 'sm'), alignSelf: 'flex-start', padding: 0, textDecoration: 'underline' }}
          >
            {adding ? 'เลือกจากรายชื่อพืช' : '+ เพิ่มพืชที่ยังไม่มีในรายชื่อ'}
          </button>
        ) : null}
        {row.plant_change === 'needs_art' ? (
          <label
            aria-hidden={!replacing || undefined}
            style={{
              display: 'flex',
              gap: 8,
              alignItems: 'center',
              fontSize: T.sm,
              lineHeight: 1.6,
              visibility: replacing ? 'visible' : 'hidden',
            }}
          >
            <input
              type="checkbox"
              checked={artReady}
              disabled={!replacing}
              onChange={(e) => setArtReady(e.target.checked)}
              style={{ width: 20, height: 20, accentColor: C.green }}
            />
            ทีมกราฟิกเตรียมภาพเฉพาะของเกมสำหรับพืชใหม่ครบแล้ว
          </label>
        ) : null}
        <Field label="มาสคอตประจำสถานี">
          <Choice<MascotId>
            label="มาสคอตประจำสถานี"
            value={mascot}
            onChange={setMascot}
            options={MASCOT_IDS.map((m) => ({ value: m, label: MASCOT_TH[m] }))}
          />
        </Field>
        {row.plant_change !== 'fixed' ? (
          <p aria-hidden={!replacing || undefined} style={{ ...note, visibility: replacing ? 'visible' : 'hidden' }}>
            การ์ดเดิมของสถานีนี้จะถูกแทนด้วยการ์ดของพืชใหม่ (เนื้อหาเริ่มว่าง ต้องกรอกและอนุมัติใหม่)
          </p>
        ) : null}
        <ErrorSlot error={err} />
        <DialogActions>
          <Button onClick={onClose}>ยกเลิก</Button>
          <Button variant="primary" busy={put.isPending || create.isPending} onClick={() => void save()}>
            บันทึก
          </Button>
        </DialogActions>
      </div>
    </Dialog>
  );
}
