import { LANGS, STATION_CONTENT_LIMITS as LIMIT, STATION_NUMBER, textLength } from '@bcq/shared';
import type {
  AdminStationContent,
  AdminStationContentSave,
  I18nText,
  Lang,
  MascotId,
  StationIntro,
  StationIntroRule,
} from '@bcq/shared';
import { builtInRule, contentFor, type TFn } from '../../player/Station/stationContent';

export type Texts = Record<Lang, string>;

export interface RuleValues {
  img: string;
  no: boolean;
  text: Texts;
}

export interface DetailValues {
  title: Texts;
  tip: Texts;
  rules: RuleValues[];
  house: Texts;
  mascot: MascotId;
  facts: Record<Lang, string[]>;
}

export interface BuiltInRule extends RuleValues {
  number: string;
}

export interface BuiltIn {
  title: Texts;
  tip: Texts;
  rules: BuiltInRule[];
}

export const FACT_LINES = 3;

const perLang = <T>(make: (lang: Lang) => T): Record<Lang, T> => ({ th: make('th'), en: make('en'), zh: make('zh') });
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

export function builtInOf(content: Pick<AdminStationContent, 'game' | 'preview'>, tFor: (lang: Lang) => TFn): BuiltIn {
  const c = contentFor(content.game);
  const params = content.preview.params;
  return {
    title: perLang((l) => tFor(l)(`gameintro_${c.s}_title`)),
    tip: perLang((l) => tFor(l)(`gameintro_${c.s}_tip`)),
    rules: c.rules.map((r) => ({
      img: r.img,
      no: r.no === true,
      text: perLang((l) => builtInRule(tFor(l), r, params)),
      number: r.param ? String(params[r.param] ?? '') : '',
    })),
  };
}

export function valuesOf(content: AdminStationContent, builtIn: BuiltIn): DetailValues {
  const own = content.intro;
  return {
    title: perLang((l) => own?.title[l] || builtIn.title[l]),
    tip: perLang((l) => own?.tip[l] || builtIn.tip[l]),
    rules: builtIn.rules.map((b, i) => {
      const r = own?.rules[i];
      return {
        img: r?.img ?? b.img,
        no: r?.no ?? b.no,
        text: perLang((l) => r?.text[l]?.replace(STATION_NUMBER, b.number) || b.text[l]),
      };
    }),
    house: { ...content.house_name },
    mascot: content.mascot,
    facts: perLang((l) => Array.from({ length: FACT_LINES }, (_, i) => content.facts[l]?.[i] ?? '')),
  };
}

function ownTexts(values: Texts, builtIn: Texts, store: (s: string) => string = (s) => s): I18nText {
  const out: I18nText = {};
  for (const l of LANGS) {
    const text = clean(values[l]);
    if (text && text !== clean(builtIn[l])) out[l] = store(text);
  }
  return out;
}

const withToken = (number: string) => (text: string) =>
  number
    ? text.replace(
        new RegExp(`(^|\\D)${number.replace(/\W/g, '\\$&')}(?!\\d)`),
        (_, before: string) => before + STATION_NUMBER,
      )
    : text;

export function introOfValues(values: DetailValues, builtIn: BuiltIn): StationIntro {
  return {
    title: ownTexts(values.title, builtIn.title),
    tip: ownTexts(values.tip, builtIn.tip),
    rules: values.rules.map((r, i): StationIntroRule => {
      const b = builtIn.rules[i];
      return { img: r.img, no: r.no, text: ownTexts(r.text, b.text, withToken(b.number)) };
    }),
  };
}

const isBuiltIn = (intro: StationIntro, builtIn: BuiltIn) =>
  [intro.title, intro.tip, ...intro.rules.map((r) => r.text)].every((t) => Object.keys(t).length === 0) &&
  intro.rules.every((r, i) => r.img === builtIn.rules[i].img && r.no === builtIn.rules[i].no);

const introPart = ({ title, tip, rules }: DetailValues) => ({ title, tip, rules });

export function saveOf(
  values: DetailValues,
  start: DetailValues,
  builtIn: BuiltIn,
): Omit<AdminStationContentSave, 'revision'> | null {
  const out: Omit<AdminStationContentSave, 'revision'> = {};
  if (!same(introPart(values), introPart(start))) {
    const intro = introOfValues(values, builtIn);
    out.intro = isBuiltIn(intro, builtIn) ? null : intro;
  }
  if (!same(values.house, start.house)) out.house_name = perLang((l) => clean(values.house[l]));
  if (values.mascot !== start.mascot) out.mascot = values.mascot;
  if (!same(values.facts, start.facts)) out.facts = perLang((l) => values.facts[l].map(clean).filter(Boolean));
  return Object.keys(out).length ? out : null;
}

export type FieldKey = 'title' | 'tip' | 'house' | `rule${number}` | `fact${number}`;

export const errorKey = (field: FieldKey, lang: Lang) => `${field}.${lang}`;

export function errorsOf(values: DetailValues, start: DetailValues): Map<string, string> {
  const out = new Map<string, string>();
  const check = (field: FieldKey, lang: Lang, text: string, before: string, max: number) => {
    if (text !== before && textLength(clean(text)) > max) out.set(errorKey(field, lang), `ยาวเกิน ${max} ตัวอักษร`);
  };
  for (const l of LANGS) {
    check('title', l, values.title[l], start.title[l], LIMIT.title);
    values.rules.forEach((r, i) => check(`rule${i + 1}`, l, r.text[l], start.rules[i].text[l], LIMIT.rule));
    check('tip', l, values.tip[l], start.tip[l], LIMIT.tip);
    check('house', l, values.house[l], start.house[l], LIMIT.house);
    values.facts[l].forEach((f, i) => check(`fact${i + 1}`, l, f, start.facts[l][i], LIMIT.fact));
  }
  if (!clean(values.house.th)) out.set(errorKey('house', 'th'), 'ต้องมีชื่อภาษาไทย');
  return out;
}

export function shownFacts(
  facts: Record<Lang, string[]>,
  lang: Lang,
  preview: Pick<AdminStationContent['preview'], 'fallback_lang' | 'card_fact'>,
): string[] {
  const filled = (l: Lang) => facts[l].map(clean).filter(Boolean);
  const own = [lang, preview.fallback_lang, 'th' as const].map(filled).find((list) => list.length);
  return own ?? (preview.card_fact[lang] ? [preview.card_fact[lang]] : []);
}
