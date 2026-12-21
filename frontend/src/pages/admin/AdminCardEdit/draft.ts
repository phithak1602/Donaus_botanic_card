import type { AdminCardContent, AdminCardPatch, AdminCardTemplate, AdminGameItem, Element, Lang } from '@bcq/shared';
import { CONTENT_FIELDS, cardMissing } from '@bcq/shared';
import { parseStatus, statusText } from '../AdminCards/cardUi';

export interface Draft {
  sci: string;
  family: string;
  status: string;
  element: Element | '';
  names: Record<Lang, string>;
  places: Record<Lang, string>;
  content: Record<Lang, AdminCardContent>;
  quiz: Record<Lang, { q: string; choices: string[] }>;
  facts: Record<Lang, string[]>;
  lines: Record<Lang, string>;
  items: AdminGameItem[];
  spots: { x: number; y: number }[];
  trReviewer: string;
}

export const LANGS: readonly Lang[] = ['th', 'en', 'zh'];

const per = <T>(f: (l: Lang) => T): Record<Lang, T> => ({ th: f('th'), en: f('en'), zh: f('zh') });

function parseSpots(v: string | undefined): { x: number; y: number }[] {
  try {
    const a = JSON.parse(v ?? '[]');
    return Array.isArray(a) ? a.filter((p) => p && typeof p.x === 'number' && typeof p.y === 'number') : [];
  } catch {
    return [];
  }
}

export function fromTemplate(t: AdminCardTemplate): Draft {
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
    trReviewer: t.translation_reviewer ?? '',
  };
}

function quizOut(d: Draft) {
  const all = LANGS.flatMap((l) => [d.quiz[l].q, ...d.quiz[l].choices]).map((s) => s.trim());
  if (all.every((s) => !s)) return null;
  return { ...per((l) => ({ q: d.quiz[l].q.trim(), choices: d.quiz[l].choices.map((c) => c.trim()) })), answer: 0 };
}

export function toPatch(d: Draft, t: AdminCardTemplate, initial: Draft): AdminCardPatch {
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
    translation_reviewer: d.trReviewer.trim() || null,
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

export function missingOf(d: Draft, t: AdminCardTemplate): string[] {
  return cardMissing({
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
