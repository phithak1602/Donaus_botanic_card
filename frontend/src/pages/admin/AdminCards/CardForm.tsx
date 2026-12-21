import { useNavigate } from 'react-router';
import type { AdminCardPatch, AdminCardTemplate, Element } from '@bcq/shared';
import { FRONT_FACT_MAX, missingByLang, textLength } from '@bcq/shared';
import { PlantCard } from '@/components/PlantCard';
import { usePatchCard } from '@/api/adminCards';
import Choice from '../_shared/Choice';
import { C, NUM, RADIUS, T } from '../_shared/ui';
import { ArrowButton, Button, Field, Skeleton, inputStyle } from '../_shared/kit';
import { ELEMENT_TH, cardErrorText, parseStatus, previewProps, statusText, useLocaleReady } from './cardUi';

export interface QuickFields {
  name: string;
  sci: string;
  status: string;
  element: Element | '';
  fact: string;
}
export type QuickEdits = Partial<QuickFields>;

const stored = (t: AdminCardTemplate): QuickFields => ({
  name: t.plant.name_th,
  sci: t.plant.scientific,
  status: t.plant.status_iucn ?? '',
  element: t.plant.element ?? '',
  fact: t.content.th.front_fact,
});

export function quickPatch(edits: QuickEdits): AdminCardPatch {
  const plant: NonNullable<AdminCardPatch['plant']> = {};
  if (edits.name !== undefined) plant.name_th = edits.name.trim();
  if (edits.sci !== undefined) plant.scientific = edits.sci.trim();
  if (edits.status !== undefined) plant.status_iucn = edits.status.trim() || null;
  if (edits.element !== undefined) plant.element = edits.element || null;
  return {
    ...(Object.keys(plant).length ? { plant } : {}),
    ...(edits.fact !== undefined ? { content: { th: { front_fact: edits.fact.trim() } } } : {}),
  };
}

export interface CardFormProps {
  card: AdminCardTemplate;
  edits: QuickEdits;
  onEdits: (edits: QuickEdits) => void;
  onDone: (text: string) => void;
  onError: (text: string) => void;
}

export default function CardForm({ card, edits, onEdits, onDone, onError }: CardFormProps) {
  const nav = useNavigate();
  const patch = usePatchCard();
  const ready = useLocaleReady('th');
  const base = stored(card);
  const v = { ...base, ...edits };
  const dirty = Object.keys(edits).length > 0;
  const locked = card.locked.content;
  const factLength = textLength(v.fact.trim());
  const errors = {
    name: v.name.trim() ? '' : 'ใส่ชื่อไทย',
    sci: v.sci.trim() ? '' : 'ใส่ชื่อวิทยาศาสตร์',
    fact:
      edits.fact !== undefined && factLength > FRONT_FACT_MAX
        ? `ตอนนี้ ${factLength} ตัวอักษร ยาวเกิน ${FRONT_FACT_MAX}`
        : '',
  };
  const wrong = Boolean(errors.name || errors.sci || errors.fact);
  const missing = missingByLang(card.missing);

  const set = <K extends keyof QuickFields>(key: K, value: QuickFields[K]) => {
    const next: QuickEdits = { ...edits, [key]: value };
    if (value === base[key]) delete next[key];
    onEdits(next);
  };

  async function save(): Promise<boolean> {
    if (!dirty) return true;
    if (wrong) return false;
    try {
      const saved = await patch.mutateAsync({ id: card.id, patch: quickPatch(edits) });
      onEdits({});
      onDone(saved.missing.length ? 'บันทึกการ์ดแล้ว' : 'บันทึกการ์ดแล้ว ข้อมูลครบ');
      return true;
    } catch (e) {
      onError(cardErrorText(e));
      return false;
    }
  }

  const preview = previewProps(
    card,
    {
      names: { th: v.name, en: card.plant.name_en ?? '', zh: card.plant.name_zh ?? '' },
      places: {
        th: card.plant.location_th ?? '',
        en: card.plant.location_en ?? '',
        zh: card.plant.location_zh ?? '',
      },
      content: { ...card.content, th: { ...card.content.th, front_fact: v.fact } },
      sci: v.sci,
      status: parseStatus(statusText({ status_iucn: v.status || null, cites: card.plant.cites })),
      element: v.element || null,
    },
    'th',
    'epic',
  );

  return (
    <>
      <div style={{ width: 180, height: 252, margin: '0 auto' }}>
        {ready ? (
          <PlantCard {...preview} width={180} effects={false} />
        ) : (
          <Skeleton width={180} height={252} radius={RADIUS.md} />
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (dirty) void save();
          else onDone('ไม่มีอะไรเปลี่ยน');
        }}
      >
        <fieldset
          disabled={locked || patch.isPending}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            minWidth: 0,
            margin: '0 0 6px',
            padding: 0,
            border: 0,
          }}
        >
          <Field label="ชื่อไทย" reserveError error={errors.name}>
            <input value={v.name} onChange={(e) => set('name', e.target.value)} style={inputStyle} />
          </Field>
          <Field label="ชื่อวิทยาศาสตร์" reserveError error={errors.sci}>
            <input value={v.sci} onChange={(e) => set('sci', e.target.value)} style={inputStyle} />
          </Field>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 12,
              marginBottom: 29,
            }}
          >
            <Field label="สถานภาพ">
              <input value={v.status} onChange={(e) => set('status', e.target.value)} style={inputStyle} />
            </Field>
            <Field label="ธาตุ">
              <Choice<Element | ''>
                label="ธาตุ"
                value={v.element}
                disabled={locked || patch.isPending}
                onChange={(element) => set('element', element)}
                options={[
                  { value: '', label: 'ไม่ใช้ดวล' },
                  ...(Object.keys(ELEMENT_TH) as Element[]).map((k) => ({ value: k, label: ELEMENT_TH[k] })),
                ]}
              />
            </Field>
          </div>
          <Field label="ข้อเท็จจริงหน้าการ์ด (ไม่เกิน 60 ตัวอักษร)" reserveError error={errors.fact}>
            <textarea
              value={v.fact}
              onChange={(e) => set('fact', e.target.value)}
              style={{
                ...inputStyle,
                display: 'block',
                height: 98,
                minHeight: 98,
                padding: '8px 14px',
                resize: 'vertical',
              }}
            />
          </Field>
        </fieldset>
        <Button
          type="submit"
          variant="primary"
          data-tour="save-card"
          busy={patch.isPending}
          disabled={locked || wrong}
          style={{ width: '100%' }}
        >
          บันทึกการ์ด
        </Button>
      </form>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          paddingTop: 16,
          borderTop: `1px solid ${C.rowLine}`,
        }}
      >
        <div style={{ ...NUM, fontSize: T.sm, lineHeight: 1.6, color: C.muted }}>
          {card.missing.length ? (
            <>
              <div>ไทย ขาด {missing.th} ช่อง</div>
              <div>EN ขาด {missing.en} ช่อง</div>
              <div>中文 ขาด {missing.zh} ช่อง</div>
            </>
          ) : (
            'ข้อมูลครบทั้ง 3 ภาษา'
          )}
        </div>
        <ArrowButton
          disabled={patch.isPending}
          onClick={async () => {
            if (await save()) void nav(`/admin/cards/${card.id}`);
          }}
        >
          {locked ? 'ดูทุกช่อง' : 'แก้ทุกช่อง'}
        </ArrowButton>
      </div>
    </>
  );
}
