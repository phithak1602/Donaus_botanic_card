import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import type { AdminCardSummary, AdminSeason, AdminSeasonStation, CardKind, SeasonMissingCard } from '@bcq/shared';
import { useAdminSeasons, useCardTemplate, useCardTemplates, useSeasonStations } from '@/api/adminCards';
import { RequireStaff, useSessionExpired } from '../_shared/AdminShell';
import { Toast, useToast } from '../_shared/Toast';
import Choice from '../_shared/Choice';
import { C, NUM, T, W, thaiDate } from '../_shared/ui';
import {
  AdminShell,
  Button,
  EmptyState,
  LoadError,
  ManageMenu,
  Panel,
  Pill,
  SkeletonRows,
  TOURS,
  TableWrap,
  Tabs,
  Th,
  cellKey,
  tdStyle,
  useShellHead,
} from '../_shared/kit';
import type { ManageItem } from '../_shared/kit';
import {
  CHANGE_LABEL,
  KIND_TH,
  gameLabel,
  rowName,
  seasonLabel,
  splitName,
  statusPill,
  translationGap,
} from './cardUi';
import CardForm, { type QuickEdits } from './CardForm';
import {
  CreateSeasonDialog,
  EditSeasonDialog,
  EndSeasonDialog,
  MissingDialog,
  PlantDialog,
  PublishDialog,
} from './SeasonDialogs';
import { useStacked } from './useStacked';

const TABS = ['station', 'other'] as const;
type CardTab = (typeof TABS)[number];
type DialogName = 'create' | 'edit' | 'publish' | 'end' | 'missing';
type StateFilter = '' | 'ready' | 'waiting';
const KINDS: CardKind[] = ['explorer', 'knowledge', 'heritage', 'secret'];
const caption: CSSProperties = { fontSize: T.sm, color: C.muted, lineHeight: 1.6 };

export default function AdminCards() {
  return (
    <AdminShell active="cards" title="การ์ดและฤดูกาล" tour={TOURS.cards}>
      <RequireStaff>{() => <Cards />}</RequireStaff>
    </AdminShell>
  );
}

function useCardsUrl() {
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab');
  const set = (changes: Record<string, string>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  return {
    seasonId: Number(params.get('season')) || null,
    tab: TABS.find((t) => t === asked) ?? ('station' as CardTab),
    card: params.get('card') ?? '',
    kind: KINDS.find((k) => k === params.get('kind')) ?? ('' as const),
    state: (['ready', 'waiting'] as const).find((s) => s === params.get('state')) ?? ('' as const),
    set,
  };
}

const stationKey = (row: AdminSeasonStation) => (row.template ? String(row.template.id) : `s${row.station_id}`);

function Cards() {
  const url = useCardsUrl();
  const seasons = useAdminSeasons();
  const list = useMemo(
    () => [...(seasons.data ?? [])].sort((a, b) => b.start_date.localeCompare(a.start_date) || b.id - a.id),
    [seasons.data],
  );
  const season = list.find((s) => s.id === url.seasonId) ?? list[0];
  const live = list.find((s) => s.status === 'live' && s.id !== season?.id);
  const stations = useSeasonStations(season?.id);
  const others = useCardTemplates({ season: season?.id, station: 0 }, Boolean(season) && url.tab === 'other');
  useSessionExpired(seasons.error ?? stations.error ?? others.error);
  useShellHead({ updatedAt: seasons.dataUpdatedAt || undefined });

  const stacked = useStacked();
  const form = useRef<HTMLDivElement>(null);
  const [edits, setEdits] = useState<Record<number, QuickEdits>>({});
  const [dialog, setDialog] = useState<DialogName | null>(null);
  const [plantRow, setPlantRow] = useState<AdminSeasonStation | null>(null);
  const [toast, showToast, clearToast] = useToast();
  const unsaved = Object.keys(edits).length > 0;

  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  const stationRows = stations.data ?? [];
  const otherRows = (others.data ?? []).filter(
    (card) =>
      (!url.kind || card.kind === url.kind) && (!url.state || (url.state === 'ready') === (card.missing.length === 0)),
  );
  const pickedStation = stationRows.find((row) => stationKey(row) === url.card) ?? stationRows[0];
  const pickedOther = others.data?.find((card) => String(card.id) === url.card) ?? otherRows[0];
  const onStations = url.tab === 'station';
  const picked = onStations ? pickedStation?.template : pickedOther;
  const query = onStations ? stations : others;

  const showForm = () => {
    if (!stacked) return;
    requestAnimationFrame(() => {
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      form.current?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
    });
  };
  const pick = (key: string) => {
    url.set({ card: key });
    showForm();
  };
  const pickMissing = (card: SeasonMissingCard) => {
    setDialog(null);
    url.set({ tab: card.station_id == null ? 'other' : '', card: String(card.id), kind: '', state: '' });
    showForm();
  };
  const finish = (text: string) => {
    setDialog(null);
    setPlantRow(null);
    showToast('ok', text);
  };
  const keepEdits = (id: number, next: QuickEdits) =>
    setEdits((all) => {
      const rest = { ...all };
      delete rest[id];
      return Object.keys(next).length ? { ...rest, [id]: next } : rest;
    });

  if (seasons.isError)
    return (
      <Panel label="ฤดูกาล">
        <LoadError error={seasons.error} onRetry={() => void seasons.refetch()} retrying={seasons.isFetching} />
      </Panel>
    );

  const create = dialog === 'create' && (
    <CreateSeasonDialog
      seasons={list}
      onClose={() => setDialog(null)}
      onCreated={(s) => {
        url.set({ season: String(s.id), card: '' });
        finish(`สร้าง${s.name_th} แล้ว`);
      }}
    />
  );

  if (seasons.data && !season)
    return (
      <>
        <Panel label="ฤดูกาล">
          <EmptyState
            title="ยังไม่มีฤดูกาล"
            hint="สร้างฤดูกาลแรกเพื่อเลือกพืชและทำการ์ดของแต่ละสถานี"
            action={
              <Button variant="primary" onClick={() => setDialog('create')}>
                สร้างฤดูกาล
              </Button>
            }
          />
        </Panel>
        {create}
        <Toast msg={toast} onClose={clearToast} />
      </>
    );

  const withCard = season ? season.stations.total - season.stations.without_card.length : 0;
  const manage: ManageItem[] = [
    { label: 'แก้ชื่อและวัน', icon: 'pencil', onSelect: () => setDialog('edit') },
    ...(season?.status === 'live'
      ? [{ label: 'ปิดฤดูกาล', icon: 'close' as const, danger: true, onSelect: () => setDialog('end') }]
      : []),
  ];

  return (
    <>
      <Tabs<CardTab>
        label="การ์ดของฤดูกาล"
        value={url.tab}
        onChange={(tab) => url.set({ tab: tab === 'station' ? '' : tab, card: '', kind: '', state: '' })}
        tabs={[
          { key: 'station', label: 'การ์ดสถานี', count: season?.stations.total },
          { key: 'other', label: 'การ์ดอื่น', count: season ? season.cards.total - withCard : undefined },
        ]}
      />
      <div
        style={{
          display: 'flex',
          flexDirection: stacked ? 'column' : 'row',
          alignItems: stacked ? 'stretch' : 'flex-start',
          gap: 24,
        }}
      >
        <Panel
          attached
          label={onStations ? 'การ์ดสถานี' : 'การ์ดอื่น'}
          note={`เลือกการ์ดเพื่อ${season?.status === 'ended' ? 'ดู' : 'แก้'}ด้าน${stacked ? 'ล่าง' : 'ขวา'}`}
          actions={
            <>
              <Choice
                label="ฤดูกาล"
                value={season ? String(season.id) : ''}
                disabled={!season}
                onChange={(id) => url.set({ season: id, card: '' })}
                options={list.map((s) => ({ value: String(s.id), label: seasonLabel(s) }))}
                style={{ width: 208 }}
              />
              <Button disabled={!season} onClick={() => setDialog('create')}>
                สร้างฤดูกาล
              </Button>
              <span style={{ width: 44, height: 44 }}>
                {season && season.status !== 'ended' ? <ManageMenu label="จัดการฤดูกาล" items={manage} /> : null}
              </span>
            </>
          }
          style={{ flex: '1 1 0', minWidth: 0 }}
        >
          {onStations ? null : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <Choice<CardKind | ''>
                label="ประเภทการ์ด"
                value={url.kind}
                onChange={(kind) => url.set({ kind, card: '' })}
                options={[
                  { value: '', label: 'ทุกประเภท' },
                  ...KINDS.map((kind) => ({ value: kind, label: KIND_TH[kind] })),
                ]}
                style={{ width: 176 }}
              />
              <Choice<StateFilter>
                label="สถานะข้อมูล"
                value={url.state}
                onChange={(state) => url.set({ state, card: '' })}
                options={[
                  { value: '', label: 'ทุกสถานะ' },
                  { value: 'waiting', label: 'รอข้อมูล' },
                  { value: 'ready', label: 'ข้อมูลครบ' },
                ]}
                style={{ width: 176 }}
              />
            </div>
          )}
          {query.isError ? (
            <LoadError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
          ) : !query.data ? (
            <SkeletonRows rows={10} height={62} label="กำลังโหลดการ์ด" />
          ) : onStations ? (
            <StationTable rows={stationRows} picked={pickedStation} edits={edits} onPick={pick} />
          ) : otherRows.length ? (
            <OtherTable rows={otherRows} picked={pickedOther} edits={edits} onPick={pick} />
          ) : (
            <EmptyState
              title={others.data?.length ? 'ไม่มีการ์ดตามที่เลือก' : 'ฤดูกาลนี้ยังไม่มีการ์ดอื่น'}
              hint={others.data?.length ? 'เปลี่ยนประเภทหรือสถานะด้านบน' : 'มีเฉพาะการ์ดของแต่ละสถานี'}
            />
          )}
          {season ? (
            <SeasonFooter
              season={season}
              onMissing={() => setDialog('missing')}
              onPublish={() => setDialog('publish')}
            />
          ) : null}
        </Panel>

        <div ref={form} style={{ flex: stacked ? 'none' : '0 0 384px', minWidth: 0, scrollMarginTop: 16 }}>
          <Panel label="แก้การ์ดที่เลือก">
            {picked ? (
              <PickedCard
                key={picked.id}
                card={picked}
                edits={edits[picked.id] ?? {}}
                onEdits={(next) => keepEdits(picked.id, next)}
                onPlant={
                  onStations && season?.status === 'draft' && pickedStation && pickedStation.plant_change !== 'fixed'
                    ? () => setPlantRow(pickedStation)
                    : undefined
                }
                onDone={(text) => showToast('ok', text)}
                onError={(text) => showToast('err', text)}
              />
            ) : onStations && pickedStation ? (
              <EmptyState
                title={`สถานี ${pickedStation.station_id} ยังไม่มีพืช`}
                hint={gameLabel(pickedStation.game)}
                action={
                  season?.status === 'draft' ? (
                    <Button variant="primary" onClick={() => setPlantRow(pickedStation)}>
                      เลือกพืช
                    </Button>
                  ) : undefined
                }
              />
            ) : query.data ? (
              <EmptyState title="ยังไม่ได้เลือกการ์ด" hint="กดชื่อการ์ดในตาราง" />
            ) : query.isError ? (
              <EmptyState title="ยังแสดงการ์ดไม่ได้" hint="โหลดรายการการ์ดอีกครั้งก่อน" />
            ) : (
              <SkeletonRows rows={9} height={62} label="กำลังโหลดการ์ดที่เลือก" />
            )}
          </Panel>
        </div>
      </div>

      {create}
      {season && dialog === 'edit' ? (
        <EditSeasonDialog season={season} onClose={() => setDialog(null)} onDone={finish} />
      ) : null}
      {season && dialog === 'publish' ? (
        <PublishDialog
          season={season}
          live={live}
          onClose={() => setDialog(null)}
          onDone={finish}
          onPick={pickMissing}
        />
      ) : null}
      {season && dialog === 'end' ? (
        <EndSeasonDialog season={season} onClose={() => setDialog(null)} onDone={finish} />
      ) : null}
      {season && dialog === 'missing' ? (
        <MissingDialog season={season} onClose={() => setDialog(null)} onPick={pickMissing} />
      ) : null}
      {season && plantRow ? (
        <PlantDialog
          season={season}
          row={plantRow}
          onClose={() => setPlantRow(null)}
          onDone={(text) => {
            if (plantRow.template) keepEdits(plantRow.template.id, {});
            finish(text);
          }}
        />
      ) : null}
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}

interface PickRowProps {
  on: boolean;
  name: string;
  sub: string;
  onPick: () => void;
  children: ReactNode;
}

function PickRow({ on, name, sub, onPick, children }: PickRowProps) {
  return (
    <tr data-picked={on || undefined} onClick={onPick} style={{ cursor: 'pointer' }}>
      <td style={{ ...cellKey(), ...(on ? { boxShadow: `-12px 0 0 ${C.okBg}` } : null) }}>
        <button
          type="button"
          aria-current={on || undefined}
          style={{
            display: 'block',
            width: '100%',
            minHeight: 48,
            padding: 0,
            border: 0,
            background: 'none',
            textAlign: 'left',
            fontSize: 'inherit',
            lineHeight: 1.6,
            cursor: 'pointer',
          }}
        >
          <span style={{ display: 'block', fontWeight: W.strong, color: on ? C.green : C.ink }}>{name}</span>
          <span style={{ ...caption, display: 'block', fontWeight: W.regular }}>{sub}</span>
        </button>
      </td>
      {children}
    </tr>
  );
}

function StatusCell({ on, complete }: { on: boolean; complete: boolean | null }) {
  const [text, tone] = statusPill(complete === true);
  return (
    <td style={{ ...tdStyle('right'), ...(on ? { boxShadow: `12px 0 0 ${C.okBg}` } : null) }}>
      <Pill tone={complete === null ? 'neutral' : tone}>{complete === null ? 'ยังไม่มีพืช' : text}</Pill>
    </td>
  );
}

const plain: CSSProperties = { ...tdStyle(), whiteSpace: 'nowrap' };

interface StationTableProps {
  rows: readonly AdminSeasonStation[];
  picked: AdminSeasonStation | undefined;
  edits: Record<number, QuickEdits>;
  onPick: (key: string) => void;
}

function StationTable({ rows, picked, edits, onPick }: StationTableProps) {
  return (
    <TableWrap label="การ์ดของแต่ละสถานี" minWidth={600} maxHeight="none">
      <thead>
        <tr>
          <Th style={{ width: '38%' }}>พืชและเกม</Th>
          <Th style={{ width: '24%' }}>เปลี่ยนพืช</Th>
          <Th style={{ width: '21%' }}>คำแปล</Th>
          <Th align="right" style={{ width: '17%' }}>
            สถานะ
          </Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const on = row === picked;
          const card = row.template;
          return (
            <PickRow
              key={row.station_id}
              on={on}
              name={`${row.station_id} ${row.plant ? rowName(row.plant.name_th) : 'ยังไม่เลือกพืช'}${row.plant_is_new ? ' (ใหม่)' : ''}`}
              sub={`${gameLabel(row.game)}${card && edits[card.id] ? ' ยังไม่บันทึก' : ''}`}
              onPick={() => onPick(stationKey(row))}
            >
              <td style={plain}>{CHANGE_LABEL[row.plant_change]}</td>
              <td style={plain}>{card ? translationGap(card.missing) : ''}</td>
              <StatusCell on={on} complete={card ? card.missing.length === 0 : null} />
            </PickRow>
          );
        })}
      </tbody>
    </TableWrap>
  );
}

interface OtherTableProps {
  rows: readonly AdminCardSummary[];
  picked: AdminCardSummary | undefined;
  edits: Record<number, QuickEdits>;
  onPick: (key: string) => void;
}

function OtherTable({ rows, picked, edits, onPick }: OtherTableProps) {
  return (
    <TableWrap label="การ์ดอื่นของฤดูกาล" minWidth={600} maxHeight="none">
      <thead>
        <tr>
          <Th style={{ width: '38%' }}>การ์ด</Th>
          <Th style={{ width: '24%' }}>ประเภท</Th>
          <Th style={{ width: '21%' }}>คำแปล</Th>
          <Th align="right" style={{ width: '17%' }}>
            สถานะ
          </Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((card) => {
          const on = card.id === picked?.id;
          return (
            <PickRow
              key={card.id}
              on={on}
              name={rowName(card.plant_name_th)}
              sub={`${card.card_no}${edits[card.id] ? ' ยังไม่บันทึก' : ''}`}
              onPick={() => onPick(String(card.id))}
            >
              <td style={plain}>{KIND_TH[card.kind]}</td>
              <td style={plain}>{translationGap(card.missing)}</td>
              <StatusCell on={on} complete={card.missing.length === 0} />
            </PickRow>
          );
        })}
      </tbody>
    </TableWrap>
  );
}

function progressText(season: AdminSeason): string {
  const { total, complete } = season.cards;
  const empty = season.stations.without_card;
  if (season.status === 'ended') return 'ฤดูกาลนี้จบแล้ว ดูได้อย่างเดียว';
  if (season.status === 'live') return `ผู้เล่นใช้การ์ดชุดนี้อยู่ ${total} ใบ`;
  if (complete !== total) return `ข้อมูลครบแล้ว ${complete ?? 0} จาก ${total} ใบ ครบทุกใบจึงเผยแพร่ได้`;
  if (empty.length) return `สถานี ${empty.join(', ')} ยังไม่มีพืช เลือกพืชก่อนจึงเผยแพร่ได้`;
  if (season.blockers.length) return 'วันจบผ่านไปแล้ว แก้วันจบก่อนจึงเผยแพร่ได้';
  return `ข้อมูลครบทั้ง ${total} ใบ พร้อมเผยแพร่`;
}

function dateText(season: AdminSeason): string {
  if (season.status === 'ended') return `จบ ${thaiDate(season.end_date)}`;
  if (season.status === 'live') return `เปิดใช้ถึง ${thaiDate(season.end_date)}`;
  return `เริ่มฤดูกาล ${thaiDate(season.start_date)}`;
}

interface SeasonFooterProps {
  season: AdminSeason;
  onMissing: () => void;
  onPublish: () => void;
}

function SeasonFooter({ season, onMissing, onPublish }: SeasonFooterProps) {
  const incomplete =
    season.status !== 'ended' &&
    (season.cards.complete !== season.cards.total || season.stations.without_card.length > 0);
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        paddingTop: 20,
        borderTop: `1px solid ${C.rowLine}`,
      }}
    >
      <div style={{ ...NUM, flex: '1 1 260px', minWidth: 0 }}>
        <div>{progressText(season)}</div>
        <div style={caption}>{dateText(season)}</div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {incomplete ? <Button onClick={onMissing}>ดูที่ยังขาด</Button> : null}
        {season.status === 'draft' ? (
          <Button
            variant="primary"
            data-tour="publish-season"
            disabled={season.blockers.length > 0}
            onClick={onPublish}
          >
            เผยแพร่ฤดูกาล
          </Button>
        ) : null}
      </div>
    </div>
  );
}

interface PickedCardProps {
  card: AdminCardSummary;
  edits: QuickEdits;
  onEdits: (edits: QuickEdits) => void;
  onPlant?: () => void;
  onDone: (text: string) => void;
  onError: (text: string) => void;
}

function PickedCard({ card, edits, onEdits, onPlant, onDone, onError }: PickedCardProps) {
  const query = useCardTemplate(card.id);
  const { main, alias } = splitName(card.plant_name_th);
  const locked = query.data?.locked.content;
  const doing = locked ? 'ดูการ์ด' : 'กำลังแก้';
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ ...caption, ...NUM }}>
            {doing} {card.station_id == null ? card.card_no : `สถานี ${card.station_id}`}
          </div>
          <h2 style={{ margin: 0, fontSize: T.lg, fontWeight: W.black, lineHeight: 1.6, color: C.ink }}>{main}</h2>
          <div>{alias || card.scientific}</div>
        </div>
        {onPlant ? (
          <Button size="sm" onClick={onPlant}>
            เปลี่ยนพืช
          </Button>
        ) : null}
      </div>
      {query.isError ? (
        <LoadError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : query.data ? (
        <CardForm card={query.data} edits={edits} onEdits={onEdits} onDone={onDone} onError={onError} />
      ) : (
        <SkeletonRows rows={8} height={62} label="กำลังโหลดการ์ดที่เลือก" />
      )}
    </>
  );
}
