import { Suspense, lazy, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LANGS, MASCOT_IDS, STATION_CONTENT_LIMITS as LIMIT } from '@bcq/shared';
import type { AdminStationContent, Lang, MascotId } from '@bcq/shared';
import { isApiError } from '@/api/client';
import { useSaveStationContent, useStationContent } from '@/api/stationContent';
import i18n, { LANG_TAG, loadLocale } from '@/i18n';
import { useSessionExpired } from '../_shared/AdminShell';
import { ConfirmDialog } from '../_shared/Dialog';
import { C, T, W, errorText } from '../_shared/ui';
import { Button, CheckBox, Field, LoadError, Panel, Segmented, SkeletonRows, inputStyle } from '../_shared/kit';
import { mascotImg, type TFn } from '../../player/Station/stationContent';
import type { Notify } from './ConfigForm';
import { Msg } from './ConfigTables';
import PicturePicker from './PicturePicker';
import {
  FACT_LINES,
  builtInOf,
  errorKey,
  errorsOf,
  saveOf,
  valuesOf,
  type BuiltIn,
  type DetailValues,
  type FieldKey,
  type RuleValues,
} from './detailForm';
import { FRAME, type PreviewView } from './previewFrame';

const Preview = lazy(() => import('./Preview'));

const LANG_OPTIONS: { value: Lang; label: string }[] = [
  { value: 'th', label: 'ไทย' },
  { value: 'en', label: 'English' },
  { value: 'zh', label: '中文' },
];
const LANG_TH: Record<Lang, string> = { th: 'ไทย', en: 'อังกฤษ', zh: 'จีน' };
const VIEWS: { value: PreviewView; label: string }[] = [
  { value: 'intro', label: 'ก่อนเริ่มเกม' },
  { value: 'station', label: 'หน้าสถานี' },
];
const MASCOT_TH: Record<MascotId, string> = {
  pruk: 'น้องพฤกษ์',
  chompu: 'น้องชมพูนัชร์',
  kulab: 'น้องกุหลาบ',
  cattleya: 'น้องแคทลียา',
  bua: 'น้องบัว',
};

const h2: CSSProperties = { margin: 0, fontWeight: W.black, fontSize: T.lg, lineHeight: 1.6, color: C.ink };
const muted: CSSProperties = { fontSize: T.sm, color: C.muted, lineHeight: 1.6 };
const divider: CSSProperties = { borderTop: `1px solid ${C.line}`, paddingTop: 20 };

const fixedT =
  (lang: Lang): TFn =>
  (key, opts) =>
    String(i18n.getFixedT(lang)(key, opts ?? {}));

export interface DetailTabProps {
  stationId: number;
  shown: boolean;
  notify: Notify;
}

export default function DetailTab({ stationId, shown, notify }: DetailTabProps) {
  const q = useStationContent(stationId);
  const texts = useQuery({
    queryKey: ['locales', 'all'],
    queryFn: () => Promise.all(LANGS.map((l) => loadLocale(l))).then(() => true),
    staleTime: Infinity,
  });
  useSessionExpired(q.error);
  const failed = (q.data ? null : q.error) ?? (texts.data ? null : texts.error);
  if (failed)
    return (
      <Panel attached label="รายละเอียดเกม">
        <LoadError
          error={failed}
          onRetry={() => {
            if (q.isError) void q.refetch();
            if (texts.isError) void texts.refetch();
          }}
          retrying={q.isFetching || texts.isFetching}
        />
      </Panel>
    );
  if (!q.data || !texts.data)
    return (
      <Panel attached label="รายละเอียดเกม">
        <SkeletonRows rows={10} height={56} label="กำลังโหลดรายละเอียดเกม" />
      </Panel>
    );
  return (
    <Panel attached label="รายละเอียดเกม">
      <Editor
        content={q.data}
        shown={shown}
        notify={notify}
        onReload={async () => (await q.refetch({ throwOnError: true })).data}
      />
    </Panel>
  );
}

interface EditorProps {
  content: AdminStationContent;
  shown: boolean;
  notify: Notify;
  onReload: () => Promise<AdminStationContent | undefined>;
}

const formOf = (content: AdminStationContent) => {
  const builtIn: BuiltIn = builtInOf(content, fixedT);
  return { content, builtIn, start: valuesOf(content, builtIn) };
};

function Editor({ content, shown, notify, onReload }: EditorProps) {
  const id = content.station_id;
  const saveM = useSaveStationContent(id);
  const [form, setForm] = useState(() => formOf(content));
  const [values, setValues] = useState<DetailValues>(form.start);
  const [lang, setLang] = useState<Lang>('th');
  const [view, setView] = useState<PreviewView>('intro');
  const [msg, setMsg] = useState('');
  const [changedElsewhere, setChangedElsewhere] = useState(false);
  const [askUndo, setAskUndo] = useState(false);
  const [reloading, setReloading] = useState(false);
  const { builtIn, start } = form;
  const t = useMemo(() => fixedT(lang), [lang]);
  const body = saveOf(values, start, builtIn);
  const dirty = body !== null;
  const errors = errorsOf(values, start);
  const busy = saveM.isPending || reloading;
  const season = content.season;
  const seasonOpen = season.editable && season.has_card;

  function adopt(next: AdminStationContent) {
    const f = formOf(next);
    setForm(f);
    setValues(f.start);
    setMsg('');
    setChangedElsewhere(false);
  }

  useEffect(() => {
    if (!dirty && !busy && content !== form.content) adopt(content);
  }, [content]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const change = (part: Partial<DetailValues>) => {
    setValues((v) => ({ ...v, ...part }));
    if (!changedElsewhere) setMsg('');
  };
  const setRule = (i: number, part: Partial<RuleValues>) =>
    change({ rules: values.rules.map((r, at) => (at === i ? { ...r, ...part } : r)) });

  async function publish() {
    if (busy || !body) return;
    const [bad] = errors.keys();
    if (bad) {
      const at = LANGS.find((l) => bad.endsWith(`.${l}`)) ?? lang;
      setLang(at);
      setMsg(`ยังเผยแพร่ไม่ได้ แก้ช่องที่มีกรอบแดงในภาษา${LANG_TH[at]}ก่อน`);
      return;
    }
    setMsg('');
    try {
      adopt(await saveM.mutateAsync({ revision: form.content.revision, ...body }));
      notify('ok', 'เผยแพร่แล้ว ผู้เล่นที่เปิดหน้าสถานีหลังจากนี้เห็นทันที');
    } catch (e) {
      if (isApiError(e, 'CONTENT_CHANGED')) setChangedElsewhere(true);
      setMsg(saveError(e));
    }
  }

  async function reload() {
    setReloading(true);
    try {
      const next = await onReload();
      if (next) adopt(next);
    } catch (e) {
      setMsg(`ยังโหลดข้อมูลล่าสุดไม่ได้ ข้อความที่แก้ไว้ยังอยู่ ${errorText(e)}`);
    } finally {
      setReloading(false);
    }
  }

  function text(field: FieldKey, label: string, value: string, onText: (s: string) => void, more: TextMore = {}) {
    const error = errors.get(errorKey(field, lang));
    return (
      <Field label={label} error={error} reserveError style={{ flex: 1 }}>
        <input
          lang={LANG_TAG[lang]}
          value={value}
          placeholder={more.placeholder}
          disabled={busy || more.disabled}
          aria-invalid={error ? true : undefined}
          onFocus={() => setView(more.view ?? 'intro')}
          onChange={(e) => onText(e.target.value)}
          style={{ ...inputStyle, borderColor: error ? C.danger : C.field }}
        />
      </Field>
    );
  }

  const noFacts = values.facts[lang].every((f) => !f.trim());
  const why = !season.editable
    ? `${season.name_th}จบแล้ว จึงแก้มาสคอตและคำอธิบายพืชไม่ได้`
    : 'สถานีนี้ยังไม่มีการ์ดในฤดูกาล เพิ่มการ์ดที่หน้าการ์ดและฤดูกาลก่อน จึงแก้มาสคอตและคำอธิบายพืชได้';

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '24px 48px', alignItems: 'flex-start' }}>
        <div style={{ flex: '999 1 420px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <Wide tour={shown ? 'edit-language' : undefined} max={320}>
            <Segmented<Lang> label="ภาษาที่แก้" value={lang} options={LANG_OPTIONS} onChange={setLang} />
          </Wide>
          <div>
            <h2 style={h2}>ก่อนเริ่มเกม</h2>
            <div style={muted}>หน้าที่บอกวิธีเล่น กดภาพเพื่อเปลี่ยนภาพ ช่องที่เว้นว่างใช้ข้อความเดิมของเกม</div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {text(
              'title',
              `ชื่อเกม (ไม่เกิน ${LIMIT.title} ตัวอักษร)`,
              values.title[lang],
              (s) => change({ title: { ...values.title, [lang]: s } }),
              { placeholder: builtIn.title[lang] },
            )}
            {values.rules.map((r, i) => (
              <div key={i} style={{ display: 'flex', flexWrap: 'wrap', gap: '0 12px' }}>
                <div style={{ flex: '1 1 260px', display: 'flex', gap: 12, minWidth: 0 }}>
                  <div style={{ paddingTop: 22 }}>
                    <PicturePicker
                      stationId={id}
                      label={`เปลี่ยนภาพข้อ ${i + 1}`}
                      value={r.img}
                      tour={shown && i === 0 ? 'edit-image' : undefined}
                      disabled={busy}
                      notify={notify}
                      onPick={(img) => {
                        setView('intro');
                        setRule(i, { img });
                      }}
                    />
                  </div>
                  {text(
                    `rule${i + 1}`,
                    `ข้อ ${i + 1}${builtIn.rules[i].number ? ` (เลข ${builtIn.rules[i].number} เปลี่ยนตามระดับของผู้เล่น)` : ''}`,
                    r.text[lang],
                    (s) => setRule(i, { text: { ...r.text, [lang]: s } }),
                    { placeholder: builtIn.rules[i].text[lang] },
                  )}
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    alignSelf: 'flex-end',
                    height: 44,
                    marginBottom: 29,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <CheckBox
                    checked={r.no}
                    label={`ข้อ ${i + 1} เป็นข้อห้าม`}
                    disabled={busy}
                    onChange={(no) => {
                      setView('intro');
                      setRule(i, { no });
                    }}
                  />
                  <span aria-hidden="true" style={{ color: C.label }}>
                    เป็นข้อห้าม
                  </span>
                </div>
              </div>
            ))}
            {text(
              'tip',
              `คำพูดของมาสคอต (ไม่เกิน ${LIMIT.tip} ตัวอักษร)`,
              values.tip[lang],
              (s) => change({ tip: { ...values.tip, [lang]: s } }),
              { placeholder: builtIn.tip[lang] },
            )}
            <div role="group" aria-label="มาสคอตประจำด่าน">
              <div style={{ ...muted, color: C.label, marginBottom: 6 }}>มาสคอตประจำด่าน</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {MASCOT_IDS.map((m) => (
                  <Mascot
                    key={m}
                    id={m}
                    on={values.mascot === m}
                    disabled={busy || !seasonOpen}
                    onPick={() => {
                      setView('intro');
                      change({ mascot: m });
                    }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div style={divider}>
            <h2 style={h2}>หน้าสถานี</h2>
            <div style={muted}>หน้าแรกหลังสแกน QR บรรทัดที่เว้นว่างจะไม่ขึ้น ว่างทั้งสามบรรทัดใช้ข้อความบนการ์ด</div>
            {seasonOpen ? null : <div style={{ ...muted, color: C.offFg }}>{why}</div>}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {text(
              'house',
              `ชื่อโรงเรือน (ไม่เกิน ${LIMIT.house} ตัวอักษร)`,
              values.house[lang],
              (s) => change({ house: { ...values.house, [lang]: s } }),
              { view: 'station', placeholder: lang === 'th' ? undefined : values.house.th },
            )}
            {Array.from({ length: FACT_LINES }, (_, i) => (
              <div key={i}>
                {text(
                  `fact${i + 1}`,
                  `คำอธิบายพืช บรรทัดที่ ${i + 1}`,
                  values.facts[lang][i],
                  (s) =>
                    change({
                      facts: { ...values.facts, [lang]: values.facts[lang].map((f, at) => (at === i ? s : f)) },
                    }),
                  {
                    view: 'station',
                    disabled: !seasonOpen,
                    placeholder: noFacts && lang !== 'th' ? values.facts.th[i] : undefined,
                  },
                )}
              </div>
            ))}
          </div>
        </div>

        <div
          style={{ flex: '1 1 340px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}
          data-tour={shown ? 'preview' : undefined}
        >
          <Wide max={340}>
            <Segmented<PreviewView> label="หน้าที่ดูตัวอย่าง" value={view} options={VIEWS} onChange={setView} />
          </Wide>
          <Suspense fallback={<div style={FRAME} />}>
            <Preview view={view} lang={lang} t={t} content={form.content} values={values} builtIn={builtIn} />
          </Suspense>
          <div style={{ ...muted, textAlign: 'center' }}>ตัวอย่างเปลี่ยนตามที่พิมพ์ทันที</div>
        </div>
      </div>

      <Msg slot={msg ? { kind: 'error', text: msg } : null} />
      <div
        data-tour={shown ? 'save' : undefined}
        style={{
          ...divider,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px 24px',
        }}
      >
        <span style={{ fontSize: T.md, color: C.label, lineHeight: 1.6 }}>
          {dirty ? 'มีการแก้ที่ยังไม่เผยแพร่' : 'ตรงกับที่ผู้เล่นเห็นตอนนี้'}
        </span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          {changedElsewhere ? (
            <Button busy={reloading} disabled={busy} onClick={() => void reload()}>
              โหลดข้อมูลล่าสุด
            </Button>
          ) : (
            <Button disabled={busy || !dirty} onClick={() => setAskUndo(true)}>
              คืนค่าเดิม
            </Button>
          )}
          <Button
            variant="primary"
            busy={saveM.isPending}
            disabled={busy || !dirty || changedElsewhere}
            onClick={() => void publish()}
          >
            เผยแพร่ให้ผู้เล่นเห็น
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={askUndo}
        title="คืนค่าเดิม?"
        body="ข้อความ ภาพ และมาสคอตที่แก้ไว้ทุกภาษาจะหาย กลับไปเป็นแบบที่ผู้เล่นเห็นอยู่ตอนนี้"
        confirmLabel="คืนค่าเดิม"
        danger
        onConfirm={() => {
          setValues(start);
          setMsg('');
          setAskUndo(false);
        }}
        onClose={() => setAskUndo(false)}
      />
    </>
  );
}

interface TextMore {
  placeholder?: string;
  disabled?: boolean;
  view?: PreviewView;
}

function saveError(e: unknown): string {
  if (isApiError(e, 'CONTENT_CHANGED')) return 'มีคนแก้สถานีนี้ไปก่อนแล้ว จดข้อความที่แก้ไว้ กดโหลดข้อมูลล่าสุด แล้วแก้อีกครั้ง';
  if (isApiError(e, 'TEXT_TOO_LONG')) return 'มีข้อความยาวเกินไป ทำให้สั้นลงแล้วเผยแพร่อีกครั้ง';
  if (isApiError(e, 'IMAGE_URL')) return 'ใช้ภาพที่เลือกไว้ไม่ได้ เลือกหรืออัปโหลดภาพใหม่';
  if (isApiError(e, 'HOUSE_NAME_REQUIRED')) return 'ใส่ชื่อโรงเรือนภาษาไทยก่อน';
  if (isApiError(e, 'SEASON_ENDED')) return 'ฤดูกาลนี้จบแล้ว จึงแก้มาสคอตและคำอธิบายพืชไม่ได้ กดคืนค่าเดิมแล้วแก้ช่องอื่น';
  if (isApiError(e, 'NO_STATION_CARD')) return 'สถานีนี้ยังไม่มีการ์ดในฤดูกาล เพิ่มการ์ดที่หน้าการ์ดและฤดูกาลก่อน';
  return errorText(e);
}

interface WideProps {
  max: number;
  tour?: string;
  children: ReactNode;
}

function Wide({ max, tour, children }: WideProps) {
  return (
    <div data-tour={tour} style={{ display: 'grid', width: '100%', maxWidth: max }}>
      {children}
    </div>
  );
}

interface MascotProps {
  id: MascotId;
  on: boolean;
  disabled: boolean;
  onPick: () => void;
}

function Mascot({ id, on, disabled, onPick }: MascotProps) {
  return (
    <button
      type="button"
      aria-label={MASCOT_TH[id]}
      title={MASCOT_TH[id]}
      aria-pressed={on}
      disabled={disabled}
      onClick={onPick}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 68,
        height: 76,
        padding: 0,
        border: 0,
        borderRadius: 14,
        background: on ? C.okBg : C.white,
        boxShadow: `inset 0 0 0 ${on ? 3 : 1}px ${on ? C.green : C.field}`,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled && !on ? 0.5 : 1,
        transition: 'background-color 150ms, box-shadow 150ms',
      }}
    >
      <img src={mascotImg(id)} alt="" width={52} height={60} style={{ objectFit: 'contain', display: 'block' }} />
    </button>
  );
}
