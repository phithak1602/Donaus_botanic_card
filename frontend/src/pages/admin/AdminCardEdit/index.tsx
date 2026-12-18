// AdminCardEdit (/admin/cards/:id), design: handoff/design/screens/AdminCardEdit.dc.html (docs/02, docs/08, GDD v0.3 §8).
// One card template: data shared by every language (scientific name, family, IUCN/CITES, element), the texts per
// language (tabs ไทย / English / 中文 with "ครบ ✓" or "ขาด n ช่อง": plant name, place, front fact ≤ 60, back of the
// card, bonus question, 3 station facts, the host mascot's line), the pictures the station's games read (upload per
// slot, items of folkswipe / fb_planthome, spot-the-difference points; pictures drawn by the graphics team are listed),
// a live card preview (language of the tab, front/back, tier) and the review (botanist + translation reviewer, note,
// approve / send back: admin only). ?tab=en|zh opens a language tab.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import type {
  AdminCardContent,
  AdminCardPatch,
  AdminCardTemplate,
  AdminGameItem,
  Element,
  GameAssetNeed,
  GameId,
  Lang,
  StaffMe,
  Tier,
} from '@bcq/shared';
import { CONTENT_FIELDS, FRONT_FACT_MAX, STUDIO_ASSET_GAMES, countMissing, textLength } from '@bcq/shared';
import { PlantCard } from '@/components/PlantCard';
import { cardArt } from '@/assets/manifest';
import {
  useCardImage,
  useCardTemplate,
  useMarkTranslation,
  usePatchCard,
  useRemoveCardImage,
  useReviewCard,
} from '@/api/adminCards';
import { useReviewBadge } from '@/api/adminFinance';
import { AdminShell, ErrorLine, RequireStaff, useSessionExpired } from '../_shared/AdminShell';
import { Toast, useToast } from '../_shared/Toast';
import Choice from '../_shared/Choice';
import { C, NUM, RADIUS, SANS, T, W } from '../_shared/ui';
import {
  Button,
  Card,
  Field,
  PageHeader,
  Pill,
  Skeleton,
  SkeletonRows,
  inputStyle,
  labelTextStyle,
} from '../_shared/kit';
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

const area: CSSProperties = { ...inputStyle, height: 84, minHeight: 84, padding: '10px 12px', resize: 'vertical' };
const grid = (min: number, gap = 12): CSSProperties => ({
  display: 'grid',
  gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`,
  gap,
});
const note: CSSProperties = { margin: 0, fontSize: T.sm, color: C.muted, lineHeight: 1.6 };
const backLink: CSSProperties = { alignSelf: 'flex-start', fontSize: T.sm, lineHeight: 1.6, color: C.green };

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
        <Link to="/admin/cards" style={backLink}>
          ‹ การ์ดและฤดูกาล
        </Link>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <ErrorLine error={cardErrorText(q.error)} />
          <Button size="sm" busy={q.isFetching} onClick={() => void q.refetch()}>
            ลองโหลดอีกครั้ง
          </Button>
        </div>
      </>
    );
  if (!q.data) return <EditorSkeleton />;
  return <Form key={q.data.id} t={q.data} me={me} />;
}

function EditorSkeleton() {
  return (
    <div role="status" aria-label="กำลังโหลดการ์ด" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Skeleton width={140} height={20} />
        <Skeleton width={320} height={36} />
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
        <Card title="ข้อมูลที่ใช้ร่วมทุกภาษา" style={{ flex: '3 1 560px' }}>
          <SkeletonRows rows={8} height={42} />
        </Card>
        <Card title="ตัวอย่างการ์ด" style={{ flex: '1 1 300px' }}>
          <Skeleton width={240} height={336} radius={RADIUS.md} style={{ alignSelf: 'center' }} />
        </Card>
      </div>
    </div>
  );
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
    content: per(
      (l) => Object.fromEntries(CONTENT_FIELDS.map((f) => [f, d.content[l][f].trim()])) as unknown as AdminCardContent,
    ),
    botanist_reviewer: d.botanist.trim() || null,
    translation_reviewer: d.trReviewer.trim() || null,
    review_note: d.note.trim() || null,
  };
  if (JSON.stringify(d.quiz) !== JSON.stringify(initial.quiz)) p.quiz = quizOut(d);
  if (t.station) {
    p.station_facts = per((l) => d.facts[l].map((x) => x.trim()));
    p.mascot_lines = per((l) =>
      d.lines[l]
        .split('\n')
        .map((x) => x.trim())
        .filter(Boolean),
    );
  }
  const ga: NonNullable<AdminCardPatch['game_assets']> = {};
  if (Object.keys(t.item_categories).length && JSON.stringify(d.items) !== JSON.stringify(initial.items))
    ga.items = d.items.map((it) => ({ ...it, label: per((l) => it.label[l].trim()) }));
  if (JSON.stringify(d.spots) !== JSON.stringify(initial.spots))
    ga.slots = { spotdiff_spots: d.spots.length ? JSON.stringify(d.spots) : null };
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
  const setLang = <K extends 'names' | 'places' | 'lines'>(k: K, l: Lang, v: string) =>
    setD((x) => ({ ...x, [k]: { ...x[k], [l]: v } }));

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const frontTooLong = LANGS.find(
    (l) =>
      textLength(d.content[l].front_fact.trim()) > FRONT_FACT_MAX &&
      d.content[l].front_fact !== initial.content[l].front_fact,
  );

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
      if (!quiet)
        showToast(
          'ok',
          t.review_status === 'approved' && next.review_status !== 'approved' ? 'บันทึกแล้ว การ์ดต้องอนุมัติใหม่' : 'บันทึกร่างแล้ว',
        );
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
            ? {
                id: t.id,
                action: 'approve',
                body: {
                  botanist_reviewer: d.botanist.trim(),
                  translation_reviewer: d.trReviewer.trim() || null,
                  note: d.note.trim() || null,
                },
              }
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

  const title = t.station ? `สถานี ${t.station.id} ${t.plant.name_th}` : `${t.card_no} ${t.plant.name_th}`;
  const [pill, pillTone] = REVIEW_PILL[t.review_status];
  const canMark = tab !== 'th' && missing[tab] === 0 && !dirty;

  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <Link to="/admin/cards" style={backLink}>
          ‹ การ์ดและฤดูกาล
        </Link>
        <PageHeader
          title={title}
          actions={
            <>
              <span style={{ minWidth: 170, display: 'inline-flex', justifyContent: 'flex-end' }}>
                <Pill tone={pillTone}>{dirty ? `${pill} ยังไม่บันทึก` : pill}</Pill>
              </span>
              <Button busy={busy} disabled={locked} onClick={() => void save()}>
                บันทึกร่าง
              </Button>
              <Button
                variant="primary"
                busy={busy}
                disabled={locked || t.review_status === 'approved'}
                onClick={() => void act('submit')}
              >
                ส่งให้ผู้ตรวจ
              </Button>
            </>
          }
        />
      </div>
      {locked ? <p style={{ ...note, color: C.danger, fontWeight: W.strong }}>ฤดูกาลนี้จบแล้ว การ์ดอ่านอย่างเดียว</p> : null}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
        <div style={{ flex: '3 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <fieldset
            disabled={locked}
            style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}
          >
            <Card title="ข้อมูลที่ใช้ร่วมทุกภาษา">
              <div style={grid(220)}>
                <Field label="ชื่อวิทยาศาสตร์">
                  <input value={d.sci} onChange={(e) => set('sci', e.target.value)} style={inputStyle} />
                </Field>
                <Field label="วงศ์">
                  <input value={d.family} onChange={(e) => set('family', e.target.value)} style={inputStyle} />
                </Field>
                <Field label="สถานภาพ IUCN / CITES">
                  <input
                    value={d.status}
                    placeholder="เช่น EN CITES II"
                    onChange={(e) => set('status', e.target.value)}
                    style={inputStyle}
                  />
                </Field>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                  <span style={labelTextStyle}>ธาตุ</span>
                  <span role="group" aria-label="ธาตุ" style={{ display: 'flex', gap: 6 }}>
                    {(Object.keys(ELEMENT_TH) as Element[]).map((k) => {
                      const on = d.element === k;
                      return (
                        <Button
                          key={k}
                          aria-pressed={on}
                          onClick={() => set('element', on ? '' : k)}
                          style={
                            on ? { background: ELEMENT_BG[k], borderColor: 'transparent', color: C.white } : undefined
                          }
                        >
                          {ELEMENT_TH[k]}
                        </Button>
                      );
                    })}
                  </span>
                </div>
              </div>
            </Card>

            <Card
              title="เนื้อหาตามภาษา"
              actions={
                <div role="tablist" aria-label="ภาษาเนื้อหา" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {LANGS.map((l) => {
                    const on = tab === l;
                    const n = missing[l];
                    const checked = l !== 'th' && t.translation[l] === 'checked' && n === 0;
                    return (
                      <Button
                        key={l}
                        variant={on ? 'primary' : 'secondary'}
                        role="tab"
                        id={`tab-${l}`}
                        aria-selected={on}
                        aria-controls="lang-panel"
                        lang={LANG_TAB[l].tag}
                        onClick={() => setTab(l)}
                        style={{ gap: 8 }}
                      >
                        {LANG_TAB[l].label}
                        <span lang="th">
                          <Pill tone={n ? 'neutral' : 'ok'} style={{ height: 22, padding: '0 8px' }}>
                            {n ? `ขาด ${n} ช่อง` : checked ? 'ตรวจแล้ว' : 'ครบ'}
                          </Pill>
                        </span>
                      </Button>
                    );
                  })}
                </div>
              }
            >
              <LangPanel d={d} t={t} tab={tab} setD={setD} setLang={setLang} initial={initial} />
              <p style={note}>
                ช่องที่ยังไม่แปล ผู้เล่นจะเห็นภาษาสำรองแทน (ตั้งได้ในหน้าตั้งค่าระบบ) ข้อความหน้าการ์ดยาวไม่เกิน {FRONT_FACT_MAX}{' '}
                ตัวอักษรทุกภาษา
              </p>
              <div style={{ minHeight: 34, display: 'flex', alignItems: 'center' }}>
                {canMark ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    busy={busy}
                    onClick={() =>
                      mark.mutate(
                        {
                          id: t.id,
                          body: {
                            lang: tab,
                            checked: t.translation[tab] !== 'checked',
                            reviewer: d.trReviewer.trim() || null,
                          },
                        },
                        {
                          onSuccess: () => showToast('ok', 'บันทึกสถานะคำแปลแล้ว'),
                          onError: (e) => showToast('err', cardErrorText(e)),
                        },
                      )
                    }
                    style={{ padding: 0, textDecoration: 'underline' }}
                  >
                    {t.translation[tab] === 'checked'
                      ? `ยกเลิก "ตรวจคำแปล${LANG_TAB[tab].label}แล้ว"`
                      : `ตรวจคำแปล${LANG_TAB[tab].label}แล้ว (ใส่ชื่อผู้ตรวจคำแปลด้านขวา)`}
                  </Button>
                ) : null}
              </div>
            </Card>
          </fieldset>

          <Pictures t={t} d={d} setD={setD} locked={locked} toast={showToast} />
        </div>

        <aside style={{ flex: '1 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <Preview t={t} d={d} tab={tab} />
          <Card title="การตรวจ">
            <datalist id="reviewers">
              {[t.review.botanist_reviewer, t.review.translation_reviewer].filter(Boolean).map((n) => (
                <option key={n} value={n!} />
              ))}
            </datalist>
            <Field label="ผู้ตรวจทางพฤกษศาสตร์">
              <input
                value={d.botanist}
                list="reviewers"
                placeholder="เลือกผู้ตรวจ"
                disabled={locked}
                onChange={(e) => set('botanist', e.target.value)}
                style={inputStyle}
              />
            </Field>
            <Field label="ผู้ตรวจคำแปล EN / 中文">
              <input
                value={d.trReviewer}
                list="reviewers"
                placeholder="เลือกผู้ตรวจ"
                disabled={locked}
                onChange={(e) => set('trReviewer', e.target.value)}
                style={inputStyle}
              />
            </Field>
            <Field label="ความเห็น">
              <textarea
                rows={2}
                value={d.note}
                placeholder="ยังไม่มี"
                disabled={locked}
                onChange={(e) => set('note', e.target.value)}
                style={area}
              />
            </Field>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button
                variant="accent"
                busy={busy}
                disabled={!isAdmin || locked || t.review_status === 'approved'}
                onClick={() => void act('approve')}
                style={{ flex: 1 }}
              >
                อนุมัติ
              </Button>
              <Button
                busy={busy}
                disabled={!isAdmin || locked}
                onClick={() => void act('return')}
                style={{ flex: 1, borderColor: C.danger, color: C.danger }}
              >
                ส่งกลับแก้
              </Button>
            </div>
            <p style={{ ...note, fontSize: T.xs }}>
              {t.review.approved_at
                ? `อนุมัติแล้ว ${new Date(t.review.approved_at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })} โดย ${t.review.approved_by ?? '–'} ผู้ตรวจ ${t.review.botanist_reviewer ?? '–'}`
                : 'ยังไม่อนุมัติ = เผยแพร่ไม่ได้ บันทึกชื่อผู้อนุมัติและวันที่'}
              {!isAdmin ? ' อนุมัติ/ส่งกลับได้เฉพาะผู้ดูแลระบบ' : ''}
            </p>
          </Card>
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
  const setC = (f: keyof AdminCardContent, v: string) =>
    setD((x) => ({ ...x, content: { ...x.content, [tab]: { ...x.content[tab], [f]: v } } }));
  const setQ = (i: number | 'q', v: string) =>
    setD((x) => {
      const qz = structuredClone(x.quiz);
      if (i === 'q') qz[tab].q = v;
      else for (const l of LANGS) qz[l].choices[i] = l === tab ? v : (qz[l].choices[i] ?? '');
      return { ...x, quiz: qz };
    });
  const setF = (i: number, v: string) =>
    setD((x) => ({ ...x, facts: { ...x.facts, [tab]: x.facts[tab].map((f, j) => (j === i ? v : f)) } }));
  const front = d.content[tab].front_fact;
  const frontLen = textLength(front.trim());
  const tooLong = frontLen > FRONT_FACT_MAX && front !== initial.content[tab].front_fact;
  const mascot = MASCOT_TH[t.host_mascot ?? 'pruk'];
  return (
    <div
      role="tabpanel"
      id="lang-panel"
      aria-labelledby={`tab-${tab}`}
      lang={LANG_TAB[tab].tag}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <div style={grid(220)}>
        <Field label="ชื่อพืช">
          <input
            value={d.names[tab]}
            placeholder={miss}
            onChange={(e) => setLang('names', tab, e.target.value)}
            style={inputStyle}
          />
        </Field>
        <Field label="จุดที่พบในสวน">
          <input
            value={d.places[tab]}
            placeholder={miss}
            onChange={(e) => setLang('places', tab, e.target.value)}
            style={inputStyle}
          />
        </Field>
      </div>
      <Field
        label="หน้าการ์ด (1–2 บรรทัด)"
        reserveError
        error={tooLong ? `${frontLen}/${FRONT_FACT_MAX} ตัวอักษร ยาวเกิน` : undefined}
      >
        <textarea
          rows={2}
          value={front}
          placeholder={miss}
          aria-invalid={tooLong || undefined}
          onChange={(e) => setC('front_fact', e.target.value)}
          style={{ ...area, borderColor: tooLong ? C.danger : C.field }}
        />
      </Field>
      <div style={grid(220)}>
        <Field label="ลักษณะ">
          <textarea
            rows={2}
            value={d.content[tab].traits}
            placeholder={miss}
            onChange={(e) => setC('traits', e.target.value)}
            style={area}
          />
        </Field>
        <Field label="ความสำคัญ">
          <textarea
            rows={2}
            value={d.content[tab].significance}
            placeholder={miss}
            onChange={(e) => setC('significance', e.target.value)}
            style={area}
          />
        </Field>
        <Field label="รู้หรือไม่?">
          <textarea
            rows={2}
            value={d.content[tab].did_you_know}
            placeholder={miss}
            onChange={(e) => setC('did_you_know', e.target.value)}
            style={area}
          />
        </Field>
      </div>
      {t.kind !== 'secret' ? (
        <>
          <Field label="คำถามโบนัส">
            <input
              value={d.quiz[tab].q}
              placeholder={miss}
              onChange={(e) => setQ('q', e.target.value)}
              style={inputStyle}
            />
          </Field>
          <div style={grid(200, 8)}>
            {d.quiz[tab].choices.map((c, i) => (
              <Field key={i} label={i === 0 ? 'ตัวเลือกที่ถูก' : `ตัวเลือก ${i + 1}`}>
                <input value={c} placeholder={miss} onChange={(e) => setQ(i, e.target.value)} style={inputStyle} />
              </Field>
            ))}
          </div>
        </>
      ) : null}
      {t.station ? (
        <>
          <div style={grid(220)}>
            {[0, 1, 2].map((i) => (
              <Field key={i} label={`ข้อเท็จจริงหน้าสถานี ${i + 1}`}>
                <input
                  value={d.facts[tab][i]}
                  placeholder={miss}
                  onChange={(e) => setF(i, e.target.value)}
                  style={inputStyle}
                />
              </Field>
            ))}
          </div>
          <Field label={`บทพูด${mascot}ตอนแนะนำ`}>
            <textarea
              rows={2}
              value={d.lines[tab]}
              placeholder={miss}
              onChange={(e) => setLang('lines', tab, e.target.value)}
              style={area}
            />
          </Field>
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
  const props = previewProps(
    t,
    {
      names: d.names,
      places: d.places,
      content: d.content,
      sci: d.sci,
      status: parseStatus(d.status),
      element: d.element || null,
    },
    tab,
    tier,
  );
  const small: CSSProperties = {
    ...inputStyle,
    height: 34,
    fontSize: T.xs,
    padding: '0 10px',
    borderRadius: RADIUS.sm,
    width: 'auto',
  };
  return (
    <Card title={`ตัวอย่างการ์ด ${LANG_TAB[tab].label}`}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
        <div style={{ width: 240, height: 336 }}>
          {ready ? (
            <PlantCard {...props} side={side} width={240} />
          ) : (
            <Skeleton width={240} height={336} radius={RADIUS.md} />
          )}
        </div>
        <span style={{ display: 'flex', gap: 6 }}>
          {t.kind !== 'heritage' && t.kind !== 'knowledge' && t.kind !== 'secret' ? (
            <Choice<Tier>
              label="ระดับของตัวอย่าง"
              title="ATK ตัวอย่าง ของจริงมาจากผลเกม"
              value={tier}
              onChange={setTier}
              style={small}
              options={TIERS.map((x) => ({ value: x, label: TIER_TH[x] }))}
            />
          ) : null}
          <Button
            size="sm"
            aria-pressed={side === 'back'}
            onClick={() => setSide((s) => (s === 'front' ? 'back' : 'front'))}
            style={{ minWidth: 104 }}
          >
            {side === 'front' ? 'ดูหลังการ์ด' : 'ดูหน้าการ์ด'}
          </Button>
        </span>
      </div>
    </Card>
  );
}

// ── pictures ──────────────────────────────────────────────────────────────────────────────────────────────────

const ACCEPT = 'image/png,image/jpeg,image/webp';
const dashed: CSSProperties = {
  border: `1px solid ${C.field}`,
  borderRadius: RADIUS.md,
  height: 178,
  background: C.subtle,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  fontSize: T.sm,
  lineHeight: 1.6,
  color: C.label,
  textAlign: 'center',
  padding: '0 10px',
  boxSizing: 'border-box',
  cursor: 'pointer',
};
const sub: CSSProperties = { fontFamily: SANS, fontSize: T.xs, lineHeight: 1.6, color: C.muted };
const info: CSSProperties = {
  height: 178,
  padding: '0 4px',
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
  gap: 6,
  fontSize: T.sm,
  lineHeight: 1.6,
  color: C.label,
  boxSizing: 'border-box',
};
const tile: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 };
const tilePick: CSSProperties = {
  display: 'block',
  width: '100%',
  padding: 0,
  border: 0,
  borderRadius: RADIUS.md,
  overflow: 'hidden',
  cursor: 'pointer',
};
const caption: CSSProperties = { fontSize: T.sm, lineHeight: 1.6 };

/** Hidden file input + the element that opens it. */
function FilePick({
  label,
  disabled,
  onFile,
  children,
  style,
}: {
  label: string;
  disabled?: boolean;
  onFile: (f: File) => void;
  children: ReactNode;
  style: CSSProperties;
}) {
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
      {
        onSuccess: (r) => (done ? done(r.url) : toast('ok', 'อัปโหลดภาพแล้ว')),
        onError: (e) => toast('err', cardErrorText(e)),
      },
    );
  }

  const needs = distinctNeeds(t.needs);
  const studio = t.games.filter((g) => (STUDIO_ASSET_GAMES as readonly GameId[]).includes(g) && STUDIO_LABEL[g]);
  const cats = Object.entries(t.item_categories) as [GameId, readonly string[]][];

  return (
    <Card title="ภาพ">
      <div style={grid(200)}>
        {t.art_url ? (
          <div style={tile}>
            <FilePick
              label="เปลี่ยนภาพวาดการ์ด"
              disabled={locked || busy}
              onFile={(f) => upload('art', f)}
              style={{ ...tilePick, background: 'none' }}
            >
              <img
                src={cardArt(t.art_url)}
                alt={`ภาพวาดการ์ด${t.plant.name_th}`}
                onLoad={(e) => setSize([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])}
                style={{ width: '100%', height: 140, objectFit: 'cover', display: 'block' }}
              />
            </FilePick>
            <div style={caption}>
              ภาพวาดการ์ด
              {size
                ? size[0] === 1024 && size[1] === 1024
                  ? ' 1024×1024 ขนาดถูกต้อง'
                  : ` ${size[0]}×${size[1]} (ควรเป็น 1024×1024)`
                : ''}{' '}
              ห้ามมีตัวอักษรในภาพ
            </div>
          </div>
        ) : (
          <FilePick label="อัปโหลดภาพวาดการ์ด" disabled={locked || busy} onFile={(f) => upload('art', f)} style={dashed}>
            + ภาพวาดการ์ด<span style={sub}>1024×1024 ห้ามมีตัวอักษรในภาพ</span>
          </FilePick>
        )}
        {needs.map((n) =>
          n.kind === 'points' ? (
            <SpotPicker
              key={n.key}
              t={t}
              spots={d.spots}
              onChange={(spots) => setD((x) => ({ ...x, spots }))}
              disabled={locked}
            />
          ) : (
            <SlotCell
              key={n.slots[0]}
              n={n}
              t={t}
              where={where(n.game)}
              busy={busy}
              locked={locked}
              onFile={(f) => upload(n.slots[0], f)}
              onRemove={(slot) => rm.mutate({ id: t.id, slot }, { onError: (e) => toast('err', cardErrorText(e)) })}
            />
          ),
        )}
        {studio.map((g) => (
          <div key={g} style={info}>
            {STUDIO_LABEL[g]}
            <span style={sub}>
              {t.station && g === t.station.game
                ? `เกมสถานี ${t.station.id} ทีมกราฟิกทำในตัวเกม`
                : `${gameName(g)} ทีมกราฟิกทำในตัวเกม`}
            </span>
          </div>
        ))}
      </div>
      {cats.length ? (
        <ItemsEditor
          items={d.items}
          cats={cats}
          locked={locked}
          busy={busy}
          setItems={(items) => setD((x) => ({ ...x, items }))}
          upload={(f, done) => upload('item', f, done)}
        />
      ) : null}
    </Card>
  );
}

function SlotCell({
  n,
  t,
  where,
  busy,
  locked,
  onFile,
  onRemove,
}: {
  n: GameAssetNeed;
  t: AdminCardTemplate;
  where: string;
  busy: boolean;
  locked: boolean;
  onFile: (f: File) => void;
  onRemove: (slot: string) => void;
}) {
  const [label, hint] = needLabel(n);
  const slot = n.slots.find((s) => t.game_assets.slots[s]);
  if (!slot)
    return (
      <FilePick label={`อัปโหลด${label}`} disabled={locked || busy} onFile={onFile} style={dashed}>
        + {label}
        <span style={sub}>
          {where}
          {hint ? ` ${hint}` : ''}
        </span>
      </FilePick>
    );
  return (
    <div style={tile}>
      <FilePick
        label={`เปลี่ยน${label}`}
        disabled={locked || busy}
        onFile={onFile}
        style={{ ...tilePick, background: C.bg }}
      >
        <img
          src={t.game_assets.slots[slot]}
          alt={label}
          style={{ width: '100%', height: 140, objectFit: 'contain', display: 'block' }}
        />
      </FilePick>
      <div style={{ ...caption, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
        <span>{label} อัปโหลดแล้ว</span>
        <Button
          variant="ghost"
          size="sm"
          disabled={locked || busy}
          onClick={() => onRemove(slot)}
          style={{ color: C.danger, padding: '0 4px' }}
        >
          ลบ
        </Button>
      </div>
    </div>
  );
}

/** fb_spotdiff: tap the edited picture to mark a difference, tap a mark to remove it (saved with บันทึกร่าง). */
function SpotPicker({
  t,
  spots,
  onChange,
  disabled,
}: {
  t: AdminCardTemplate;
  spots: { x: number; y: number }[];
  onChange: (s: { x: number; y: number }[]) => void;
  disabled: boolean;
}) {
  const src = t.game_assets.slots.spotdiff_edited ?? t.game_assets.slots.spotdiff_original;
  if (!src)
    return (
      <div style={info}>
        จับผิดภาพ จุดที่ต่าง<span style={sub}>อัปโหลดภาพต้นฉบับและภาพที่แก้แล้วก่อน</span>
      </div>
    );
  return (
    <div style={tile}>
      <div
        role="button"
        tabIndex={-1}
        aria-label="แตะภาพเพื่อวางจุดที่ต่าง"
        onClick={(e) => {
          if (disabled || spots.length >= 12) return;
          const r = e.currentTarget.getBoundingClientRect();
          onChange([
            ...spots,
            {
              x: Math.round(((e.clientX - r.left) / r.width) * 1000) / 1000,
              y: Math.round(((e.clientY - r.top) / r.height) * 1000) / 1000,
            },
          ]);
        }}
        style={{ position: 'relative', cursor: 'crosshair', borderRadius: RADIUS.md, overflow: 'hidden' }}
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
            style={{
              position: 'absolute',
              left: `${p.x * 100}%`,
              top: `${p.y * 100}%`,
              transform: 'translate(-50%, -50%)',
              width: 26,
              height: 26,
              borderRadius: '50%',
              border: `3px solid ${C.issue}`,
              background: 'rgba(255,255,255,0.5)',
              padding: 0,
              fontSize: T.xs,
              fontWeight: W.strong,
              lineHeight: 1,
              ...NUM,
            }}
          >
            {i + 1}
          </button>
        ))}
      </div>
      <div style={{ ...caption, ...NUM }}>จุดที่ต่าง {spots.length} จุด แตะภาพเพื่อเพิ่ม แตะจุดเพื่อลบ</div>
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
  const upd = (i: number, p: Partial<AdminGameItem>) =>
    setItems(items.map((it, j) => (j === i ? { ...it, ...p } : it)));
  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: `1px solid ${C.rowLine}`, paddingTop: 14 }}
    >
      <h3 style={{ margin: 0, fontWeight: W.strong, fontSize: T.md, lineHeight: 1.6 }}>
        รายการในเกม ({cats.map(([g]) => gameName(g)).join(', ')})
      </h3>
      <p style={{ ...note, fontSize: T.xs }}>
        แต่ละเกมใช้เฉพาะรายการในหมวดของตัวเอง ไม่มีภาพ = ใช้ภาพวาดการ์ด บันทึกด้วยปุ่ม &quot;บันทึกร่าง&quot;
      </p>
      {items.map((it, i) => (
        <div
          key={it.id}
          style={{
            display: 'grid',
            gridTemplateColumns: '64px repeat(3, minmax(0, 1fr)) 150px auto',
            gap: 8,
            alignItems: 'end',
          }}
        >
          <FilePick
            label={`ภาพของ ${it.label.th || `รายการ ${i + 1}`}`}
            disabled={locked || busy}
            onFile={(f) => upload(f, (url) => upd(i, { image: url }))}
            style={{ ...dashed, width: 64, height: 64, padding: 0, overflow: 'hidden', fontSize: T.xs, gap: 0 }}
          >
            {it.image ? (
              <img src={it.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              '+ ภาพ'
            )}
          </FilePick>
          {LANGS.map((l) => (
            <Field key={l} label={`ชื่อ ${LANG_TAB[l].label}`}>
              <input
                value={it.label[l]}
                lang={LANG_TAB[l].tag}
                disabled={locked}
                onChange={(e) => upd(i, { label: { ...it.label, [l]: e.target.value } })}
                style={inputStyle}
              />
            </Field>
          ))}
          <Field label="หมวด">
            <Choice
              label="หมวด"
              value={it.category}
              disabled={locked}
              onChange={(c) => upd(i, { category: c })}
              options={cats.flatMap(([g, list]) =>
                list.map((c) => ({ value: c, label: CATEGORY_TH[c] ?? c, group: gameName(g) })),
              )}
            />
          </Field>
          <Button
            disabled={locked}
            onClick={() => setItems(items.filter((_, j) => j !== i))}
            style={{ borderColor: C.danger, color: C.danger }}
            aria-label={`ลบรายการ ${it.label.th}`}
          >
            ลบ
          </Button>
        </div>
      ))}
      <Button
        disabled={locked || items.length >= 30}
        onClick={() =>
          setItems([
            ...items,
            { id: `item-${Date.now().toString(36)}`, label: { th: '', en: '', zh: '' }, image: null, category: first },
          ])
        }
        style={{ alignSelf: 'flex-start' }}
      >
        + เพิ่มรายการ
      </Button>
    </div>
  );
}
