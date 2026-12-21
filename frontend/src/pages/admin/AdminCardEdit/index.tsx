import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useParams } from 'react-router';
import type { AdminCardTemplate, Element, Lang, Tier } from '@bcq/shared';
import { missingByLang } from '@bcq/shared';
import { PlantCard } from '@/components/PlantCard';
import { isApiError } from '@/api/client';
import { useCardTemplate, useMarkTranslation, usePatchCard } from '@/api/adminCards';
import { RequireStaff, useSessionExpired } from '../_shared/AdminShell';
import { Toast, useToast } from '../_shared/Toast';
import Choice from '../_shared/Choice';
import { C, NUM, RADIUS, T } from '../_shared/ui';
import {
  AdminShell,
  ArrowButton,
  Button,
  EmptyState,
  Field,
  LoadError,
  Panel,
  Skeleton,
  SkeletonRows,
  Tabs,
  inputStyle,
  useShellHead,
  useTab,
} from '../_shared/kit';
import {
  ELEMENT_TH,
  LANG_SHORT,
  LANG_TAB,
  TIER_TH,
  cardErrorText,
  parseStatus,
  previewProps,
  splitName,
  useLocaleReady,
} from '../AdminCards/cardUi';
import MissingLine from '../AdminCards/MissingLine';
import { useStacked } from '../AdminCards/useStacked';
import LangFields, { fieldGrid, frontFactError } from './LangFields';
import Pictures from './Pictures';
import { LANGS, fromTemplate, missingOf, toPatch, type Draft } from './draft';

const TIERS: Tier[] = ['seedling', 'common', 'rare', 'epic', 'legend'];
const caption: CSSProperties = { fontSize: T.sm, color: C.muted, lineHeight: 1.6 };
const BACK = 'กลับไปการ์ดและฤดูกาล';

export default function AdminCardEdit() {
  return (
    <AdminShell active="cards" title="แก้การ์ด" back={{ to: '/admin/cards', label: BACK }}>
      <RequireStaff>{() => <Editor />}</RequireStaff>
    </AdminShell>
  );
}

function Editor() {
  const { id } = useParams();
  const query = useCardTemplate(Number(id));
  useSessionExpired(query.error);
  if (!Number.isInteger(Number(id)) || (isApiError(query.error) && query.error.status === 404))
    return (
      <Panel label="การ์ด">
        <EmptyState
          title="ไม่พบการ์ดนี้"
          hint="การ์ดอาจถูกแทนด้วยพืชใหม่ของสถานีแล้ว"
          action={<ArrowButton to="/admin/cards">ดูการ์ดทั้งหมด</ArrowButton>}
        />
      </Panel>
    );
  if (query.isError)
    return (
      <Panel label="การ์ด">
        <LoadError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      </Panel>
    );
  if (!query.data)
    return (
      <Panel label="การ์ด">
        <SkeletonRows rows={9} height={62} label="กำลังโหลดการ์ด" />
      </Panel>
    );
  return <CardEditor key={query.data.id} card={query.data} />;
}

function CardEditor({ card }: { card: AdminCardTemplate }) {
  const [lang, setLang] = useTab<Lang>(LANGS, 'th');
  const [initial, setInitial] = useState(() => fromTemplate(card));
  const [draft, setDraft] = useState(initial);
  const [toast, showToast, clearToast] = useToast();
  const patch = usePatchCard();
  const mark = useMarkTranslation();
  const stacked = useStacked();
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const locked = card.locked.content;
  const busy = patch.isPending || mark.isPending;
  const missing = useMemo(() => missingOf(draft, card), [draft, card]);
  const counts = missingByLang(missing);
  const saved = missingByLang(card.missing);

  const list = new URLSearchParams({ season: String(card.season_id), card: String(card.id) });
  if (!card.station) list.set('tab', 'other');
  useShellHead({ title: splitName(card.plant.name_th).main, back: { to: `/admin/cards?${list}`, label: BACK } });

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const take = (next: AdminCardTemplate) => {
    const fresh = fromTemplate(next);
    setInitial(fresh);
    setDraft(fresh);
  };

  async function save(quiet = false): Promise<boolean> {
    if (!dirty) {
      if (!quiet) showToast('ok', 'ไม่มีอะไรเปลี่ยน');
      return true;
    }
    const long = LANGS.find((l) => frontFactError(draft, initial, l));
    if (long) {
      setLang(long);
      showToast('err', `ข้อเท็จจริงหน้าการ์ดภาษา${LANG_TAB[long].label}ยาวเกินไป`);
      return false;
    }
    if (!draft.sci.trim() || !draft.names.th.trim()) {
      showToast('err', 'ใส่ชื่อไทยและชื่อวิทยาศาสตร์ก่อนบันทึก');
      return false;
    }
    try {
      const next = await patch.mutateAsync({ id: card.id, patch: toPatch(draft, card, initial) });
      take(next);
      if (!quiet) showToast('ok', next.missing.length ? 'บันทึกการ์ดแล้ว' : 'บันทึกการ์ดแล้ว ข้อมูลครบ');
      return true;
    } catch (e) {
      showToast('err', cardErrorText(e));
      return false;
    }
  }

  async function toggleChecked(target: 'en' | 'zh') {
    const checked = card.translation[target] !== 'checked';
    if (checked && !draft.trReviewer.trim()) return showToast('err', 'ใส่ชื่อผู้ตรวจคำแปลก่อน');
    if (!(await save(true))) return;
    try {
      const reviewer = draft.trReviewer.trim() || null;
      take(await mark.mutateAsync({ id: card.id, body: { lang: target, checked, reviewer } }));
      showToast('ok', checked ? 'บันทึกว่าตรวจคำแปลแล้ว' : 'ยกเลิกการตรวจคำแปลแล้ว');
    } catch (e) {
      showToast('err', cardErrorText(e));
    }
  }

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const tabName = LANG_TAB[lang].label;

  return (
    <>
      <Tabs<Lang>
        label="ภาษาของการ์ด"
        value={lang}
        onChange={setLang}
        tabs={LANGS.map((l) => ({ key: l, label: LANG_TAB[l].label, count: saved[l] || undefined }))}
      />
      <div
        style={{
          display: 'flex',
          flexDirection: stacked ? 'column' : 'row',
          alignItems: stacked ? 'stretch' : 'flex-start',
          gap: 24,
        }}
      >
        <fieldset
          disabled={locked || busy}
          style={{
            flex: '1 1 0',
            minWidth: 0,
            margin: 0,
            padding: 0,
            border: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 24,
          }}
        >
          <Panel
            attached
            label={`ข้อความภาษา${tabName}`}
            note={counts[lang] ? `${tabName} ขาด ${counts[lang]} ช่อง` : `${tabName} ครบแล้ว`}
          >
            <LangFields draft={draft} initial={initial} card={card} lang={lang} onChange={setDraft} />
            {lang === 'th' ? null : (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'flex-end',
                  gap: 12,
                  paddingTop: 16,
                  borderTop: `1px solid ${C.rowLine}`,
                }}
              >
                <Field label="ผู้ตรวจคำแปล (ไม่บังคับ)" style={{ flex: '1 1 220px' }}>
                  <input
                    value={draft.trReviewer}
                    onChange={(e) => set('trReviewer', e.target.value)}
                    style={inputStyle}
                  />
                </Field>
                <Button
                  disabled={locked || busy || counts[lang] > 0}
                  onClick={() => void toggleChecked(lang)}
                  style={{ minWidth: 224 }}
                >
                  {card.translation[lang] === 'checked' ? 'ยกเลิกการตรวจคำแปล' : `ตรวจคำแปล ${LANG_SHORT[lang]} แล้ว`}
                </Button>
              </div>
            )}
          </Panel>
          <Panel title="ข้อมูลที่ใช้ร่วมทุกภาษา">
            <div style={fieldGrid(220)}>
              <Field label="ชื่อวิทยาศาสตร์" reserveError error={draft.sci.trim() ? '' : 'ใส่ชื่อวิทยาศาสตร์'}>
                <input value={draft.sci} onChange={(e) => set('sci', e.target.value)} style={inputStyle} />
              </Field>
              <Field label="วงศ์">
                <input value={draft.family} onChange={(e) => set('family', e.target.value)} style={inputStyle} />
              </Field>
              <Field label="สถานภาพ เช่น EN CITES II">
                <input value={draft.status} onChange={(e) => set('status', e.target.value)} style={inputStyle} />
              </Field>
              <Field label="ธาตุ">
                <Choice<Element | ''>
                  label="ธาตุ"
                  value={draft.element}
                  disabled={locked || busy}
                  onChange={(element) => set('element', element)}
                  options={[
                    { value: '', label: 'ไม่ใช้ดวล' },
                    ...(Object.keys(ELEMENT_TH) as Element[]).map((k) => ({ value: k, label: ELEMENT_TH[k] })),
                  ]}
                />
              </Field>
            </div>
          </Panel>
          <Pictures card={card} draft={draft} locked={locked} onChange={setDraft} onToast={showToast} />
        </fieldset>
        <div
          style={{
            flex: stacked ? 'none' : '0 0 384px',
            minWidth: 0,
            position: stacked ? 'static' : 'sticky',
            top: 24,
          }}
        >
          <Panel label="ตัวอย่างและบันทึก">
            <Preview card={card} draft={draft} lang={lang} />
            <Button
              variant="primary"
              data-tour="save-card"
              busy={busy}
              disabled={locked}
              onClick={() => void save()}
              style={{ width: '100%' }}
            >
              บันทึกการ์ด
            </Button>
            <div style={{ ...caption, ...NUM }}>
              {locked ? <div>ฤดูกาลนี้จบแล้ว ดูได้อย่างเดียว</div> : null}
              {missing.length ? null : <div>ข้อมูลครบทั้ง 3 ภาษา</div>}
              {LANGS.map((l) => (
                <MissingLine key={l} missing={missing} lang={l} />
              ))}
            </div>
          </Panel>
        </div>
      </div>
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}

interface PreviewProps {
  card: AdminCardTemplate;
  draft: Draft;
  lang: Lang;
}

function Preview({ card, draft, lang }: PreviewProps) {
  const [tier, setTier] = useState<Tier>('epic');
  const [side, setSide] = useState<'front' | 'back'>('front');
  const ready = useLocaleReady(lang);
  const props = previewProps(
    card,
    {
      names: draft.names,
      places: draft.places,
      content: draft.content,
      sci: draft.sci,
      status: parseStatus(draft.status),
      element: draft.element || null,
    },
    lang,
    tier,
  );
  const tiered = card.kind === 'hero' || card.kind === 'explorer';
  return (
    <>
      <div style={{ width: 240, height: 336, margin: '0 auto' }}>
        {ready ? (
          <PlantCard {...props} side={side} width={240} effects={false} />
        ) : (
          <Skeleton width={240} height={336} radius={RADIUS.md} />
        )}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
        {tiered ? (
          <Choice<Tier>
            label="ระดับของตัวอย่าง"
            value={tier}
            onChange={setTier}
            options={TIERS.map((t) => ({ value: t, label: TIER_TH[t] }))}
            style={{ width: 152 }}
          />
        ) : null}
        <Button onClick={() => setSide((s) => (s === 'front' ? 'back' : 'front'))} style={{ minWidth: 136 }}>
          {side === 'front' ? 'ดูหลังการ์ด' : 'ดูหน้าการ์ด'}
        </Button>
      </div>
    </>
  );
}
