import type { CSSProperties } from 'react';
import type { AdminCardContent, AdminCardTemplate, Lang } from '@bcq/shared';
import { FRONT_FACT_MAX, textLength } from '@bcq/shared';
import { C } from '../_shared/ui';
import { Field, inputStyle } from '../_shared/kit';
import { LANG_TAB, MASCOT_TH } from '../AdminCards/cardUi';
import { LANGS, type Draft } from './draft';

const area: CSSProperties = {
  ...inputStyle,
  display: 'block',
  height: 98,
  minHeight: 98,
  padding: '8px 14px',
  resize: 'vertical',
};
export const fieldGrid = (min: number, fit: 'fit' | 'fill' = 'fit'): CSSProperties => ({
  display: 'grid',
  gridTemplateColumns: `repeat(auto-${fit}, minmax(min(${min}px, 100%), 1fr))`,
  gap: 14,
});

export interface LangFieldsProps {
  draft: Draft;
  initial: Draft;
  card: AdminCardTemplate;
  lang: Lang;
  onChange: (change: (draft: Draft) => Draft) => void;
}

export function frontFactError(draft: Draft, initial: Draft, lang: Lang): string {
  const text = draft.content[lang].front_fact;
  const length = textLength(text.trim());
  return length > FRONT_FACT_MAX && text !== initial.content[lang].front_fact
    ? `ตอนนี้ ${length} ตัวอักษร ยาวเกิน ${FRONT_FACT_MAX}`
    : '';
}

export default function LangFields({ draft, initial, card, lang, onChange }: LangFieldsProps) {
  const tag = LANG_TAB[lang].tag;
  const setText = (key: 'names' | 'places' | 'lines', value: string) =>
    onChange((d) => ({ ...d, [key]: { ...d[key], [lang]: value } }));
  const setContent = (key: keyof AdminCardContent, value: string) =>
    onChange((d) => ({ ...d, content: { ...d.content, [lang]: { ...d.content[lang], [key]: value } } }));
  const setFact = (index: number, value: string) =>
    onChange((d) => ({
      ...d,
      facts: { ...d.facts, [lang]: d.facts[lang].map((fact, i) => (i === index ? value : fact)) },
    }));
  const setQuestion = (value: string) =>
    onChange((d) => ({ ...d, quiz: { ...d.quiz, [lang]: { ...d.quiz[lang], q: value } } }));
  const setAnswer = (index: number, value: string) =>
    onChange((d) => {
      const quiz = structuredClone(d.quiz);
      for (const l of LANGS) quiz[l].choices[index] = l === lang ? value : (quiz[l].choices[index] ?? '');
      return { ...d, quiz };
    });
  const tooLong = frontFactError(draft, initial, lang);
  const content = draft.content[lang];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={fieldGrid(220)}>
        <Field label="ชื่อพืช" reserveError error={lang === 'th' && !draft.names.th.trim() ? 'ใส่ชื่อไทย' : ''}>
          <input
            lang={tag}
            value={draft.names[lang]}
            onChange={(e) => setText('names', e.target.value)}
            style={inputStyle}
          />
        </Field>
        <Field label="จุดที่พบในสวน">
          <input
            lang={tag}
            value={draft.places[lang]}
            onChange={(e) => setText('places', e.target.value)}
            style={inputStyle}
          />
        </Field>
      </div>
      <Field label={`ข้อเท็จจริงหน้าการ์ด (ไม่เกิน ${FRONT_FACT_MAX} ตัวอักษร)`} reserveError error={tooLong}>
        <textarea
          lang={tag}
          value={content.front_fact}
          aria-invalid={Boolean(tooLong) || undefined}
          onChange={(e) => setContent('front_fact', e.target.value)}
          style={{ ...area, borderColor: tooLong ? C.danger : C.field }}
        />
      </Field>
      <div style={fieldGrid(180)}>
        {(
          [
            ['traits', 'ลักษณะ'],
            ['significance', 'ความสำคัญ'],
            ['did_you_know', 'รู้หรือไม่'],
          ] as const
        ).map(([key, label]) => (
          <Field key={key} label={label}>
            <textarea lang={tag} value={content[key]} onChange={(e) => setContent(key, e.target.value)} style={area} />
          </Field>
        ))}
      </div>
      {card.kind !== 'secret' ? (
        <>
          <Field label="คำถามโบนัส">
            <input
              lang={tag}
              value={draft.quiz[lang].q}
              onChange={(e) => setQuestion(e.target.value)}
              style={inputStyle}
            />
          </Field>
          <div style={fieldGrid(200)}>
            {draft.quiz[lang].choices.map((choice, i) => (
              <Field key={i} label={i === 0 ? 'ตัวเลือกที่ถูก' : `ตัวเลือก ${i + 1}`}>
                <input lang={tag} value={choice} onChange={(e) => setAnswer(i, e.target.value)} style={inputStyle} />
              </Field>
            ))}
          </div>
        </>
      ) : null}
      {card.station ? (
        <>
          <div style={fieldGrid(180)}>
            {draft.facts[lang].map((fact, i) => (
              <Field key={i} label={`ข้อเท็จจริงหน้าสถานี ${i + 1}`}>
                <input lang={tag} value={fact} onChange={(e) => setFact(i, e.target.value)} style={inputStyle} />
              </Field>
            ))}
          </div>
          <Field label={`บทพูดของ${MASCOT_TH[card.host_mascot ?? 'pruk']} (บรรทัดละหนึ่งประโยค)`}>
            <textarea
              lang={tag}
              value={draft.lines[lang]}
              onChange={(e) => setText('lines', e.target.value)}
              style={area}
            />
          </Field>
        </>
      ) : null}
    </div>
  );
}
