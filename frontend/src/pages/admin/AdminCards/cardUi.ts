// Labels and helpers shared by AdminCards and AdminCardEdit (back office: Thai only, strings from the designs
// handoff/design/screens/AdminCards.dc.html and AdminCardEdit.dc.html).
import { useEffect, useState } from 'react';
import type {
  AdminCardContent,
  AdminCardTemplate,
  AdminPlant,
  CardKind,
  CardPart,
  Element,
  GameAssetNeed,
  GameId,
  Lang,
  MascotId,
  PlantChange,
  SeasonStatus,
  Tier,
} from '@bcq/shared';
import { textLength } from '@bcq/shared';
import type { PlantCardProps } from '@/components/PlantCard';
import { cardArt } from '@/assets/manifest';
import { loadLocale } from '@/i18n';
import { isApiError } from '@/api/client';
import { GAME_TH, errorText } from '../_shared/ui';
import type { PillTone } from '../_shared/kit';

export const CHANGE_LABEL: Record<PlantChange, string> = {
  staff: 'เปลี่ยนเองได้',
  needs_art: 'ต้องมีภาพครบชุด',
  fixed: 'คงที่',
};

export const statusPill = (complete: boolean): [string, PillTone] =>
  complete ? ['ข้อมูลครบ', 'ok'] : ['รอข้อมูล', 'neutral'];

export const PART_TH: Record<CardPart, string> = {
  name: 'ชื่อพืช',
  place: 'จุดที่พบในสวน',
  front_fact: 'ข้อเท็จจริงหน้าการ์ด',
  traits: 'ลักษณะ',
  significance: 'ความสำคัญ',
  did_you_know: 'รู้หรือไม่',
  quiz: 'คำถามโบนัส',
  facts: 'ข้อเท็จจริงหน้าสถานี',
  lines: 'บทพูดของมาสคอต',
};
export const LANG_SHORT: Record<Lang, string> = { th: 'ไทย', en: 'EN', zh: '中文' };

export function missingParts(missing: readonly string[], lang: Lang): string[] {
  const parts = missing.filter((k) => k.startsWith(`${lang}.`)).map((k) => k.split('.')[1] as CardPart);
  return [...new Set(parts)].map((part) => PART_TH[part]);
}

export function translationGap(missing: readonly string[]): string {
  const gaps = (['en', 'zh'] as const).filter((l) => missingParts(missing, l).length).map((l) => LANG_SHORT[l]);
  return gaps.length ? `ขาด ${gaps.join(', ')}` : 'ครบ';
}

export function splitName(name: string): { main: string; alias: string } {
  const m = /^(.+?)\s*\((.+)\)$/.exec(name.trim());
  return m ? { main: m[1], alias: m[2] } : { main: name.trim(), alias: '' };
}

const ROW_NAME_MAX = 20;
export const rowName = (name: string) => (textLength(name) > ROW_NAME_MAX ? splitName(name).main : name);

export const KIND_TH: Record<CardKind, string> = {
  hero: 'การ์ดหลัก',
  explorer: 'สำรวจ',
  knowledge: 'ความรู้',
  heritage: 'เฉลิมพระเกียรติ',
  secret: 'ลับ',
};
export const ELEMENT_TH: Record<Element, string> = { forest: 'ป่า', water: 'น้ำ', dry: 'แล้ง' };
export const MASCOT_TH: Record<MascotId, string> = {
  pruk: 'น้องพฤกษ์',
  chompu: 'น้องชมพูนัชร์',
  kulab: 'น้องกุหลาบ',
  cattleya: 'น้องแคทลียา',
  bua: 'น้องบัว',
};
export const LANG_TAB: Record<Lang, { label: string; tag: string }> = {
  th: { label: 'ไทย', tag: 'th' },
  en: { label: 'English', tag: 'en' },
  zh: { label: '中文', tag: 'zh-Hans' },
};

export function seasonLabel(s: { name_th: string; status: SeasonStatus }) {
  if (s.status === 'live') return `${s.name_th} เปิดอยู่`;
  if (s.status === 'ended') return `${s.name_th} จบแล้ว`;
  return `${s.name_th} ฉบับร่าง`;
}

/** Thai label + hint of the pictures a game reads (shared GAME_ASSET_NEEDS keys). */
const NEED_LABEL: Record<string, [string, string]> = {
  'lotuspuzzle:puzzle': ['ภาพสำหรับเรียงภาพ', 'ภาพสี่เหลี่ยมจัตุรัส'],
  'rainforest_ar:leaf': ['AR ใบ', 'PNG โปร่งใส'],
  'rainforest_ar:flower': ['AR ดอก', 'PNG โปร่งใส'],
  'rainforest_ar:fruit': ['AR ผล', 'PNG โปร่งใส'],
  'fb_rainforest:flower': ['ป่าฝน ดอก', 'PNG โปร่งใส'],
  'fb_rainforest:leaf': ['ป่าฝน ใบ', 'PNG โปร่งใส'],
  'fb_rainforest:fruit': ['ป่าฝน ผล', 'PNG โปร่งใส'],
  'fb_rainforest:bract': ['ป่าฝน ใบประดับ', 'PNG โปร่งใส'],
  'fb_spotdiff:spotdiff_original': ['ภาพต้นฉบับ', 'ภาพเดียวกัน ขนาดเท่ากัน'],
  'fb_spotdiff:spotdiff_edited': ['ภาพที่แก้แล้ว', 'ภาพเดียวกัน ขนาดเท่ากัน'],
  'fb_spotdiff:spotdiff_spots': ['จุดที่ต่าง', 'แตะภาพเพื่อวางจุด'],
  'explorer_lens:lens': ['ภาพพืชตัดพื้นหลัง', 'แว่นขยาย PNG โปร่งใส'],
};
export const needLabel = (n: GameAssetNeed): [string, string] => NEED_LABEL[`${n.game}:${n.key}`] ?? [n.key, ''];

/** Needs of the given games, one per upload slot (the AR game and its fallback share leaf/flower/fruit). */
export function distinctNeeds(needs: readonly GameAssetNeed[], games?: GameId[]): GameAssetNeed[] {
  const seen = new Set<string>();
  return needs.filter((n) => (!games || games.includes(n.game)) && !seen.has(n.slots[0]) && !!seen.add(n.slots[0]));
}
export const needFilled = (n: GameAssetNeed, slots: Record<string, string>) => n.slots.some((s) => !!slots[s]);

/** Pictures of games drawn by the graphics team (nothing to upload; GDD v0.3 §8 "ต้องมีภาพครบชุด" / "คงที่"). */
export const STUDIO_LABEL: Partial<Record<GameId, string>> = {
  pitcher: 'ภาพหม้อและแมลง',
  leafseeker: 'โมเดล 3D กอหญ้าและแมลง',
  cottoncatch: 'ภาพปุยฝ้าย หนอน และตะกร้า',
  pipes: 'ภาพท่อและต้นสับปะรดสี',
  rootmaze: 'ภาพรากและเขาวงกต',
  pollinator: 'ภาพดอกและผึ้ง',
  butterfly_ar: 'ภาพผีเสื้อแต่ละชนิด',
  fb_camwater: 'ภาพต้นสำหรับเกมสำรอง',
  fb_frog: 'ภาพใบบัวและกบ',
  fb_orchidmatch: 'ภาพกล้วยไม้สำหรับจับคู่',
  fb_lotusload: 'ภาพบัวรับน้ำหนัก',
};

export const CATEGORY_TH: Record<string, string> = {
  beauty: 'ความงาม',
  clothing: 'เครื่องนุ่งห่ม',
  folk_remedy: 'ยาพื้นบ้าน',
  food: 'อาหาร',
  tools: 'เครื่องใช้',
  rainforest: 'ป่าฝน',
  desert: 'ทะเลทราย',
  wetland: 'พื้นที่ชุ่มน้ำ',
  highland: 'ที่สูง',
};

export const gameName = (g: GameId) => GAME_TH[g] ?? g;
export const gameLabel = (g: GameId) => `เกม${/^[A-Za-z]/.test(gameName(g)) ? ' ' : ''}${gameName(g)}`;

/** "EN CITES II" ⇄ status_iucn + cites (one field in the design) */
export const statusText = (p: Pick<AdminPlant, 'status_iucn' | 'cites'>) =>
  [p.status_iucn, p.cites ? `CITES ${p.cites}` : null].filter(Boolean).join(' ');
export function parseStatus(s: string): { status_iucn: string | null; cites: string | null } {
  const m = /(?:^|[\s·,])CITES\b\s*(.*)$/i.exec(s);
  const head = m ? s.slice(0, m.index) : s;
  const status = head
    .split(/[\s·,]+/)
    .filter(Boolean)
    .join(' ');
  const cites = m ? m[1].split(/[·,]/)[0].trim() : '';
  return { status_iucn: status || null, cites: cites || null };
}

/** sample ATK of the preview per tier (medium row of the ATK table: steps 4/6/8/9/10) */
export const SAMPLE_ATK: Record<Tier, number | null> = {
  seedling: 400,
  common: 1000,
  rare: 1500,
  epic: 1750,
  legend: 2000,
  heritage: null,
};
export const TIER_TH: Record<Tier, string> = {
  seedling: 'ต้นกล้า',
  common: 'ใบเขียว',
  rare: 'ช่อดอก',
  epic: 'บานสะพรั่ง',
  legend: 'ตำนานพฤกษ์',
  heritage: 'เฉลิมพระเกียรติ',
};

export interface PreviewText {
  names: Record<Lang, string>;
  places: Record<Lang, string>;
  content: Record<Lang, AdminCardContent>;
  sci: string;
  status: { status_iucn: string | null; cites: string | null };
  element: Element | null;
}

/** PlantCard props of the editor preview (empty language → Thai, like the player's fallback). */
export function previewProps(
  t: AdminCardTemplate,
  x: PreviewText,
  lang: Lang,
  tier: Tier,
): Omit<PlantCardProps, 'width'> {
  const pick = (r: Record<Lang, string>) => r[lang]?.trim() || r.th || '';
  const c = (f: keyof AdminCardContent) => x.content[lang]?.[f]?.trim() || x.content.th[f] || undefined;
  const heritage = t.kind === 'heritage';
  return {
    cardName: pick(x.names),
    sci: x.sci,
    status: x.status.status_iucn,
    cites: x.status.cites,
    station: pick(x.places) || undefined,
    fact: c('front_fact'),
    tier: heritage ? 'heritage' : tier,
    atk: heritage ? null : SAMPLE_ATK[tier],
    collectOnly: t.kind === 'knowledge' || t.kind === 'secret',
    no: t.card_no,
    art: cardArt(t.art_url),
    element: x.element,
    lang,
    back: {
      traits: c('traits'),
      significance: c('significance'),
      statusText: statusText(x.status),
      location: pick(x.places) || undefined,
      didYouKnow: c('did_you_know'),
    },
  };
}

/** Player locale files for the preview language (the card's labels: tier name, back headings). */
export function useLocaleReady(lang: Lang) {
  const [ready, setReady] = useState<Lang | null>(null);
  useEffect(() => {
    let live = true;
    loadLocale(lang)
      .catch(() => undefined)
      .then(() => live && setReady(lang));
    return () => {
      live = false;
    };
  }, [lang]);
  return ready === lang;
}

/** Thai text of a back-office error code of this area (falls back to the shared messages). */
export const CARD_ERRORS: Record<string, string> = {
  SEASON_ENDED: 'ฤดูกาลนี้จบแล้ว แก้ไขไม่ได้',
  SEASON_LIVE: 'ฤดูกาลเผยแพร่แล้ว เปลี่ยนพืชหรือเลขการ์ดไม่ได้',
  SEASON_NOT_READY: 'ยังเผยแพร่ไม่ได้ ข้อมูลต้องครบทุกใบและมีพืชครบทุกสถานี',
  ANOTHER_SEASON_LIVE: 'มีฤดูกาลอื่นเปิดอยู่ โหลดหน้านี้ใหม่แล้วลองอีกครั้ง',
  BAD_TRANSITION: 'เปลี่ยนสถานะฤดูกาลแบบนี้ไม่ได้',
  END_IN_PAST: 'วันจบต้องไม่ใช่วันที่ผ่านมาแล้ว',
  DATES_ORDER: 'วันจบต้องไม่ก่อนวันเริ่ม',
  PLANT_FIXED: 'สถานีนี้พืชคงที่ ถ้าเปลี่ยนต้องให้นักพัฒนาทำเกมใหม่',
  NEEDS_ART: 'ต้องยืนยันว่าทีมกราฟิกเตรียมภาพของเกมครบแล้ว',
  PLANT_IN_USE: 'พืชนี้อยู่สถานีอื่นในฤดูกาลนี้แล้ว',
  PLANT_EXISTS: 'มีพืชชื่อวิทยาศาสตร์นี้แล้ว',
  PLANT_NOT_FOUND: 'ไม่พบพืชนี้',
  CARD_NOT_FOUND: 'ไม่พบการ์ดนี้',
  FRONT_FACT_TOO_LONG: 'ข้อความหน้าการ์ดยาวเกิน 60 ตัวอักษร',
  QUIZ_INCOMPLETE: 'คำถามโบนัสยังไม่ครบ ต้องมีคำถามและตัวเลือกครบทุกข้อ (หรือเว้นว่างทั้งภาษา)',
  QUIZ_ANSWER: 'ตัวเลือกที่ถูกไม่อยู่ในรายการ',
  REVIEWER_REQUIRED: 'ใส่ชื่อผู้ตรวจคำแปลก่อน',
  TRANSLATION_INCOMPLETE: 'คำแปลภาษานี้ยังไม่ครบ',
  SLOT_NOT_USED: 'เกมของการ์ดนี้ไม่ได้ใช้ภาพนี้',
  CATEGORY_NOT_USED: 'หมวดนี้ไม่มีในเกมของการ์ดนี้',
  ITEM_LABEL: 'ทุกรายการต้องมีชื่อภาษาไทย',
  ITEM_DUPLICATE: 'มีรายการซ้ำ',
  IMAGE_INVALID: 'ไฟล์ภาพไม่ถูกต้อง ใช้ JPEG, PNG หรือ WebP',
  TOO_LARGE: 'ไฟล์ใหญ่เกินกำหนด',
  POINTS_INVALID: 'จุดที่ต่างไม่ถูกต้อง',
};

export function cardErrorText(e: unknown): string {
  if (isApiError(e) && CARD_ERRORS[e.code]) {
    const d = e.details as { lang?: string } | undefined;
    if (e.code === 'QUIZ_INCOMPLETE' && d?.lang)
      return `${CARD_ERRORS[e.code]} ${LANG_TAB[d.lang as Lang]?.label ?? d.lang}`;
    if (e.code === 'FRONT_FACT_TOO_LONG' && d?.lang)
      return `${CARD_ERRORS[e.code]} ${LANG_TAB[d.lang as Lang]?.label ?? d.lang}`;
    return CARD_ERRORS[e.code];
  }
  return errorText(e);
}
