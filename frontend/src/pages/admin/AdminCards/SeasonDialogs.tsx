import { useState, type CSSProperties, type ReactNode } from 'react';
import type { AdminSeason, AdminSeasonStation, MascotId, SeasonMissingCard, SeasonNotReady } from '@bcq/shared';
import { MASCOT_IDS, zonedDate } from '@bcq/shared';
import { isApiError } from '@/api/client';
import {
  useAdminPlants,
  useCardTemplates,
  useCreatePlant,
  useCreateSeason,
  usePatchSeason,
  usePutSeasonStation,
} from '@/api/adminCards';
import { ErrorLine } from '../_shared/AdminShell';
import Choice from '../_shared/Choice';
import { C, T, thaiDate } from '../_shared/ui';
import {
  Button,
  CheckBox,
  ConfirmDialog,
  Dialog,
  DialogActions,
  EmptyState,
  Field,
  LoadError,
  SkeletonRows,
  inputStyle,
} from '../_shared/kit';
import DayField from '../_shared/DayField';
import MissingList from './MissingList';
import { MASCOT_TH, cardErrorText, gameLabel } from './cardUi';

const col: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 14 };
const para: CSSProperties = { margin: 0 };
const pair: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))',
  gap: 12,
};

function ErrorSlot({ error }: { error: ReactNode }) {
  return (
    <div style={{ minHeight: 26 }}>
      <ErrorLine error={error} />
    </div>
  );
}

const datesError = (start: string, end: string) => {
  if (!start || !end) return 'เลือกวันเริ่มและวันจบ';
  return end < start ? 'วันจบต้องไม่ก่อนวันเริ่ม' : '';
};

export interface CreateSeasonDialogProps {
  seasons: readonly AdminSeason[];
  onClose: () => void;
  onCreated: (season: AdminSeason) => void;
}

export function CreateSeasonDialog({ seasons, onClose, onCreated }: CreateSeasonDialogProps) {
  const [name, setName] = useState(`ฤดูกาล ${seasons.length + 1}`);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [from, setFrom] = useState(seasons.length ? String(seasons[0].id) : 'none');
  const [tried, setTried] = useState(false);
  const create = useCreateSeason();
  const nameError = tried && !name.trim() ? 'ใส่ชื่อฤดูกาล' : '';
  const dayError = tried ? datesError(start, end) : '';

  async function submit() {
    setTried(true);
    if (!name.trim() || datesError(start, end)) return;
    try {
      const season = await create.mutateAsync({
        name_th: name.trim(),
        start_date: start,
        end_date: end,
        copy_from: from === 'none' ? null : Number(from),
      });
      onCreated(season);
    } catch {
      return;
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      busy={create.isPending}
      title="สร้างฤดูกาล"
      sub={
        seasons.some((s) => s.status !== 'draft')
          ? 'ผู้เล่นยังไม่เห็นจนกว่าจะเผยแพร่'
          : 'ยังไม่เคยเผยแพร่ฤดูกาลใด ผู้เล่นจะได้การ์ดของฉบับร่างล่าสุดที่เริ่มแล้ว'
      }
    >
      <div style={col}>
        <Field label="ชื่อฤดูกาล" reserveError error={nameError}>
          <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} style={inputStyle} />
        </Field>
        <div>
          <div style={pair}>
            <DayField label="วันเริ่ม" value={start} onChange={setStart} />
            <DayField label="วันจบ" value={end} min={start} onChange={setEnd} />
          </div>
          <ErrorSlot error={dayError} />
        </div>
        <Field label="เริ่มจากการ์ดของ">
          <Choice
            label="เริ่มจากการ์ดของ"
            value={from}
            onChange={setFrom}
            options={[
              ...seasons.map((s) => ({ value: String(s.id), label: s.name_th })),
              { value: 'none', label: 'เริ่มว่าง เลือกพืชเองทุกสถานี' },
            ]}
          />
        </Field>
        <p style={{ ...para, fontSize: T.sm, color: C.muted }}>
          คัดลอกพืชของแต่ละสถานี ข้อความ ภาพ และคำถามมาทั้งหมด แก้ในฤดูกาลใหม่ไม่กระทบฤดูกาลเดิม
        </p>
        <ErrorSlot error={create.error ? cardErrorText(create.error) : ''} />
      </div>
      <DialogActions>
        <Button disabled={create.isPending} onClick={onClose}>
          ยกเลิก
        </Button>
        <Button variant="primary" busy={create.isPending} onClick={() => void submit()}>
          สร้างฤดูกาล
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export interface SeasonDialogProps {
  season: AdminSeason;
  onClose: () => void;
  onDone: (text: string) => void;
}

export function EditSeasonDialog({ season, onClose, onDone }: SeasonDialogProps) {
  const [name, setName] = useState(season.name_th);
  const [nameEn, setNameEn] = useState(season.name_en ?? '');
  const [nameZh, setNameZh] = useState(season.name_zh ?? '');
  const [start, setStart] = useState(season.start_date);
  const [end, setEnd] = useState(season.end_date);
  const patch = usePatchSeason();
  const draft = season.status === 'draft';
  const dayError = datesError(start, end);

  async function save() {
    if (!name.trim() || dayError) return;
    try {
      await patch.mutateAsync({
        id: season.id,
        patch: {
          name_th: name.trim(),
          name_en: nameEn.trim() || null,
          name_zh: nameZh.trim() || null,
          ...(draft ? { start_date: start } : {}),
          end_date: end,
        },
      });
      onDone('บันทึกฤดูกาลแล้ว');
    } catch {
      return;
    }
  }

  return (
    <Dialog open onClose={onClose} busy={patch.isPending} title={`แก้${season.name_th}`}>
      <div style={col}>
        <Field label="ชื่อไทย" reserveError error={name.trim() ? '' : 'ใส่ชื่อฤดูกาล'}>
          <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} style={inputStyle} />
        </Field>
        <div style={pair}>
          <Field label="ชื่อ English">
            <input value={nameEn} maxLength={80} onChange={(e) => setNameEn(e.target.value)} style={inputStyle} />
          </Field>
          <Field label="ชื่อ 中文">
            <input
              value={nameZh}
              lang="zh-Hans"
              maxLength={80}
              onChange={(e) => setNameZh(e.target.value)}
              style={inputStyle}
            />
          </Field>
        </div>
        <div>
          <div style={pair}>
            <DayField label="วันเริ่ม" value={start} disabled={!draft} onChange={setStart} />
            <DayField label="วันจบ" value={end} min={start} onChange={setEnd} />
          </div>
          <ErrorSlot error={dayError || (patch.error ? cardErrorText(patch.error) : '')} />
        </div>
      </div>
      <DialogActions>
        <Button disabled={patch.isPending} onClick={onClose}>
          ยกเลิก
        </Button>
        <Button
          variant="primary"
          busy={patch.isPending}
          disabled={!name.trim() || Boolean(dayError)}
          onClick={() => void save()}
        >
          บันทึกฤดูกาล
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export interface PublishDialogProps extends SeasonDialogProps {
  live: AdminSeason | undefined;
  onPick: (card: SeasonMissingCard) => void;
}

function notReady(error: unknown): SeasonNotReady | null {
  if (!isApiError(error) || error.code !== 'SEASON_NOT_READY') return null;
  const details = error.details as Partial<SeasonNotReady> | undefined;
  return { blockers: details?.blockers ?? [], stations: details?.stations ?? [], cards: details?.cards ?? [] };
}

export function PublishDialog({ season, live, onClose, onDone, onPick }: PublishDialogProps) {
  const patch = usePatchSeason();
  const refused = notReady(patch.error);

  if (refused)
    return (
      <Dialog open onClose={onClose} title={`ยังเผยแพร่${season.name_th} ไม่ได้`} sub="เติมข้อมูลเหล่านี้ให้ครบก่อน">
        {refused.blockers.includes('ENDED_IN_PAST') ? (
          <p style={para}>วันจบของฤดูกาลผ่านไปแล้ว แก้วันจบก่อนแล้วเผยแพร่อีกครั้ง</p>
        ) : null}
        <MissingList stations={refused.stations} cards={refused.cards} onPick={onPick} />
        <DialogActions>
          <Button onClick={onClose}>กลับไปแก้</Button>
        </DialogActions>
      </Dialog>
    );

  return (
    <ConfirmDialog
      open
      title={`เผยแพร่${season.name_th}`}
      body={
        <div style={col}>
          <p style={para}>
            ผู้เล่นที่เริ่มเล่นหลังจากนี้จะได้การ์ดชุดนี้ {season.cards.total} ใบ คนที่กำลังเล่นอยู่จะเล่นต่อด้วยการ์ดชุดเดิมจนจบรอบ
          </p>
          {live ? <p style={para}>{live.name_th} จะจบทันที การ์ดที่ผู้เล่นสะสมไว้ยังเปิดดูได้ และอันดับเริ่มนับใหม่</p> : null}
          {season.start_date > zonedDate(new Date()) ? (
            <p style={para}>ฤดูกาลเริ่มวันนี้เลย ไม่รอถึง {thaiDate(season.start_date)}</p>
          ) : null}
          <p style={para}>หลังเผยแพร่จะเปลี่ยนพืชและเลขการ์ดไม่ได้ แต่ยังแก้ข้อความและภาพได้</p>
        </div>
      }
      confirmLabel="เผยแพร่ฤดูกาล"
      busy={patch.isPending}
      error={<ErrorSlot error={patch.error ? cardErrorText(patch.error) : ''} />}
      onClose={onClose}
      onConfirm={() =>
        patch.mutate(
          { id: season.id, patch: { status: 'live', end_live: Boolean(live) } },
          { onSuccess: () => onDone(`เผยแพร่${season.name_th} แล้ว`) },
        )
      }
    />
  );
}

export function EndSeasonDialog({ season, onClose, onDone }: SeasonDialogProps) {
  const patch = usePatchSeason();
  return (
    <ConfirmDialog
      open
      danger
      title={`ปิด${season.name_th}`}
      body={
        <div style={col}>
          <p style={para}>ผู้เล่นใหม่จะเริ่มเล่นไม่ได้จนกว่าจะเผยแพร่ฤดูกาลอื่น คนที่กำลังเล่นอยู่เล่นต่อจนจบรอบได้</p>
          <p style={para}>การ์ดทั้ง {season.cards.total} ใบของฤดูกาลนี้จะแก้ไม่ได้อีก และเปิดฤดูกาลนี้ซ้ำไม่ได้</p>
        </div>
      }
      confirmLabel="ปิดฤดูกาล"
      busy={patch.isPending}
      error={<ErrorSlot error={patch.error ? cardErrorText(patch.error) : ''} />}
      onClose={onClose}
      onConfirm={() =>
        patch.mutate(
          { id: season.id, patch: { status: 'ended' } },
          { onSuccess: () => onDone(`ปิด${season.name_th} แล้ว`) },
        )
      }
    />
  );
}

export interface MissingDialogProps {
  season: AdminSeason;
  onClose: () => void;
  onPick: (card: SeasonMissingCard) => void;
}

export function MissingDialog({ season, onClose, onPick }: MissingDialogProps) {
  const cards = useCardTemplates({ season: season.id });
  const rows = (cards.data ?? []).filter((card) => card.missing.length > 0);
  const empty = !rows.length && !season.stations.without_card.length;
  return (
    <Dialog open onClose={onClose} title="ข้อมูลที่ยังขาด" sub="กดชื่อการ์ดเพื่อไปแก้" width={560}>
      {cards.isError ? (
        <LoadError error={cards.error} onRetry={() => void cards.refetch()} retrying={cards.isFetching} />
      ) : cards.isPending ? (
        <SkeletonRows rows={8} height={56} label="กำลังโหลดข้อมูลที่ยังขาด" />
      ) : empty ? (
        <EmptyState title="ข้อมูลครบทุกใบแล้ว" />
      ) : (
        <MissingList stations={season.stations.without_card} cards={rows} onPick={onPick} />
      )}
    </Dialog>
  );
}

export interface PlantDialogProps {
  season: AdminSeason;
  row: AdminSeasonStation;
  onClose: () => void;
  onDone: (text: string) => void;
}

export function PlantDialog({ season, row, onClose, onDone }: PlantDialogProps) {
  const plants = useAdminPlants();
  const put = usePutSeasonStation();
  const create = useCreatePlant();
  const [plantId, setPlantId] = useState(row.plant ? String(row.plant.id) : '');
  const [mascot, setMascot] = useState<MascotId>(row.host_mascot ?? 'pruk');
  const [artReady, setArtReady] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSci, setNewSci] = useState('');
  const [err, setErr] = useState('');
  const busy = put.isPending || create.isPending;
  const needsArt = row.plant_change === 'needs_art' && row.plant !== null;
  const replacing = adding || (plantId !== '' && Number(plantId) !== row.plant?.id);

  async function save() {
    if (adding && (!newName.trim() || !newSci.trim())) return setErr('ใส่ชื่อไทยและชื่อวิทยาศาสตร์ของพืชใหม่');
    if (!adding && !plantId) return setErr('เลือกพืช');
    if (needsArt && replacing && !artReady) return setErr('ยืนยันก่อนว่าภาพของเกมพร้อมแล้ว');
    setErr('');
    try {
      const id = adding
        ? (
            await create.mutateAsync({
              name_th: newName.trim(),
              scientific: newSci.trim(),
              default_role: row.station_id === 6 ? 'heritage' : 'hero',
            })
          ).id
        : Number(plantId);
      if (adding) {
        setPlantId(String(id));
        setAdding(false);
      }
      await put.mutateAsync({
        seasonId: season.id,
        stationId: row.station_id,
        body: {
          ...(id !== row.plant?.id ? { plant_id: id, art_ready: artReady || undefined } : {}),
          host_mascot: mascot,
        },
      });
      onDone(`บันทึกพืชของสถานี ${row.station_id} แล้ว`);
    } catch (e) {
      setErr(cardErrorText(e));
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      busy={busy}
      title={`พืชของสถานี ${row.station_id}`}
      sub={`${season.name_th} ${gameLabel(row.game)}`}
    >
      {plants.isError && !plants.data ? (
        <LoadError error={plants.error} onRetry={() => void plants.refetch()} retrying={plants.isFetching} />
      ) : plants.isPending ? (
        <SkeletonRows rows={4} height={44} label="กำลังโหลดรายชื่อพืช" />
      ) : (
        <div style={col}>
          {adding ? (
            <div style={pair}>
              <Field label="ชื่อไทยของพืชใหม่">
                <input value={newName} onChange={(e) => setNewName(e.target.value)} style={inputStyle} />
              </Field>
              <Field label="ชื่อวิทยาศาสตร์">
                <input value={newSci} onChange={(e) => setNewSci(e.target.value)} style={inputStyle} />
              </Field>
            </div>
          ) : (
            <Field label="พืช">
              <Choice
                label="พืช"
                value={plantId}
                onChange={setPlantId}
                options={[
                  { value: '', label: 'เลือกพืช' },
                  ...plants.data.map((p) => ({ value: String(p.id), label: `${p.name_th} ${p.scientific}` })),
                ]}
              />
            </Field>
          )}
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => setAdding((on) => !on)}
            style={{ alignSelf: 'flex-start', marginLeft: -16 }}
          >
            {adding ? 'เลือกจากรายชื่อ' : 'เพิ่มพืชที่ยังไม่มีในรายชื่อ'}
          </Button>
          <Field label="มาสคอตประจำสถานี">
            <Choice<MascotId>
              label="มาสคอตประจำสถานี"
              value={mascot}
              onChange={setMascot}
              options={MASCOT_IDS.map((m) => ({ value: m, label: MASCOT_TH[m] }))}
            />
          </Field>
          {needsArt ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: -11 }}>
              <CheckBox
                checked={artReady}
                disabled={!replacing || busy}
                label="ภาพของเกมสำหรับพืชใหม่พร้อมแล้ว"
                onChange={setArtReady}
              />
              <span
                onClick={() => {
                  if (replacing && !busy) setArtReady((on) => !on);
                }}
                style={{ color: replacing ? C.label : C.muted, cursor: replacing ? 'pointer' : 'default' }}
              >
                ทีมกราฟิกทำภาพของเกมสำหรับพืชใหม่ครบแล้ว
              </span>
            </div>
          ) : null}
          {row.plant ? (
            <p style={{ ...para, fontSize: T.sm, color: C.muted }}>
              ถ้าเปลี่ยนพืช ข้อความและภาพในการ์ดเดิมของสถานีนี้จะหายไป ต้องกรอกใหม่
            </p>
          ) : null}
        </div>
      )}
      <ErrorSlot error={err} />
      <DialogActions>
        <Button disabled={busy} onClick={onClose}>
          ยกเลิก
        </Button>
        <Button variant="primary" busy={busy} disabled={!plants.data} onClick={() => void save()}>
          บันทึกพืช
        </Button>
      </DialogActions>
    </Dialog>
  );
}
