// AdminCardEdit (/admin/cards/:id) · design: handoff/design/screens/AdminCardEdit.dc.html (docs/02, docs/08, GDD v0.3 §8).
// One card template: data shared by every language (scientific name, family, IUCN/CITES, element), the texts per
// language (tabs ไทย / English / 中文 with "ครบ ✓" or "ขาด n ช่อง": plant name, place, front fact ≤ 60, back of the
// card, bonus question, 3 station facts, the host mascot's line), the pictures the station's games read (upload per
// slot, items of folkswipe / fb_planthome, spot-the-difference points; pictures drawn by the graphics team are listed),
// a live card preview (language of the tab, front/back, tier) and the review (botanist + translation reviewer, note,
// approve / send back: admin only). ?tab=en|zh opens a language tab.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import type { AdminCardContent, AdminCardPatch, AdminCardTemplate, AdminGameItem, Element, GameAssetNeed, GameId, Lang, StaffMe, Tier } from '@bcq/shared';
import { CONTENT_FIELDS, FRONT_FACT_MAX, STUDIO_ASSET_GAMES, countMissing, textLength } from '@bcq/shared';
import { PlantCard } from '@/components/PlantCard';
import { cardArt } from '@/assets/manifest';
import { useCardImage, useCardTemplate, useMarkTranslation, usePatchCard, useRemoveCardImage, useReviewCard } from '@/api/adminCards';
import { useReviewBadge } from '@/api/adminFinance';
import { AdminShell, ErrorLine, RequireStaff, useSessionExpired } from '../_shared/AdminShell';
import { Toast, useToast } from '../_shared/Toast';
import { C, HEAD, SANS, btnOutline, btnPrimary, field } from '../_shared/ui';
import {
  CATEGORY_TH,
  ELEMENT_BG,
  ELEMENT_TH,
  LANG_TAB,
  MASCOT_TH,
  REVIEW_PILL,
  STUDIO_LABEL,
  TIER_TH,
  cardErrorText,
  distinctNeeds,
  gameName,
  needLabel,
  parseStatus,
  previewProps,
  statusText,
  useLocaleReady,
} from '../AdminCards/cardUi';

const LANGS: Lang[] = ['th', 'en', 'zh'];
const TIERS: Tier[] = ['seedling', 'common', 'rare', 'epic', 'legend'];

const sectionStyle: CSSProperties = { background: '#FFFFFF', borderRadius: 16, padding: '18px 20px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 14 };
const h2: CSSProperties = { margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 18, lineHeight: '28px' };
const labelStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontFamily: HEAD, fontWeight: 500, fontSize: 13.5, lineHeight: '22.5px', color: C.label };
const input: CSSProperties = { ...field, fontFamily: SANS };
const area: CSSProperties = { ...input, height: 66, minHeight: 64, padding: '10px 12px', lineHeight: 1.5, resize: 'vertical' };
const grid = (min: number, gap = 12): CSSProperties => ({ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`, gap });
const note: CSSProperties = { margin: 0, fontSize: 13.5, color: C.muted, lineHeight: 1.5 };

export default function AdminCardEdit() {
  return (
    <AdminShell active="cards" title="แก้ไขการ์ด" reviewCount={useReviewBadge()}>
      <RequireStaff>{(me) => <Editor me={me} />}</RequireStaff>
    </AdminShell>
  );
}

function Editor({ me }: { me: StaffMe }) {
  const { id } = useParams();
  const q = useCardTemplate(Number(id));
  useSessionExpired(q.error);
  if (q.isError)
    return (
      <>
        <Link to="/admin/cards" style={{ fontFamily: HEAD, fontSize: 14 }}>
          ‹ การ์ดและฤดูกาล
        </Link>
        <ErrorLine error={cardErrorText(q.error)} />
      </>
    );
  if (!q.data) return <span style={{ color: C.muted }}>กำลังโหลด…</span>;
  return <Form key={q.data.id} t={q.data} me={me} />;
}

// ── the editor state ──────────────────────────────────────────────────────────────────────────────────────────

interface Draft {
  sci: string;
  family: string;
  status: string;
  element: Element | '';
  names: Record<Lang, string>;
  places: Record<Lang, string>;
  content: Record<Lang, AdminCardContent>;
  /** shown with the right answer first */
  quiz: Record<Lang, { q: string; choices: string[] }>;
  facts: Record<Lang, string[]>;
  lines: Record<Lang, string>;
  items: AdminGameItem[];
  spots: { x: number; y: number }[];
  botanist: string;
  trReviewer: string;
  note: string;
}

const per = <T,>(f: (l: Lang) => T) => ({ th: f('th'), en: f('en'), zh: f('zh') }) as Record<Lang, T>;

function parseSpots(v: string | undefined): { x: number; y: number }[] {
  try {
    const a = JSON.parse(v ?? '[]');
    return Array.isArray(a) ? a.filter((p) => p && typeof p.x === 'number' && typeof p.y === 'number') : [];
  } catch {
    return [];
  }
}

function fromTemplate(t: AdminCardTemplate): Draft {
  const qz = t.quiz;
  const n = Math.max(2, qz?.th.choices.length ?? 0);
  const order = qz ? [qz.answer, ...Array.from({ length: n }, (_, i) => i).filter((i) => i !== qz.answer)] : [0, 1];
  return {
    sci: t.plant.scientific,
    family: t.plant.family ?? '',
    status: statusText(t.plant),
    element: t.plant.element ?? '',
    names: per((l) => t.plant[`name_${l}`] ?? ''),
    places: per((l) => t.plant[`location_${l}`] ?? ''),
    content: structuredClone(t.content),
    quiz: per((l) => ({ q: qz?.[l].q ?? '', choices: order.map((i) => qz?.[l].choices[i] ?? '') })),
    facts: per((l) => [0, 1, 2].map((i) => t.station_facts[l][i] ?? '')),
    lines: per((l) => t.mascot_lines[l].join('\n')),
    items: structuredClone(t.game_assets.items),
    spots: parseSpots(t.game_assets.slots.spotdiff_spots),
    botanist: t.review.botanist_reviewer ?? '',
    trReviewer: t.review.translation_reviewer ?? '',
    note: t.review.note ?? '',
  };
}

function quizOut(d: Draft) {
  const all = LANGS.flatMap((l) => [d.quiz[l].q, ...d.quiz[l].choices]).map((s) => s.trim());
  if (all.every((s) => !s)) return null;
  return { ...per((l) => ({ q: d.quiz[l].q.trim(), choices: d.quiz[l].choices.map((c) => c.trim()) })), answer: 0 };
}

function toPatch(d: Draft, t: AdminCardTemplate, initial: Draft): AdminCardPatch {
  const st = parseStatus(d.status);
  const p: AdminCardPatch = {
    plant: {
      scientific: d.sci.trim(),
      family: d.family.trim() || null,
      status_iucn: st.status_iucn,
      cites: st.cites,
      element: d.element || null,
      name_th: d.names.th.trim(),
      name_en: d.names.en.trim() || null,
      name_zh: d.names.zh.trim() || null,
      location_th: d.places.th.trim() || null,
      location_en: d.places.en.trim() || null,
      location_zh: d.places.zh.trim() || null,
    },
    content: per((l) => Object.fromEntries(CONTENT_FIELDS.map((f) => [f, d.content[l][f].trim()])) as unknown as AdminCardContent),
    botanist_reviewer: d.botanist.trim() || null,
    translation_reviewer: d.trReviewer.trim() || null,
    review_note: d.note.trim() || null,
  };
  if (JSON.stringify(d.quiz) !== JSON.stringify(initial.quiz)) p.quiz = quizOut(d);
  if (t.station) {
    p.station_facts = per((l) => d.facts[l].map((x) => x.trim()));
    p.mascot_lines = per((l) => d.lines[l].split('\n').map((x) => x.trim()).filter(Boolean));
  }
  const ga: NonNullable<AdminCardPatch['game_assets']> = {};
  if (Object.keys(t.item_categories).length && JSON.stringify(d.items) !== JSON.stringify(initial.items)) ga.items = d.items.map((it) => ({ ...it, label: per((l) => it.label[l].trim()) }));
  if (JSON.stringify(d.spots) !== JSON.stringify(initial.spots)) ga.slots = { spotdiff_spots: d.spots.length ? JSON.stringify(d.spots) : null };
  if (ga.items || ga.slots) p.game_assets = ga;
  return p;
}

function missingOf(d: Draft, t: AdminCardTemplate) {
  return countMissing({
    kind: t.kind,
    station: !!t.station,
    names: d.names,
    places: d.places,
    content: d.content,
    quiz: { ...d.quiz, answer: 0 },
    facts: d.facts,
    lines: per((l) => d.lines[l].split('\n').filter((x) => x.trim())),
  });
}

// ── page ──────────────────────────────────────────────────────────────────────────────────────────────────────

function Form({ t, me }: { t: AdminCardTemplate; me: StaffMe }) {
  const [sp] = useSearchParams();
  const tab0 = sp.get('tab');
  const [tab, setTab] = useState<Lang>(tab0 === 'en' || tab0 === 'zh' ? tab0 : 'th');
  const [initial, setInitial] = useState(() => fromTemplate(t));
  const [d, setD] = useState(initial);
  const [toast, showToast, clearToast] = useToast();
  const patch = usePatchCard();
  const review = useReviewCard();
  const mark = useMarkTranslation();
  const dirty = JSON.stringify(d) !== JSON.stringify(initial);
  const locked = t.locked.content;
  const isAdmin = me.role === 'admin';
  const missing = useMemo(() => missingOf(d, t), [d, t]);
  const busy = patch.isPending || review.isPending || mark.isPending;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const setLang = <K extends 'names' | 'places' | 'lines'>(k: K, l: Lang, v: string) => setD((x) => ({ ...x, [k]: { ...x[k], [l]: v } }));

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const frontTooLong = LANGS.find((l) => textLength(d.content[l].front_fact.trim()) > FRONT_FACT_MAX && d.content[l].front_fact !== initial.content[l].front_fact);

  /** PATCH the form; true when saved (or nothing to save) */
  async function save(quiet = false): Promise<boolean> {
    if (!dirty) return true;
    if (frontTooLong) {
      setTab(frontTooLong);
      showToast('err', `ข้อความหน้าการ์ด${LANG_TAB[frontTooLong].label}ยาวเกิน ${FRONT_FACT_MAX} ตัวอักษร`);
      return false;
    }
    if (!d.sci.trim() || !d.names.th.trim()) {
      showToast('err', 'ต้องมีชื่อไทยและชื่อวิทยาศาสตร์');
      return false;
    }
    try {
      const next = await patch.mutateAsync({ id: t.id, patch: toPatch(d, t, initial) });
      const fresh = fromTemplate(next);
      setInitial(fresh);
      setD(fresh);
      if (!quiet) showToast('ok', t.review_status === 'approved' && next.review_status !== 'approved' ? 'บันทึกแล้ว · การ์ดต้องอนุมัติใหม่' : 'บันทึกร่างแล้ว');
      return true;
    } catch (e) {
      showToast('err', cardErrorText(e));
      return false;
    }
  }
  async function act(a: 'submit' | 'approve' | 'return') {
    if (a === 'return' && !d.note.trim()) return showToast('err', 'ใส่ความเห็นก่อนส่งกลับแก้');
    if (a === 'approve' && !d.botanist.trim()) return showToast('err', 'ใส่ชื่อผู้ตรวจทางพฤกษศาสตร์ก่อนอนุมัติ');
    if (!(await save(true))) return;
    try {
      const next = await review.mutateAsync(
        a === 'submit'
          ? { id: t.id, action: 'submit' }
          : a === 'approve'
            ? { id: t.id, action: 'approve', body: { botanist_reviewer: d.botanist.trim(), translation_reviewer: d.trReviewer.trim() || null, note: d.note.trim() || null } }
            : { id: t.id, action: 'return', note: d.note.trim() },
      );
      const fresh = fromTemplate(next);
      setInitial(fresh);
      setD(fresh);
      showToast('ok', a === 'submit' ? 'ส่งให้ผู้ตรวจแล้ว' : a === 'approve' ? 'อนุมัติแล้ว' : 'ส่งกลับแก้แล้ว');
    } catch (e) {
      showToast('err', cardErrorText(e));
    }
  }

  const title = t.station ? `สถานี ${t.station.id} · ${t.plant.name_th}` : `${t.card_no} · ${t.plant.name_th}`;
  const [pill, pillBg] = REVIEW_PILL[t.review_status];

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <Link to="/admin/cards" style={{ fontFamily: HEAD, fontSize: 14, lineHeight: '21px', color: C.green }}>
            ‹ การ์ดและฤดูกาล
          </Link>
          <h1 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 26, lineHeight: '39px' }}>{title}</h1>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <span style={{ height: 32, padding: '0 12px', borderRadius: 999, background: pillBg, display: 'inline-flex', alignItems: 'center', fontFamily: HEAD, fontSize: 13 }}>
            {dirty ? `${pill} · ยังไม่บันทึก` : pill}
          </span>
          <button type="button" disabled={busy || locked} onClick={() => void save()} style={btnOutline}>
            บันทึกร่าง
          </button>
          <button type="button" disabled={busy || locked || t.review_status === 'approved'} onClick={() => void act('submit')} style={btnPrimary}>
            ส่งให้ผู้ตรวจ
          </button>
        </div>
      </div>
      {locked ? <p style={{ ...note, color: C.danger }}>ฤดูกาลนี้จบแล้ว การ์ดอ่านอย่างเดียว</p> : null}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
        <div style={{ flex: '3 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
            <section style={sectionStyle} aria-labelledby="sec-common">
              <h2 id="sec-common" style={h2}>
                ข้อมูลที่ใช้ร่วมทุกภาษา
              </h2>
              <div style={grid(220)}>
                <label style={labelStyle}>
                  ชื่อวิทยาศาสตร์
                  <input value={d.sci} onChange={(e) => set('sci', e.target.value)} style={input} />
                </label>
                <label style={labelStyle}>
                  วงศ์
                  <input value={d.family} onChange={(e) => set('family', e.target.value)} style={input} />
                </label>
                <label style={labelStyle}>
                  สถานภาพ IUCN / CITES
                  <input value={d.status} placeholder="เช่น EN · CITES II" onChange={(e) => set('status', e.target.value)} style={input} />
                </label>
                <div style={labelStyle}>
                  <span>ธาตุ</span>
                  <span role="group" aria-label="ธาตุ" style={{ display: 'flex', gap: 6 }}>
                    {(Object.keys(ELEMENT_TH) as Element[]).map((k) => {
                      const on = d.element === k;
                      return (
                        <button
                          key={k}
                          type="button"
                          aria-pressed={on}
                          onClick={() => set('element', on ? '' : k)}
                          style={{
                            height: 42,
                            padding: on ? '0 16px' : '0 14px',
                            borderRadius: 10,
                            border: on ? 'none' : `1.5px solid ${C.ink}`,
                            background: on ? ELEMENT_BG[k] : '#FFFFFF',
                            fontFamily: HEAD,
                            fontWeight: 600,
                            fontSize: 14,
                            color: on ? C.cream : C.ink,
                          }}
                        >
                          {ELEMENT_TH[k]}
                        </button>
                      );
                    })}
                  </span>
                </div>
              </div>
            </section>

            <section style={sectionStyle} aria-labelledby="sec-lang">
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <h2 id="sec-lang" style={h2}>
                  เนื้อหาตามภาษา
                </h2>
                <div role="tablist" aria-label="ภาษาเนื้อหา" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {LANGS.map((l) => {
                    const on = tab === l;
                    const n = missing[l];
                    const checked = l !== 'th' && t.translation[l] === 'checked' && n === 0;
                    return (
                      <button
                        key={l}
                        type="button"
                        role="tab"
                        id={`tab-${l}`}
                        aria-selected={on}
                        aria-controls="lang-panel"
                        lang={LANG_TAB[l].tag}
                        onClick={() => setTab(l)}
                        style={{
                          height: 40,
                          padding: '0 14px',
                          borderRadius: 10,
                          border: `1.5px solid ${on ? C.ink : C.field}`,
                          background: on ? C.ink : '#FFFFFF',
                          fontFamily: HEAD,
                          fontWeight: 600,
                          fontSize: 14,
                          color: on ? C.cream : C.ink,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        {LANG_TAB[l].label}
                        <span lang="th" style={{ fontFamily: SANS, fontWeight: 600, fontSize: 12, padding: '2px 8px', borderRadius: 999, background: n ? '#F7E6B8' : '#E4EFE3', color: C.ink }}>
                          {n ? `ขาด ${n} ช่อง` : checked ? 'ตรวจแล้ว ✓' : 'ครบ ✓'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <LangPanel d={d} t={t} tab={tab} setD={setD} setLang={setLang} initial={initial} />
              <p style={note}>
                ช่องที่ยังไม่แปล ผู้เล่นจะเห็นภาษาสำรองแทน (ตั้งได้ในตั้งค่าเกม) · ข้อความหน้าการ์ดยาวไม่เกิน {FRONT_FACT_MAX} ตัวอักษรทุกภาษา
                {tab !== 'th' && missing[tab] === 0 && !dirty ? (
                  <>
                    {' · '}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        mark.mutate(
                          { id: t.id, body: { lang: tab, checked: t.translation[tab] !== 'checked', reviewer: d.trReviewer.trim() || null } },
                          {
                            onSuccess: () => showToast('ok', 'บันทึกสถานะคำแปลแล้ว'),
                            onError: (e) => showToast('err', cardErrorText(e)),
                          },
                        )
                      }
                      style={{ border: 0, padding: 0, background: 'none', color: C.green, fontFamily: HEAD, fontSize: 13.5, textDecoration: 'underline' }}
                    >
                      {t.translation[tab] === 'checked' ? `ยกเลิก "ตรวจคำแปล${LANG_TAB[tab].label}แล้ว"` : `ตรวจคำแปล${LANG_TAB[tab].label}แล้ว (ใส่ชื่อผู้ตรวจคำแปลด้านขวา)`}
                    </button>
                  </>
                ) : null}
              </p>
            </section>
          </fieldset>

          <Pictures t={t} d={d} setD={setD} locked={locked} toast={showToast} />
        </div>

        <aside style={{ flex: '1 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <Preview t={t} d={d} tab={tab} />
          <section style={{ ...sectionStyle, gap: 12 }} aria-labelledby="sec-review">
            <h2 id="sec-review" style={h2}>
              การตรวจ
            </h2>
            <datalist id="reviewers">{[t.review.botanist_reviewer, t.review.translation_reviewer].filter(Boolean).map((n) => <option key={n} value={n!} />)}</datalist>
            <label style={labelStyle}>
              ผู้ตรวจทางพฤกษศาสตร์
              <input value={d.botanist} list="reviewers" placeholder="เลือกผู้ตรวจ" disabled={locked} onChange={(e) => set('botanist', e.target.value)} style={input} />
            </label>
            <label style={labelStyle}>
              ผู้ตรวจคำแปล EN / 中文
              <input value={d.trReviewer} list="reviewers" placeholder="เลือกผู้ตรวจ" disabled={locked} onChange={(e) => set('trReviewer', e.target.value)} style={input} />
            </label>
            <label style={labelStyle}>
              ความเห็น
              <textarea rows={2} value={d.note} placeholder="ยังไม่มี" disabled={locked} onChange={(e) => set('note', e.target.value)} style={area} />
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                disabled={!isAdmin || busy || locked || t.review_status === 'approved'}
                title={isAdmin ? undefined : 'อนุมัติได้เฉพาะผู้ดูแลระบบ'}
                onClick={() => void act('approve')}
                style={{ ...btnPrimary, flex: 1, justifyContent: 'center', background: C.green }}
              >
                อนุมัติ
              </button>
              <button
                type="button"
                disabled={!isAdmin || busy || locked}
                title={isAdmin ? undefined : 'ส่งกลับแก้ได้เฉพาะผู้ดูแลระบบ'}
                onClick={() => void act('return')}
                style={{ ...btnOutline, flex: 1, borderColor: C.issue, color: C.issue }}
              >
                ส่งกลับแก้
              </button>
            </div>
            <p style={{ ...note, fontSize: 13 }}>
              {t.review.approved_at
                ? `อนุมัติแล้ว ${new Date(t.review.approved_at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })} · โดย ${t.review.approved_by ?? '–'} · ผู้ตรวจ ${t.review.botanist_reviewer ?? '–'}`
                : 'ยังไม่อนุมัติ = เผยแพร่ไม่ได้ · บันทึกชื่อผู้อนุมัติและวันที่'}
              {!isAdmin ? ' · อนุมัติ/ส่งกลับได้เฉพาะผู้ดูแลระบบ' : ''}
            </p>
          </section>
        </aside>
      </div>
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}

function LangPanel({
  d,
  t,
  tab,
  setD,
  setLang,
  initial,
}: {
  d: Draft;
  t: AdminCardTemplate;
  tab: Lang;
  setD: (f: (x: Draft) => Draft) => void;
  setLang: (k: 'names' | 'places' | 'lines', l: Lang, v: string) => void;
  initial: Draft;
}) {
  const miss = tab === 'th' ? 'ยังไม่ได้กรอก' : 'ยังไม่ได้แปล';
  const font = tab === 'zh' ? "Sarabun, 'Noto Sans SC', sans-serif" : SANS;
  const inp = { ...input, fontFamily: font };
  const ar = { ...area, fontFamily: font };
  const setC = (f: keyof AdminCardContent, v: string) => setD((x) => ({ ...x, content: { ...x.content, [tab]: { ...x.content[tab], [f]: v } } }));
  const setQ = (i: number | 'q', v: string) =>
    setD((x) => {
      const qz = structuredClone(x.quiz);
      if (i === 'q') qz[tab].q = v;
      else for (const l of LANGS) qz[l].choices[i] = l === tab ? v : (qz[l].choices[i] ?? '');
      return { ...x, quiz: qz };
    });
  const setF = (i: number, v: string) => setD((x) => ({ ...x, facts: { ...x.facts, [tab]: x.facts[tab].map((f, j) => (j === i ? v : f)) } }));
  const front = d.content[tab].front_fact;
  const frontLen = textLength(front.trim());
  const tooLong = frontLen > FRONT_FACT_MAX && front !== initial.content[tab].front_fact;
  const mascot = MASCOT_TH[t.host_mascot ?? 'pruk'];
  return (
    <div role="tabpanel" id="lang-panel" aria-labelledby={`tab-${tab}`} lang={LANG_TAB[tab].tag} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={grid(220)}>
        <label style={labelStyle}>
          ชื่อพืช
          <input value={d.names[tab]} placeholder={miss} onChange={(e) => setLang('names', tab, e.target.value)} style={inp} />
        </label>
        <label style={labelStyle}>
          จุดที่พบในสวน
          <input value={d.places[tab]} placeholder={miss} onChange={(e) => setLang('places', tab, e.target.value)} style={inp} />
        </label>
      </div>
      <label style={labelStyle}>
        หน้าการ์ด (1–2 บรรทัด)
        <textarea rows={2} value={front} placeholder={miss} aria-invalid={tooLong || undefined} onChange={(e) => setC('front_fact', e.target.value)} style={{ ...ar, borderColor: tooLong ? C.issue : C.field }} />
        {tooLong ? (
          <span role="alert" style={{ fontFamily: SANS, color: C.danger, fontSize: 13 }}>
            {frontLen}/{FRONT_FACT_MAX} ตัวอักษร · ยาวเกิน
          </span>
        ) : null}
      </label>
      <div style={grid(220)}>
        <label style={labelStyle}>
          ลักษณะ
          <textarea rows={2} value={d.content[tab].traits} placeholder={miss} onChange={(e) => setC('traits', e.target.value)} style={ar} />
        </label>
        <label style={labelStyle}>
          ความสำคัญ
          <textarea rows={2} value={d.content[tab].significance} placeholder={miss} onChange={(e) => setC('significance', e.target.value)} style={ar} />
        </label>
        <label style={labelStyle}>
          รู้หรือไม่?
          <textarea rows={2} value={d.content[tab].did_you_know} placeholder={miss} onChange={(e) => setC('did_you_know', e.target.value)} style={ar} />
        </label>
      </div>
      {t.kind !== 'secret' ? (
        <>
          <label style={labelStyle}>
            คำถามโบนัส
            <input value={d.quiz[tab].q} placeholder={miss} onChange={(e) => setQ('q', e.target.value)} style={inp} />
          </label>
          <div style={grid(200, 8)}>
            {d.quiz[tab].choices.map((c, i) => (
              <label key={i} style={labelStyle}>
                {i === 0 ? 'ตัวเลือกที่ถูก ✓' : `ตัวเลือก ${i + 1}`}
                <input value={c} placeholder={miss} onChange={(e) => setQ(i, e.target.value)} style={inp} />
              </label>
            ))}
          </div>
        </>
      ) : null}
      {t.station ? (
        <>
          <div style={grid(220)}>
            {[0, 1, 2].map((i) => (
              <label key={i} style={labelStyle}>
                ข้อเท็จจริงหน้าสถานี {i + 1}
                <input value={d.facts[tab][i]} placeholder={miss} onChange={(e) => setF(i, e.target.value)} style={inp} />
              </label>
            ))}
          </div>
          <label style={labelStyle}>
            บทพูด{mascot}ตอนแนะนำ
            <textarea rows={2} value={d.lines[tab]} placeholder={miss} onChange={(e) => setLang('lines', tab, e.target.value)} style={ar} />
          </label>
        </>
      ) : null}
    </div>
  );
}

// ── preview ───────────────────────────────────────────────────────────────────────────────────────────────────

function Preview({ t, d, tab }: { t: AdminCardTemplate; d: Draft; tab: Lang }) {
  const [tier, setTier] = useState<Tier>('rare');
  const [side, setSide] = useState<'front' | 'back'>('front');
  const ready = useLocaleReady(tab);
  const props = previewProps(t, { names: d.names, places: d.places, content: d.content, sci: d.sci, status: parseStatus(d.status), element: d.element || null }, tab, tier);
  const small: CSSProperties = { height: 28, borderRadius: 8, border: `1.5px solid ${C.field}`, background: '#FFFFFF', color: C.ink, fontFamily: HEAD, fontSize: 13, padding: '0 8px' };
  return (
    <section style={{ ...sectionStyle, gap: 12, alignItems: 'center' }} aria-labelledby="sec-preview">
      <h2 id="sec-preview" style={{ ...h2, alignSelf: 'flex-start' }}>
        ตัวอย่างการ์ด · {LANG_TAB[tab].label}
      </h2>
      <div style={{ width: 240, height: 336 }}>{ready ? <PlantCard {...props} side={side} width={240} /> : null}</div>
      <span style={{ display: 'flex', gap: 6, marginTop: -6 }}>
        {t.kind !== 'heritage' && t.kind !== 'knowledge' && t.kind !== 'secret' ? (
          <select aria-label="ระดับของตัวอย่าง" title="ATK ตัวอย่าง · ของจริงมาจากผลเกม" value={tier} onChange={(e) => setTier(e.target.value as Tier)} style={small}>
            {TIERS.map((x) => (
              <option key={x} value={x}>
                {TIER_TH[x]}
              </option>
            ))}
          </select>
        ) : null}
        <button type="button" aria-pressed={side === 'back'} onClick={() => setSide((s) => (s === 'front' ? 'back' : 'front'))} style={small}>
          {side === 'front' ? 'ดูหลังการ์ด' : 'ดูหน้าการ์ด'}
        </button>
      </span>
    </section>
  );
}

// ── pictures ──────────────────────────────────────────────────────────────────────────────────────────────────

const ACCEPT = 'image/png,image/jpeg,image/webp';
const dashed: CSSProperties = {
  border: '1.5px dashed #9DB39F',
  borderRadius: 12,
  height: 178,
  background: '#FFFFFF',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  fontFamily: HEAD,
  fontSize: 14,
  color: C.green,
  textAlign: 'center',
  padding: '0 10px',
  boxSizing: 'border-box',
};
const sub: CSSProperties = { fontFamily: SANS, fontSize: 12.5, color: C.muted };

/** Hidden file input + the element that opens it. */
function FilePick({ label, disabled, onFile, children, style }: { label: string; disabled?: boolean; onFile: (f: File) => void; children: ReactNode; style: CSSProperties }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" aria-label={label} disabled={disabled} onClick={() => ref.current?.click()} style={style}>
        {children}
      </button>
      <input
        ref={ref}
        type="file"
        accept={ACCEPT}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onFile(f);
        }}
      />
    </>
  );
}

function Pictures({
  t,
  d,
  setD,
  locked,
  toast,
}: {
  t: AdminCardTemplate;
  d: Draft;
  setD: (f: (x: Draft) => Draft) => void;
  locked: boolean;
  toast: (k: 'ok' | 'err', s: string) => void;
}) {
  const up = useCardImage();
  const rm = useRemoveCardImage();
  const [size, setSize] = useState<[number, number] | null>(null);
  const busy = up.isPending || rm.isPending;
  const where = (g: GameId) => (t.station && g === t.station.game ? `เกมสถานี ${t.station.id} ต้องใช้` : gameName(g));

  function upload(slot: string, f: File, done?: (url: string) => void) {
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return toast('err', 'ใช้ไฟล์ JPEG, PNG หรือ WebP');
    up.mutate(
      { id: t.id, slot, file: f },
      { onSuccess: (r) => (done ? done(r.url) : toast('ok', 'อัปโหลดภาพแล้ว')), onError: (e) => toast('err', cardErrorText(e)) },
    );
  }

  const needs = distinctNeeds(t.needs);
  const studio = t.games.filter((g) => (STUDIO_ASSET_GAMES as readonly GameId[]).includes(g) && STUDIO_LABEL[g]);
  const cats = Object.entries(t.item_categories) as [GameId, readonly string[]][];

  return (
    <section style={sectionStyle} aria-labelledby="sec-pics">
      <h2 id="sec-pics" style={h2}>
        ภาพ
      </h2>
      <div style={grid(200)}>
        {t.art_url ? (
          <div style={{ border: `1.5px solid ${C.field}`, borderRadius: 12, overflow: 'hidden' }}>
            <FilePick label="เปลี่ยนภาพวาดการ์ด" disabled={locked || busy} onFile={(f) => upload('art', f)} style={{ display: 'block', width: '100%', padding: 0, border: 0, background: 'none', cursor: 'pointer' }}>
              <img
                src={cardArt(t.art_url)}
                alt={`ภาพวาดการ์ด${t.plant.name_th}`}
                onLoad={(e) => setSize([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])}
                style={{ width: '100%', height: 140, objectFit: 'cover', display: 'block' }}
              />
            </FilePick>
            <div style={{ padding: '8px 10px', fontSize: 13.5, lineHeight: '22px' }}>
              ภาพวาดการ์ด
              {size ? (size[0] === 1024 && size[1] === 1024 ? ' · 1024×1024 ✓' : ` · ${size[0]}×${size[1]} (ควรเป็น 1024×1024)`) : ''} · ห้ามมีตัวอักษรในภาพ
            </div>
          </div>
        ) : (
          <FilePick label="อัปโหลดภาพวาดการ์ด" disabled={locked || busy} onFile={(f) => upload('art', f)} style={dashed}>
            + ภาพวาดการ์ด<span style={sub}>1024×1024 · ห้ามมีตัวอักษรในภาพ</span>
          </FilePick>
        )}
        {needs.map((n) =>
          n.kind === 'points' ? (
            <SpotPicker key={n.key} t={t} spots={d.spots} onChange={(spots) => setD((x) => ({ ...x, spots }))} disabled={locked} />
          ) : (
            <SlotCell key={n.slots[0]} n={n} t={t} where={where(n.game)} busy={busy} locked={locked} onFile={(f) => upload(n.slots[0], f)} onRemove={(slot) => rm.mutate({ id: t.id, slot }, { onError: (e) => toast('err', cardErrorText(e)) })} />
          ),
        )}
        {studio.map((g) => (
          <div key={g} style={{ ...dashed, cursor: 'default' }}>
            {STUDIO_LABEL[g]}
            <span style={sub}>{t.station && g === t.station.game ? `เกมสถานี ${t.station.id} · ทีมกราฟิกทำในตัวเกม` : `${gameName(g)} · ทีมกราฟิกทำในตัวเกม`}</span>
          </div>
        ))}
      </div>
      {cats.length ? <ItemsEditor items={d.items} cats={cats} locked={locked} busy={busy} setItems={(items) => setD((x) => ({ ...x, items }))} upload={(f, done) => upload('item', f, done)} /> : null}
    </section>
  );
}

function SlotCell({ n, t, where, busy, locked, onFile, onRemove }: { n: GameAssetNeed; t: AdminCardTemplate; where: string; busy: boolean; locked: boolean; onFile: (f: File) => void; onRemove: (slot: string) => void }) {
  const [label, hint] = needLabel(n);
  const slot = n.slots.find((s) => t.game_assets.slots[s]);
  if (!slot)
    return (
      <FilePick label={`อัปโหลด${label}`} disabled={locked || busy} onFile={onFile} style={dashed}>
        + {label}
        <span style={sub}>
          {where}
          {hint ? ` · ${hint}` : ''}
        </span>
      </FilePick>
    );
  return (
    <div style={{ border: `1.5px solid ${C.field}`, borderRadius: 12, overflow: 'hidden' }}>
      <FilePick label={`เปลี่ยน${label}`} disabled={locked || busy} onFile={onFile} style={{ display: 'block', width: '100%', padding: 0, border: 0, background: '#F3EFE6', cursor: 'pointer' }}>
        <img src={t.game_assets.slots[slot]} alt={label} style={{ width: '100%', height: 140, objectFit: 'contain', display: 'block' }} />
      </FilePick>
      <div style={{ padding: '8px 10px', fontSize: 13.5, lineHeight: '22px', display: 'flex', justifyContent: 'space-between', gap: 6 }}>
        <span>{label} ✓</span>
        <button type="button" disabled={locked || busy} onClick={() => onRemove(slot)} style={{ border: 0, padding: 0, background: 'none', color: C.danger, fontSize: 13 }}>
          ลบ
        </button>
      </div>
    </div>
  );
}

/** fb_spotdiff: tap the edited picture to mark a difference, tap a mark to remove it (saved with บันทึกร่าง). */
function SpotPicker({ t, spots, onChange, disabled }: { t: AdminCardTemplate; spots: { x: number; y: number }[]; onChange: (s: { x: number; y: number }[]) => void; disabled: boolean }) {
  const src = t.game_assets.slots.spotdiff_edited ?? t.game_assets.slots.spotdiff_original;
  if (!src)
    return (
      <div style={{ ...dashed, cursor: 'default' }}>
        จับผิดภาพ · จุดที่ต่าง<span style={sub}>อัปโหลดภาพต้นฉบับและภาพที่แก้แล้วก่อน</span>
      </div>
    );
  return (
    <div style={{ border: `1.5px solid ${C.field}`, borderRadius: 12, overflow: 'hidden' }}>
      <div
        role="button"
        tabIndex={-1}
        aria-label="แตะภาพเพื่อวางจุดที่ต่าง"
        onClick={(e) => {
          if (disabled || spots.length >= 12) return;
          const r = e.currentTarget.getBoundingClientRect();
          onChange([...spots, { x: Math.round(((e.clientX - r.left) / r.width) * 1000) / 1000, y: Math.round(((e.clientY - r.top) / r.height) * 1000) / 1000 }]);
        }}
        style={{ position: 'relative', cursor: 'crosshair' }}
      >
        <img src={src} alt="ภาพที่แก้แล้ว" style={{ width: '100%', display: 'block' }} />
        {spots.map((p, i) => (
          <button
            key={i}
            type="button"
            aria-label={`ลบจุดที่ ${i + 1}`}
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              onChange(spots.filter((_, j) => j !== i));
            }}
            style={{ position: 'absolute', left: `${p.x * 100}%`, top: `${p.y * 100}%`, transform: 'translate(-50%, -50%)', width: 26, height: 26, borderRadius: '50%', border: '3px solid #C8553D', background: 'rgba(255,255,255,0.5)', padding: 0, fontSize: 11, fontWeight: 700 }}
          >
            {i + 1}
          </button>
        ))}
      </div>
      <div style={{ padding: '8px 10px', fontSize: 13.5, lineHeight: '22px' }}>จุดที่ต่าง {spots.length} จุด · แตะภาพเพื่อเพิ่ม แตะจุดเพื่อลบ</div>
    </div>
  );
}

/** game_assets.items: parts of the plant for folkswipe (folk-use category) / fb_planthome (habitat). */
function ItemsEditor({
  items,
  cats,
  locked,
  busy,
  setItems,
  upload,
}: {
  items: AdminGameItem[];
  cats: [GameId, readonly string[]][];
  locked: boolean;
  busy: boolean;
  setItems: (i: AdminGameItem[]) => void;
  upload: (f: File, done: (url: string) => void) => void;
}) {
  const first = cats[0][1][0];
  const upd = (i: number, p: Partial<AdminGameItem>) => setItems(items.map((it, j) => (j === i ? { ...it, ...p } : it)));
  const small: CSSProperties = { ...input, height: 38, fontSize: 14 };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h3 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 15 }}>รายการในเกม ({cats.map(([g]) => gameName(g)).join(' · ')})</h3>
      <p style={{ ...note, fontSize: 13 }}>แต่ละเกมใช้เฉพาะรายการในหมวดของตัวเอง · ไม่มีภาพ = ใช้ภาพวาดการ์ด · บันทึกด้วยปุ่ม &quot;บันทึกร่าง&quot;</p>
      {items.map((it, i) => (
        <div key={it.id} style={{ display: 'grid', gridTemplateColumns: '64px repeat(3, minmax(0, 1fr)) 150px auto', gap: 8, alignItems: 'end' }}>
          <FilePick
            label={`ภาพของ ${it.label.th || `รายการ ${i + 1}`}`}
            disabled={locked || busy}
            onFile={(f) => upload(f, (url) => upd(i, { image: url }))}
            style={{ width: 64, height: 64, borderRadius: 10, border: `1.5px dashed #9DB39F`, background: '#FFFFFF', padding: 0, overflow: 'hidden', color: C.green, fontSize: 12 }}
          >
            {it.image ? <img src={it.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : '+ ภาพ'}
          </FilePick>
          {LANGS.map((l) => (
            <label key={l} style={{ ...labelStyle, fontSize: 12.5 }}>
              ชื่อ {LANG_TAB[l].label}
              <input
                value={it.label[l]}
                lang={LANG_TAB[l].tag}
                disabled={locked}
                onChange={(e) => upd(i, { label: { ...it.label, [l]: e.target.value } })}
                style={small}
              />
            </label>
          ))}
          <label style={{ ...labelStyle, fontSize: 12.5 }}>
            หมวด
            <select value={it.category} disabled={locked} onChange={(e) => upd(i, { category: e.target.value })} style={small}>
              {cats.map(([g, list]) => (
                <optgroup key={g} label={gameName(g)}>
                  {list.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_TH[c] ?? c}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <button type="button" disabled={locked} onClick={() => setItems(items.filter((_, j) => j !== i))} style={{ ...btnOutline, height: 38, borderColor: C.issue, color: C.issue }} aria-label={`ลบรายการ ${it.label.th}`}>
            ลบ
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={locked || items.length >= 30}
        onClick={() => setItems([...items, { id: `item-${Date.now().toString(36)}`, label: { th: '', en: '', zh: '' }, image: null, category: first }])}
        style={{ ...btnOutline, alignSelf: 'flex-start', borderStyle: 'dashed', color: C.green, borderColor: '#9DB39F' }}
      >
        + เพิ่มรายการ
      </button>
    </div>
  );
}
