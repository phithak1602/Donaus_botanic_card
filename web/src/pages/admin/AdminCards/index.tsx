// AdminCards (/admin/cards) · design: handoff/design/screens/AdminCards.dc.html (docs/02, docs/08, GDD v0.3 §8).
// Header: one button per season (live "เปิดใช้ถึง …", draft "ฉบับร่าง", ended "จบแล้ว") + create a season.
// Left: the 10 stations of the chosen season (game, plant_change group, plant (link to AdminCardEdit; "(ใหม่)" =
// changed since the season before), translation chips EN/中 (green = checked), review status) + the season's other
// cards (explorer / knowledge / heritage / secret) with filters. Right: quick edit of the selected station card
// (names, status, element, front fact, pictures its game needs, card preview, save / send to the botanist) and the
// plant change of the station (draft seasons, by plant_change group).
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import type { AdminCardSummary, AdminCardTemplate, AdminSeason, AdminSeasonStation, CardKind, Element, ReviewStatus, StaffMe } from '@bcq/shared';
import { PlantCard } from '@/components/PlantCard';
import { useAdminSeasons, useCardTemplate, useCardTemplates, usePatchCard, useReviewCard, useSeasonStations } from '@/api/adminCards';
import { useReviewBadge } from '@/api/adminFinance';
import { AdminShell, ErrorLine, RequireStaff, useSessionExpired } from '../_shared/AdminShell';
import { Toast, useToast } from '../_shared/Toast';
import { C, HEAD, btnOutline, thaiDate } from '../_shared/ui';
import {
  CHANGE_LABEL,
  ELEMENT_TH,
  KIND_TH,
  REVIEW_LABEL,
  TR_TITLE,
  cardErrorText,
  distinctNeeds,
  gameName,
  needFilled,
  needLabel,
  parseStatus,
  previewProps,
  seasonButtonLabel,
  statusText,
  trBg,
  useLocaleReady,
} from './cardUi';
import { CreateSeasonDialog, ManageSeasonDialog, PlantDialog } from './SeasonDialogs';

const th = { fontWeight: 500, padding: '8px 6px', lineHeight: '21px' } as const;
const section: CSSProperties = { minWidth: 0, background: '#FFFFFF', borderRadius: 16, padding: '18px 20px', boxSizing: 'border-box' };
const h2: CSSProperties = { margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 18, lineHeight: '28px' };
const seasonBtn = (on: boolean): CSSProperties => ({
  height: 42,
  padding: '0 14px',
  borderRadius: 10,
  border: on ? 'none' : `1.5px solid ${C.ink}`,
  background: on ? C.ink : '#FFFFFF',
  fontFamily: HEAD,
  fontWeight: 600,
  fontSize: 14,
  color: on ? C.cream : C.ink,
});
const linkBtn: CSSProperties = { border: 0, padding: 0, background: 'none', color: C.green, fontFamily: HEAD, fontSize: 13.5, textDecoration: 'underline', cursor: 'pointer' };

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
  const list = useMemo(() => [...(seasons.data ?? [])].sort((a, b) => a.start_date.localeCompare(b.start_date) || a.id - b.id), [seasons.data]);
  // default: the newest season (the one being prepared)
  const season = list.find((s) => s.id === seasonId) ?? list.at(-1);
  const stations = useSeasonStations(season?.id);
  useSessionExpired(seasons.error ?? stations.error);
  const [selected, setSelected] = useState<number | null>(null);
  const rows = stations.data ?? [];
  const row = rows.find((r) => r.station_id === selected) ?? rows.find((r) => r.template?.review_status === 'review') ?? rows.find((r) => r.template);
  const [creating, setCreating] = useState(false);
  const [managing, setManaging] = useState(false);
  const [plantFor, setPlantFor] = useState<AdminSeasonStation | null>(null);
  const [toast, showToast, clearToast] = useToast();

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <h1 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 26, lineHeight: '42px' }}>การ์ดและฤดูกาล</h1>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }} role="group" aria-label="ฤดูกาล">
          {list.map((s) => (
            <button key={s.id} type="button" aria-pressed={s.id === season?.id} onClick={() => (setSeasonId(s.id), setSelected(null))} style={seasonBtn(s.id === season?.id)}>
              {seasonButtonLabel(s)}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setCreating(true)}
            style={{ height: 42, padding: '0 14px', borderRadius: 10, border: '1.5px dashed #9DB39F', background: 'transparent', fontFamily: HEAD, fontSize: 14, color: C.green }}
          >
            + สร้างฤดูกาล
          </button>
        </div>
      </div>
      {seasons.isError ? <ErrorLine error={seasons.error} /> : null}
      {seasons.data && !list.length ? <p style={{ margin: 0, color: C.muted }}>ยังไม่มีฤดูกาล กด &quot;+ สร้างฤดูกาล&quot; เพื่อเริ่ม</p> : null}

      {season ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
          <section aria-label={`สถานีของ${season.name_th}`} style={{ ...section, flex: '3 1 560px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, marginBottom: 12 }}>
              <h2 style={h2}>
                {season.name_th} · {season.status === 'ended' ? `จบ ${thaiDate(season.end_date)}` : `เริ่ม ${thaiDate(season.start_date)}`}
              </h2>
              <span style={{ fontSize: 13.5, lineHeight: '27px', color: C.muted }}>
                <SeasonProgress s={season} />{' '}
                <button type="button" onClick={() => setManaging(true)} style={linkBtn} aria-haspopup="dialog" data-visual-mask>
                  จัดการ
                </button>
              </span>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', minWidth: 620, borderCollapse: 'collapse', fontSize: 14 }}>
                <thead>
                  <tr style={{ textAlign: 'left', color: C.muted, fontSize: 13, borderBottom: `1px solid ${C.line}` }}>
                    <th style={th}>สถานี</th>
                    <th style={{ fontWeight: 500 }}>เกม</th>
                    <th style={{ fontWeight: 500 }}>เปลี่ยนพืช</th>
                    <th style={{ fontWeight: 500 }}>พืชฤดูกาลนี้</th>
                    <th style={{ fontWeight: 500 }}>คำแปล</th>
                    <th style={{ fontWeight: 500 }}>ตรวจ</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <StationRow key={r.station_id} r={r} on={r.station_id === row?.station_id} onSelect={() => setSelected(r.station_id)} />
                  ))}
                  {stations.isPending || stations.isError ? (
                    <tr>
                      <td colSpan={6} style={{ padding: '14px 6px', color: C.muted }}>
                        {stations.isError ? <ErrorLine error={stations.error} /> : 'กำลังโหลด…'}
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
            <p style={{ margin: '12px 0 0', fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
              เปลี่ยนเองได้ = อัปโหลดภาพและข้อมูลได้เลย · ต้องมีภาพครบชุด = ทีมกราฟิกเตรียมภาพเฉพาะก่อน · คงที่ = เกมสร้างจากพืชชนิดนั้น ถ้าเปลี่ยนต้องให้นักพัฒนาทำเกมใหม่
            </p>
            <OtherCards seasonId={season.id} total={season.cards.total} />
          </section>
          <section aria-label="แก้ไขการ์ดของสถานี" style={{ ...section, flex: '2 1 380px', display: 'flex', flexDirection: 'column', gap: 12 }}>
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
                <h2 style={h2}>สถานี {row.station_id} · ยังไม่มีพืช</h2>
                <button type="button" style={btnOutline} onClick={() => setPlantFor(row)}>
                  เลือกพืชของสถานีนี้
                </button>
              </>
            ) : (
              <span style={{ color: C.muted }}>เลือกสถานีจากตาราง</span>
            )}
          </section>
        </div>
      ) : null}

      <CreateSeasonDialog open={creating} seasons={list} onClose={() => setCreating(false)} onCreated={(s) => (setSeasonId(s.id), setCreating(false), showToast('ok', `สร้าง${s.name_th}แล้ว (ฉบับร่าง)`))} />
      {season && managing ? (
        <ManageSeasonDialog season={season} seasons={list} isAdmin={me.role === 'admin'} onClose={() => setManaging(false)} onDone={(t) => (setManaging(false), showToast('ok', t))} />
      ) : null}
      {season && plantFor ? <PlantDialog season={season} row={plantFor} onClose={() => setPlantFor(null)} onDone={(t) => (setPlantFor(null), showToast('ok', t))} /> : null}
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}

function SeasonProgress({ s }: { s: AdminSeason }) {
  if (s.status === 'ended') return <>จบแล้ว · การ์ดอ่านอย่างเดียว</>;
  const head = `อนุมัติแล้ว ${s.stations.approved}/${s.stations.total}`;
  const others = s.cards.total - s.stations.total;
  const othersOk = s.cards.approved - s.stations.approved;
  const extra = others > 0 && othersOk < others ? ` · การ์ดอื่น ${othersOk}/${others}` : '';
  if (s.status === 'live') return <>{`${head}${extra} · เผยแพร่แล้ว`}</>;
  return <>{`${head}${extra} · ${s.blockers.length ? 'เผยแพร่ได้เมื่อครบ' : 'พร้อมเผยแพร่'}`}</>;
}

function TrChips({ tr }: { tr: AdminCardSummary['translation'] }) {
  const chip = (bg: string): CSSProperties => ({ padding: '2px 6px', borderRadius: 6, background: bg });
  return (
    <span style={{ display: 'inline-flex', gap: 4, fontFamily: "Prompt, 'Noto Sans SC', sans-serif", fontSize: 12 }}>
      <span style={chip('#E4EFE3')} title="ภาษาไทย (ต้นฉบับ)">
        TH
      </span>
      <span style={chip(trBg(tr.en))} title={`EN · ${TR_TITLE[tr.en]}`}>
        EN
      </span>
      <span style={chip(trBg(tr.zh))} title={`中文 · ${TR_TITLE[tr.zh]}`} lang="zh-Hans">
        中
      </span>
    </span>
  );
}

function StationRow({ r, on, onSelect }: { r: AdminSeasonStation; on: boolean; onSelect: () => void }) {
  const [kind, kindBg] = CHANGE_LABEL[r.plant_change];
  const t = r.template;
  const st = t ? REVIEW_LABEL[t.review_status] : null;
  return (
    <tr onClick={onSelect} aria-selected={on} style={{ borderBottom: `1px solid ${C.rowLine}`, background: on ? '#F7F2E6' : '#FFFFFF', cursor: 'pointer' }}>
      <td style={{ padding: '9px 6px', fontWeight: 600, lineHeight: '16px' }}>
        <button type="button" onClick={onSelect} aria-label={`เลือกสถานี ${r.station_id}`} style={{ border: 0, padding: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer' }}>
          {r.station_id}
        </button>
      </td>
      <td>{gameName(r.game)}</td>
      <td>
        <span style={{ fontSize: 12.5, borderRadius: 999, padding: '3px 8px', background: kindBg }}>{kind}</span>
      </td>
      <td>
        {t && r.plant ? (
          <Link to={`/admin/cards/${t.id}`} style={{ color: C.ink, textDecoration: 'underline' }} onClick={(e) => e.stopPropagation()}>
            {r.plant.name_th}
            {r.plant_is_new ? ' (ใหม่)' : ''}
          </Link>
        ) : (
          <span style={{ color: C.muted }}>ยังไม่เลือก</span>
        )}
      </td>
      <td>{t ? <TrChips tr={t.translation} /> : null}</td>
      <td>{st ? <span style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 12.5, color: st[1] }}>{st[0]}</span> : null}</td>
    </tr>
  );
}

const KIND_FILTER: (CardKind | '')[] = ['', 'explorer', 'knowledge', 'heritage', 'secret'];
const REVIEW_FILTER: (ReviewStatus | '')[] = ['', 'draft', 'review', 'returned', 'approved'];

/** Cards of the season that are not at a station (explorer, knowledge, heritage of signs, secret). */
function OtherCards({ seasonId, total }: { seasonId: number; total: number }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<CardKind | ''>('');
  const [review, setReview] = useState<ReviewStatus | ''>('');
  const [tr, setTr] = useState<'' | 'pending' | 'done' | 'checked'>('');
  const list = useCardTemplates({ season: seasonId, station: 0, kind: kind || undefined, review: review || undefined, translation: tr || undefined }, open);
  const sel: CSSProperties = { height: 34, borderRadius: 8, border: `1.5px solid ${C.field}`, background: '#FFFFFF', color: C.ink, fontSize: 13.5, padding: '0 8px' };
  return (
    <details onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)} style={{ marginTop: 8 }} data-visual-mask>
      <summary style={{ cursor: 'pointer', fontFamily: HEAD, fontSize: 13.5, color: C.green, lineHeight: '24px' }}>การ์ดอื่นของฤดูกาล ({Math.max(0, total - 10)} ใบ · สำรวจ ความรู้ เฉลิมพระเกียรติ ลับ)</summary>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '10px 0' }}>
        <select aria-label="ประเภทการ์ด" value={kind} onChange={(e) => setKind(e.target.value as CardKind | '')} style={sel}>
          {KIND_FILTER.map((k) => (
            <option key={k} value={k}>
              {k ? KIND_TH[k] : 'ทุกประเภท'}
            </option>
          ))}
        </select>
        <select aria-label="สถานะตรวจ" value={review} onChange={(e) => setReview(e.target.value as ReviewStatus | '')} style={sel}>
          {REVIEW_FILTER.map((k) => (
            <option key={k} value={k}>
              {k ? REVIEW_LABEL[k][0] : 'ทุกสถานะตรวจ'}
            </option>
          ))}
        </select>
        <select aria-label="สถานะคำแปล" value={tr} onChange={(e) => setTr(e.target.value as typeof tr)} style={sel}>
          <option value="">ทุกสถานะคำแปล</option>
          <option value="pending">ยังแปลไม่ครบ</option>
          <option value="done">แปลครบ รอตรวจ</option>
          <option value="checked">ตรวจคำแปลแล้ว</option>
        </select>
      </div>
      {list.isError ? <ErrorLine error={list.error} /> : null}
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
        <tbody>
          {(list.data ?? []).map((t) => (
            <tr key={t.id} style={{ borderBottom: `1px solid ${C.rowLine}` }}>
              <td style={{ padding: '8px 6px', fontWeight: 600, width: 70 }}>{t.card_no}</td>
              <td>
                <Link to={`/admin/cards/${t.id}`} style={{ color: C.ink, textDecoration: 'underline' }}>
                  {t.plant_name_th}
                </Link>
              </td>
              <td style={{ color: C.muted }}>{KIND_TH[t.kind]}</td>
              <td>
                <TrChips tr={t.translation} />
              </td>
              <td>
                <span style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 12.5, color: REVIEW_LABEL[t.review_status][1] }}>{REVIEW_LABEL[t.review_status][0]}</span>
              </td>
            </tr>
          ))}
          {list.data && !list.data.length ? (
            <tr>
              <td style={{ padding: '8px 6px', color: C.muted }}>ไม่มีการ์ดตามตัวกรองนี้</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </details>
  );
}

const field: CSSProperties = { height: 42, borderRadius: 8, border: `1px solid ${C.field}`, padding: '0 10px', fontSize: 14, color: C.ink, background: '#FFFFFF', boxSizing: 'border-box', width: '100%', fontFamily: 'inherit' };
const label: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, lineHeight: '22px' };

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
        <h2 style={h2}>
          แก้ไข: สถานี {row.station_id} · {row.plant?.name_th}
        </h2>
        {season.status === 'draft' && row.plant_change !== 'fixed' ? (
          <button type="button" onClick={onPlant} style={linkBtn} aria-haspopup="dialog">
            เปลี่ยนพืช
          </button>
        ) : null}
      </div>
      {q.isError ? <ErrorLine error={q.error} /> : null}
      {t ? <QuickForm key={`${t.id}:${t.updated_at}`} t={t} onDone={onDone} onError={onError} /> : q.isPending ? <span style={{ color: C.muted }}>กำลังโหลด…</span> : null}
    </>
  );
}

function QuickForm({ t, onDone, onError }: { t: AdminCardTemplate; onDone: (t: string) => void; onError: (t: string) => void }) {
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
        patch: { plant: { name_th: name.trim(), scientific: sci.trim(), status_iucn: status.trim() || null, element: element || null }, content: { th: { front_fact: fact.trim() } } },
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
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        <label style={label}>
          ชื่อไทย
          <input value={name} disabled={locked} onChange={(e) => setName(e.target.value)} style={field} />
        </label>
        <label style={label}>
          ชื่อวิทยาศาสตร์
          <input value={sci} disabled={locked} onChange={(e) => setSci(e.target.value)} style={{ ...field, fontStyle: 'italic' }} />
        </label>
        <label style={label}>
          สถานภาพ
          <input value={status} disabled={locked} onChange={(e) => setStatus(e.target.value)} style={field} />
        </label>
        <label style={label}>
          ธาตุ
          <select value={element} disabled={locked} onChange={(e) => setElement(e.target.value as Element | '')} style={{ ...field, appearance: 'none' }}>
            <option value="">ไม่ใช้ดวล</option>
            {(Object.keys(ELEMENT_TH) as Element[]).map((k) => (
              <option key={k} value={k}>
                {ELEMENT_TH[k]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label style={label}>
        ข้อเท็จจริงหน้าการ์ด (ไม่เกิน 60 ตัวอักษร)
        <textarea
          rows={2}
          value={fact}
          disabled={locked}
          onChange={(e) => setFact(e.target.value)}
          style={{ height: 50, boxSizing: 'border-box', borderRadius: 8, border: `1px solid ${C.field}`, padding: '8px 10px', fontSize: 14, lineHeight: '21px', resize: 'vertical', color: C.ink, fontFamily: 'inherit' }}
        />
      </label>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13.5 }}>
        <span style={{ fontFamily: HEAD, fontWeight: 600, lineHeight: '21px' }}>{t.station ? `ภาพที่เกมสถานี ${t.station.id} ต้องใช้` : 'ภาพที่ต้องใช้'}</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <NeedChip label="ภาพวาดการ์ด" ok={!!t.art_url} />
          {needs.map((n) => (
            <NeedChip key={n.slots[0]} label={needLabel(n)[0]} ok={needFilled(n, t.game_assets.slots)} />
          ))}
          {t.station && !needs.length ? <span style={{ borderRadius: 8, padding: '6px 10px', background: '#F3EFE6', color: C.muted }}>{gameName(t.station.game)} · ภาพในตัวเกม</span> : null}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ width: 240, height: 336 }}>{ready ? <PlantCard {...preview} width={240} effects={false} /> : null}</div>
        <div style={{ flex: '1 1 120px', fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
          ตัวอย่างการ์ดระดับบานสะพรั่ง ATK สลับตามระดับได้ตอนแสดงผลจริง
          <br />
          <br />
          <b style={{ color: C.ink }}>ผู้ตรวจ:</b> {t.review.botanist_reviewer ?? 'รอนักพฤกษศาสตร์'}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          disabled={busy || locked}
          onClick={async () => {
            if (await save()) onDone('บันทึกร่างแล้ว');
          }}
          style={{ height: 44, padding: '0 16px', borderRadius: 10, border: `1.5px solid ${C.field}`, background: '#FFFFFF', fontFamily: HEAD, fontWeight: 600, fontSize: 14, color: C.ink }}
        >
          บันทึกร่าง
        </button>
        <button
          type="button"
          disabled={busy || locked || t.review_status === 'approved'}
          onClick={async () => {
            if (!(await save())) return;
            review.mutate({ id: t.id, action: 'submit' }, { onSuccess: () => onDone('ส่งให้นักพฤกษศาสตร์ตรวจแล้ว'), onError: (e) => onError(cardErrorText(e)) });
          }}
          style={{ height: 44, padding: '0 16px', borderRadius: 10, border: 'none', background: C.green, fontFamily: HEAD, fontWeight: 600, fontSize: 14, color: '#FFFFFF' }}
        >
          ส่งให้นักพฤกษศาสตร์ตรวจ
        </button>
      </div>
    </>
  );
}

function NeedChip({ label: l, ok }: { label: string; ok: boolean }) {
  return <span style={{ borderRadius: 8, padding: '6px 10px', lineHeight: '21px', background: ok ? '#E4EFE3' : '#FBE9E4', color: ok ? undefined : '#A63E2A' }}>{ok ? `${l} ✓` : `${l} ยังไม่มี`}</span>;
}
