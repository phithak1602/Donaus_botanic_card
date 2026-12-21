// AdminCards (/admin/cards), design: handoff/design/screens/AdminCards.dc.html (docs/02, docs/08, GDD v0.3 §8).
// Header: one button per season (live "เปิดใช้ถึง …", draft "ฉบับร่าง", ended "จบแล้ว") + create a season.
// Left: the 10 stations of the chosen season (game, plant_change group, plant (link to AdminCardEdit; "(ใหม่)" =
// changed since the season before), translation chips EN/中 (green = checked), review status) + the season's other
// cards (explorer / knowledge / heritage / secret) with filters. Right: quick edit of the selected station card
// (names, status, element, front fact, pictures its game needs, card preview, save / send to the botanist) and the
// plant change of the station (draft seasons, by plant_change group).
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import type {
  AdminCardSummary,
  AdminCardTemplate,
  AdminSeason,
  AdminSeasonStation,
  CardKind,
  Element,
  ReviewStatus,
  StaffMe,
} from '@bcq/shared';
import { PlantCard } from '@/components/PlantCard';
import {
  useAdminSeasons,
  useCardTemplate,
  useCardTemplates,
  usePatchCard,
  useReviewCard,
  useSeasonStations,
} from '@/api/adminCards';
import { useReviewBadge } from '@/api/adminFinance';
import { AdminShell, RequireStaff, useSessionExpired } from '../_shared/AdminShell';
import { Toast, useToast } from '../_shared/Toast';
import Choice, { type ChoiceOption } from '../_shared/Choice';
import { C, NUM, RADIUS, T, W, thaiDate } from '../_shared/ui';
import {
  Button,
  Card,
  EmptyState,
  Field,
  LoadError,
  PageHeader,
  Pill,
  Skeleton,
  SkeletonRows,
  TableWrap,
  Th,
  cardStyle,
  h2Style,
  inputStyle,
  labelTextStyle,
  tableStyle,
  tdStyle,
  cellKey,
  tabStyle,
} from '../_shared/kit';
import {
  CHANGE_LABEL,
  ELEMENT_TH,
  KIND_TH,
  REVIEW_LABEL,
  TR_SHORT,
  cardErrorText,
  distinctNeeds,
  gameName,
  needFilled,
  needLabel,
  parseStatus,
  previewProps,
  seasonButtonLabel,
  statusText,
  trTone,
  useLocaleReady,
} from './cardUi';
import { CreateSeasonDialog, ManageSeasonDialog, PlantDialog } from './SeasonDialogs';

const muted: CSSProperties = { margin: 0, fontSize: T.sm, color: C.muted, lineHeight: 1.6 };
const plantLink: CSSProperties = { color: C.ink, fontWeight: W.strong, textDecoration: 'underline' };

export default function AdminCards() {
  return (
    <AdminShell active="cards" title="การ์ดและฤดูกาล" reviewCount={useReviewBadge()}>
      <RequireStaff>{(me) => <Cards me={me} />}</RequireStaff>
    </AdminShell>
  );
}

function Cards({ me }: { me: StaffMe }) {
  const seasons = useAdminSeasons();
  const [seasonId, setSeasonId] = useState<number | null>(null);
  const list = useMemo(
    () => [...(seasons.data ?? [])].sort((a, b) => a.start_date.localeCompare(b.start_date) || a.id - b.id),
    [seasons.data],
  );
  // default: the newest season (the one being prepared)
  const season = list.find((s) => s.id === seasonId) ?? list.at(-1);
  const stations = useSeasonStations(season?.id);
  useSessionExpired(seasons.error ?? stations.error);
  const [selected, setSelected] = useState<number | null>(null);
  const rows = stations.data ?? [];
  const row =
    rows.find((r) => r.station_id === selected) ??
    rows.find((r) => r.template?.review_status === 'review') ??
    rows.find((r) => r.template);
  const [creating, setCreating] = useState(false);
  const [managing, setManaging] = useState(false);
  const [plantFor, setPlantFor] = useState<AdminSeasonStation | null>(null);
  const [toast, showToast, clearToast] = useToast();

  return (
    <>
      <PageHeader
        title="การ์ดและฤดูกาล"
        actions={
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }} role="group" aria-label="ฤดูกาล">
            {list.map((s) => {
              const on = s.id === season?.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => (setSeasonId(s.id), setSelected(null))}
                  style={tabStyle(on)}
                >
                  {seasonButtonLabel(s)}
                </button>
              );
            })}
            <Button onClick={() => setCreating(true)}>+ สร้างฤดูกาล</Button>
          </div>
        }
      />
      {seasons.isError ? (
        <LoadError error={seasons.error} onRetry={() => void seasons.refetch()} retrying={seasons.isFetching} />
      ) : null}
      {seasons.isPending ? <CardsSkeleton /> : null}
      {seasons.data && !list.length ? (
        <Card>
          <EmptyState title="ยังไม่มีฤดูกาล" hint='กด "+ สร้างฤดูกาล" เพื่อเริ่ม' />
        </Card>
      ) : null}

      {season ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
          <Card
            title={`${season.name_th} ${season.status === 'ended' ? `จบ ${thaiDate(season.end_date)}` : `เริ่ม ${thaiDate(season.start_date)}`}`}
            actions={
              <>
                <span style={{ ...muted, ...NUM }}>
                  <SeasonProgress s={season} />
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setManaging(true)}
                  aria-haspopup="dialog"
                  data-visual-mask
                >
                  จัดการ
                </Button>
              </>
            }
            style={{ flex: '3 1 860px' }}
          >
            {stations.isError ? (
              <LoadError
                error={stations.error}
                onRetry={() => void stations.refetch()}
                retrying={stations.isFetching}
              />
            ) : stations.isPending ? (
              <SkeletonRows rows={10} />
            ) : !rows.length ? (
              <EmptyState title="ฤดูกาลนี้ยังไม่มีสถานี" hint="ลองโหลดหน้านี้ใหม่ ถ้ายังว่างอยู่ให้แจ้งผู้ดูแลระบบ" />
            ) : (
              <TableWrap label={`สถานีของ${season.name_th}`} minWidth={800} maxHeight="none">
                <thead>
                  <tr>
                    <Th>สถานี</Th>
                    <Th>เกม</Th>
                    <Th>เปลี่ยนพืช</Th>
                    <Th>พืชฤดูกาลนี้</Th>
                    <Th>คำแปล</Th>
                    <Th>ตรวจ</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <StationRow
                      key={r.station_id}
                      r={r}
                      on={r.station_id === row?.station_id}
                      onSelect={() => setSelected(r.station_id)}
                    />
                  ))}
                </tbody>
              </TableWrap>
            )}
            <p style={{ ...muted, fontSize: T.xs }}>
              เปลี่ยนเองได้ = อัปโหลดภาพและข้อมูลได้เลย ต้องมีภาพครบชุด = ทีมกราฟิกเตรียมภาพเฉพาะก่อน คงที่ = เกมสร้างจากพืชชนิดนั้น
              ถ้าเปลี่ยนต้องให้นักพัฒนาทำเกมใหม่
            </p>
            <OtherCards seasonId={season.id} total={season.cards.total} />
          </Card>
          <section
            aria-label="แก้ไขการ์ดของสถานี"
            style={{ ...cardStyle, flex: '1 1 380px', display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            {row?.template ? (
              <QuickEdit
                key={row.template.id}
                row={row}
                season={season}
                onPlant={() => setPlantFor(row)}
                onDone={(t) => showToast('ok', t)}
                onError={(t) => showToast('err', t)}
              />
            ) : row ? (
              <>
                <h2 style={h2Style}>สถานี {row.station_id} ยังไม่มีพืช</h2>
                <Button onClick={() => setPlantFor(row)} style={{ alignSelf: 'flex-start' }}>
                  เลือกพืชของสถานีนี้
                </Button>
              </>
            ) : stations.isPending ? (
              <SkeletonRows rows={6} height={42} label="กำลังโหลดการ์ดของสถานี" />
            ) : (
              <p style={muted}>เลือกสถานีจากตาราง</p>
            )}
          </section>
        </div>
      ) : null}

      <CreateSeasonDialog
        open={creating}
        seasons={list}
        onClose={() => setCreating(false)}
        onCreated={(s) => (setSeasonId(s.id), setCreating(false), showToast('ok', `สร้าง${s.name_th}แล้ว (ฉบับร่าง)`))}
      />
      {season && managing ? (
        <ManageSeasonDialog
          season={season}
          seasons={list}
          isAdmin={me.role === 'admin'}
          onClose={() => setManaging(false)}
          onDone={(t) => (setManaging(false), showToast('ok', t))}
        />
      ) : null}
      {season && plantFor ? (
        <PlantDialog
          season={season}
          row={plantFor}
          onClose={() => setPlantFor(null)}
          onDone={(t) => (setPlantFor(null), showToast('ok', t))}
        />
      ) : null}
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}

function CardsSkeleton() {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
      <Card title="สถานี" style={{ flex: '3 1 860px' }}>
        <SkeletonRows rows={10} />
      </Card>
      <section
        aria-hidden="true"
        style={{ ...cardStyle, flex: '1 1 380px', display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <Skeleton height={28} width="60%" />
        <SkeletonRows rows={6} height={42} label="กำลังโหลดการ์ดของสถานี" />
      </section>
    </div>
  );
}

function SeasonProgress({ s }: { s: AdminSeason }) {
  if (s.status === 'ended') return <>จบแล้ว การ์ดอ่านอย่างเดียว</>;
  const head = `อนุมัติแล้ว ${s.stations.approved}/${s.stations.total}`;
  const others = s.cards.total - s.stations.total;
  const othersOk = s.cards.approved - s.stations.approved;
  const extra = others > 0 && othersOk < others ? ` การ์ดอื่น ${othersOk}/${others}` : '';
  if (s.status === 'live') return <>{`${head}${extra} เผยแพร่แล้ว`}</>;
  return <>{`${head}${extra} ${s.blockers.length ? 'เผยแพร่ได้เมื่อครบ' : 'พร้อมเผยแพร่'}`}</>;
}

function TrChips({ tr }: { tr: AdminCardSummary['translation'] }) {
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
      <Pill tone={trTone(tr.en)}>EN {TR_SHORT[tr.en]}</Pill>
      <Pill tone={trTone(tr.zh)}>
        <span lang="zh-Hans">中文</span>&nbsp;{TR_SHORT[tr.zh]}
      </Pill>
    </span>
  );
}

function StationRow({ r, on, onSelect }: { r: AdminSeasonStation; on: boolean; onSelect: () => void }) {
  const [kind, kindTone] = CHANGE_LABEL[r.plant_change];
  const t = r.template;
  const st = t ? REVIEW_LABEL[t.review_status] : null;
  return (
    <tr onClick={onSelect} aria-selected={on} style={{ background: on ? C.okBg : C.card, cursor: 'pointer' }}>
      <td style={cellKey()}>
        <button
          type="button"
          onClick={onSelect}
          aria-label={`เลือกสถานี ${r.station_id}`}
          style={{ border: 0, padding: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer' }}
        >
          {r.station_id}
        </button>
      </td>
      <td style={tdStyle()}>{gameName(r.game)}</td>
      <td style={tdStyle()}>
        <Pill tone={kindTone}>{kind}</Pill>
      </td>
      <td style={tdStyle()}>
        {t && r.plant ? (
          <Link to={`/admin/cards/${t.id}`} style={plantLink} onClick={(e) => e.stopPropagation()}>
            {r.plant.name_th}
            {r.plant_is_new ? ' (ใหม่)' : ''}
          </Link>
        ) : (
          <span style={{ color: C.muted }}>ยังไม่เลือก</span>
        )}
      </td>
      <td style={tdStyle()}>{t ? <TrChips tr={t.translation} /> : null}</td>
      <td style={tdStyle()}>{st ? <Pill tone={st[1]}>{st[0]}</Pill> : null}</td>
    </tr>
  );
}

const KIND_FILTER: (CardKind | '')[] = ['', 'explorer', 'knowledge', 'heritage', 'secret'];
const REVIEW_FILTER: (ReviewStatus | '')[] = ['', 'draft', 'review', 'returned', 'approved'];
const TR_FILTER: ChoiceOption<'' | 'pending' | 'done' | 'checked'>[] = [
  { value: '', label: 'ทุกสถานะคำแปล' },
  { value: 'pending', label: 'ยังแปลไม่ครบ' },
  { value: 'done', label: 'แปลครบ รอตรวจ' },
  { value: 'checked', label: 'ตรวจคำแปลแล้ว' },
];

/** Cards of the season that are not at a station (explorer, knowledge, heritage of signs, secret). */
function OtherCards({ seasonId, total }: { seasonId: number; total: number }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<CardKind | ''>('');
  const [review, setReview] = useState<ReviewStatus | ''>('');
  const [tr, setTr] = useState<'' | 'pending' | 'done' | 'checked'>('');
  const list = useCardTemplates(
    {
      season: seasonId,
      station: 0,
      kind: kind || undefined,
      review: review || undefined,
      translation: tr || undefined,
    },
    open,
  );
  const sel: CSSProperties = {
    height: 34,
    borderRadius: RADIUS.sm,
    fontSize: T.sm,
    padding: '0 10px',
    width: 'auto',
    minWidth: 150,
  };
  return (
    <details
      onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}
      style={{ borderTop: `1px solid ${C.rowLine}`, paddingTop: 12 }}
      data-visual-mask
    >
      <summary style={{ cursor: 'pointer', fontSize: T.sm, color: C.green, lineHeight: 1.6 }}>
        การ์ดอื่นของฤดูกาล ({Math.max(0, total - 10)} ใบ: สำรวจ, ความรู้, เฉลิมพระเกียรติ, ลับ)
      </summary>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '12px 0' }}>
        <Choice
          label="ประเภทการ์ด"
          value={kind}
          onChange={setKind}
          style={sel}
          options={KIND_FILTER.map((k) => ({ value: k, label: k ? KIND_TH[k] : 'ทุกประเภท' }))}
        />
        <Choice
          label="สถานะตรวจ"
          value={review}
          onChange={setReview}
          style={sel}
          options={REVIEW_FILTER.map((k) => ({ value: k, label: k ? REVIEW_LABEL[k][0] : 'ทุกสถานะตรวจ' }))}
        />
        <Choice label="สถานะคำแปล" value={tr} onChange={setTr} style={sel} options={TR_FILTER} />
      </div>
      {list.isError ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} retrying={list.isFetching} />
      ) : !list.data ? (
        open ? (
          <SkeletonRows rows={3} label="กำลังโหลดการ์ดอื่นของฤดูกาล" />
        ) : null
      ) : !list.data.length ? (
        <EmptyState title="ไม่มีการ์ดตามตัวกรองนี้" hint="เปลี่ยนตัวกรองด้านบนเพื่อดูการ์ดอื่นของฤดูกาล" />
      ) : (
        <table aria-label="การ์ดอื่นของฤดูกาล" style={tableStyle}>
          <tbody>
            {list.data.map((t) => (
              <tr key={t.id}>
                <td style={{ ...cellKey(), width: 70 }}>{t.card_no}</td>
                <td style={tdStyle()}>
                  <Link to={`/admin/cards/${t.id}`} style={plantLink}>
                    {t.plant_name_th}
                  </Link>
                </td>
                <td style={{ ...tdStyle(), color: C.muted }}>{KIND_TH[t.kind]}</td>
                <td style={tdStyle()}>
                  <TrChips tr={t.translation} />
                </td>
                <td style={tdStyle()}>
                  <Pill tone={REVIEW_LABEL[t.review_status][1]}>{REVIEW_LABEL[t.review_status][0]}</Pill>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </details>
  );
}

/** Right panel: the station card's Thai name, scientific name, status, element, front fact, pictures, preview. */
function QuickEdit({
  row,
  season,
  onPlant,
  onDone,
  onError,
}: {
  row: AdminSeasonStation;
  season: AdminSeason;
  onPlant: () => void;
  onDone: (t: string) => void;
  onError: (t: string) => void;
}) {
  const q = useCardTemplate(row.template!.id);
  const t = q.data;
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <h2 style={h2Style}>
          แก้ไข: สถานี {row.station_id} {row.plant?.name_th}
        </h2>
        {season.status === 'draft' && row.plant_change !== 'fixed' ? (
          <Button variant="ghost" size="sm" onClick={onPlant} aria-haspopup="dialog">
            เปลี่ยนพืช
          </Button>
        ) : null}
      </div>
      {q.isError ? <LoadError error={q.error} onRetry={() => void q.refetch()} retrying={q.isFetching} /> : null}
      {t ? (
        <QuickForm key={`${t.id}:${t.updated_at}`} t={t} onDone={onDone} onError={onError} />
      ) : q.isPending ? (
        <SkeletonRows rows={6} height={42} label="กำลังโหลดการ์ดของสถานี" />
      ) : null}
    </>
  );
}

function QuickForm({
  t,
  onDone,
  onError,
}: {
  t: AdminCardTemplate;
  onDone: (t: string) => void;
  onError: (t: string) => void;
}) {
  const [name, setName] = useState(t.plant.name_th);
  const [sci, setSci] = useState(t.plant.scientific);
  const [status, setStatus] = useState(t.plant.status_iucn ?? '');
  const [element, setElement] = useState<Element | ''>(t.plant.element ?? '');
  const [fact, setFact] = useState(t.content.th.front_fact);
  const patch = usePatchCard();
  const review = useReviewCard();
  const ready = useLocaleReady('th');
  const locked = t.locked.content;
  const busy = patch.isPending || review.isPending;
  const games = t.station ? [t.station.game] : t.games;
  const needs = distinctNeeds(t.needs, games);

  useEffect(() => {
    if (patch.error) onError(cardErrorText(patch.error));
  }, [patch.error, onError]);

  async function save(): Promise<boolean> {
    try {
      await patch.mutateAsync({
        id: t.id,
        patch: {
          plant: {
            name_th: name.trim(),
            scientific: sci.trim(),
            status_iucn: status.trim() || null,
            element: element || null,
          },
          content: { th: { front_fact: fact.trim() } },
        },
      });
      return true;
    } catch {
      return false;
    }
  }

  const preview = previewProps(
    t,
    {
      names: { th: name, en: t.plant.name_en ?? '', zh: t.plant.name_zh ?? '' },
      places: { th: t.plant.location_th ?? '', en: t.plant.location_en ?? '', zh: t.plant.location_zh ?? '' },
      content: { ...t.content, th: { ...t.content.th, front_fact: fact } },
      sci,
      status: { ...parseStatus(statusText({ status_iucn: status || null, cites: t.plant.cites })) },
      element: element || null,
    },
    'th',
    'epic',
  );

  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
        <Field label="ชื่อไทย">
          <input value={name} disabled={locked} onChange={(e) => setName(e.target.value)} style={inputStyle} />
        </Field>
        <Field label="ชื่อวิทยาศาสตร์">
          <input
            value={sci}
            disabled={locked}
            onChange={(e) => setSci(e.target.value)}
            style={{ ...inputStyle, fontStyle: 'italic' }}
          />
        </Field>
        <Field label="สถานภาพ">
          <input value={status} disabled={locked} onChange={(e) => setStatus(e.target.value)} style={inputStyle} />
        </Field>
        <Field label="ธาตุ">
          <Choice<Element | ''>
            label="ธาตุ"
            value={element}
            disabled={locked}
            onChange={setElement}
            options={[
              { value: '', label: 'ไม่ใช้ดวล' },
              ...(Object.keys(ELEMENT_TH) as Element[]).map((k) => ({ value: k, label: ELEMENT_TH[k] })),
            ]}
          />
        </Field>
      </div>
      <Field label="ข้อเท็จจริงหน้าการ์ด (ไม่เกิน 60 ตัวอักษร)">
        <textarea
          rows={2}
          value={fact}
          disabled={locked}
          onChange={(e) => setFact(e.target.value)}
          style={{ ...inputStyle, height: 84, minHeight: 84, padding: '10px 12px', resize: 'vertical' }}
        />
      </Field>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={labelTextStyle}>{t.station ? `ภาพที่เกมสถานี ${t.station.id} ต้องใช้` : 'ภาพที่ต้องใช้'}</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <NeedChip label="ภาพวาดการ์ด" ok={!!t.art_url} />
          {needs.map((n) => (
            <NeedChip key={n.slots[0]} label={needLabel(n)[0]} ok={needFilled(n, t.game_assets.slots)} />
          ))}
          {t.station && !needs.length ? <Pill tone="neutral">{gameName(t.station.game)} ภาพในตัวเกม</Pill> : null}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ width: 240, height: 336 }}>
          {ready ? (
            <PlantCard {...preview} width={240} effects={false} />
          ) : (
            <Skeleton width={240} height={336} radius={RADIUS.md} />
          )}
        </div>
        <div style={{ flex: '1 1 120px', fontSize: T.xs, color: C.muted, lineHeight: 1.6 }}>
          ตัวอย่างการ์ดระดับบานสะพรั่ง ATK สลับตามระดับได้ตอนแสดงผลจริง
          <br />
          <br />
          <b style={{ color: C.ink, fontWeight: W.strong }}>ผู้ตรวจ:</b> {t.review.botanist_reviewer ?? 'รอนักพฤกษศาสตร์'}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Button
          busy={busy}
          disabled={locked}
          onClick={async () => {
            if (await save()) onDone('บันทึกร่างแล้ว');
          }}
        >
          บันทึกร่าง
        </Button>
        <Button
          variant="accent"
          busy={busy}
          disabled={locked || t.review_status === 'approved'}
          onClick={async () => {
            if (!(await save())) return;
            review.mutate(
              { id: t.id, action: 'submit' },
              { onSuccess: () => onDone('ส่งให้นักพฤกษศาสตร์ตรวจแล้ว'), onError: (e) => onError(cardErrorText(e)) },
            );
          }}
        >
          ส่งให้นักพฤกษศาสตร์ตรวจ
        </Button>
      </div>
    </>
  );
}

function NeedChip({ label: l, ok }: { label: string; ok: boolean }) {
  return <Pill tone={ok ? 'ok' : 'danger'}>{ok ? `${l} มีแล้ว` : `${l} ยังไม่มี`}</Pill>;
}
