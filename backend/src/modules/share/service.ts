// Data for the public share images/pages. Only what the image shows is read; no phone, no age, no serial.
// PDPA: the nickname is shown only for adult players whose nickname is not reported/replaced (under-15 → none).
import type { CardKind, Lang, Mode, RunStatus, Settings, Tier } from '@bcq/shared';
import { one, type Db } from '../../db';
import { notFound } from '../../lib/errors';
import { Lru } from '../../lib/lru';
import { defaultTier, langOrder, pickLang } from '../stations/content';
import { stationRows } from '../stations/service';
import { spotRows } from '../explore/service';
import { bestBy, shareLinks, tierOf } from '../runs/summary';
import { label, renderCardImage, renderRunImage, tierLabel, type CardImageData, type RunImageData } from './render';

/** Rendered PNGs keyed by everything they show (a card upgrade or a new play gives a new key). */
const cache = new Lru<Buffer>(100);
export const clearShareCache = () => cache.clear();

interface OwnerCols {
  nickname: string;
  nickname_status: 'ok' | 'reported' | 'replaced';
  age_group: 'adult' | 'under15';
  deleted_at: Date | null;
}
const ownerName = (u: OwnerCols): string | null => (u.age_group === 'adult' && u.nickname_status === 'ok' ? u.nickname : null);

type Names = { th: string | null; en: string | null; zh: string | null };
const pick = (order: Lang[], n: Names) => pickLang(order, (l) => n[l]) ?? n.th ?? '';

// ── card ────────────────────────────────────────────────────────────────────────────────────

interface CardShareRow extends OwnerCols {
  id: number;
  best_step: number | null;
  atk: number | null;
  tier: Tier | null;
  upgraded_at: Date | null;
  kind: CardKind;
  card_no: string;
  art_url: string | null;
  tpl_updated: Date;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
  scientific: string;
  season_th: string;
  season_en: string | null;
  season_zh: string | null;
}

/** What the card image shows (exported for tests). */
export async function cardShareData(db: Db, cardId: number, lang: Lang, s: Settings): Promise<{ data: CardImageData; key: string }> {
  const r = await one<CardShareRow>(
    db,
    `SELECT uc.id, uc.best_step, uc.atk, uc.tier, uc.upgraded_at, t.kind, t.card_no, t.art_url, t.updated_at AS tpl_updated,
            p.name_th, p.name_en, p.name_zh, p.scientific,
            se.name_th AS season_th, se.name_en AS season_en, se.name_zh AS season_zh,
            u.nickname, u.nickname_status, u.age_group, u.deleted_at
       FROM user_cards uc
       JOIN card_templates t ON t.id = uc.template_id
       JOIN plants p ON p.id = t.plant_id
       JOIN seasons se ON se.id = uc.season_id
       JOIN users u ON u.id = uc.user_id
      WHERE uc.id = ?`,
    [cardId],
  );
  // a deleted account's cards are not shared any more
  if (!r || r.deleted_at) throw notFound('CARD_NOT_FOUND');
  const order = langOrder(lang, s);
  const tier = r.tier ?? defaultTier(r.kind);
  const data: CardImageData = {
    lang,
    name: pick(order, { th: r.name_th, en: r.name_en, zh: r.name_zh }),
    sci: r.scientific,
    tier,
    atk: r.atk == null ? null : Number(r.atk),
    step: r.best_step == null ? null : Number(r.best_step),
    no: r.card_no,
    art: r.art_url,
    seasonName: pick(order, { th: r.season_th, en: r.season_en, zh: r.season_zh }) || null,
    owner: ownerName(r),
  };
  const key = ['card', r.id, lang, data.atk, tier, data.step, r.upgraded_at ? new Date(r.upgraded_at).getTime() : 0, new Date(r.tpl_updated).getTime(), data.owner ?? ''].join('|');
  return { data, key };
}

export async function cardPng(db: Db, cardId: number, lang: Lang, s: Settings): Promise<Buffer> {
  const { data, key } = await cardShareData(db, cardId, lang, s);
  const hit = cache.get(key);
  if (hit) return hit;
  const png = await renderCardImage(data);
  cache.set(key, png);
  return png;
}

// ── run ─────────────────────────────────────────────────────────────────────────────────────

interface RunShareRow extends OwnerCols {
  id: number;
  season_id: number;
  play_mode: Mode;
  play_date: string;
  run_score: number;
  status: RunStatus;
  season_th: string;
  season_en: string | null;
  season_zh: string | null;
}

async function runData(db: Db, runId: number, lang: Lang, s: Settings): Promise<{ data: RunImageData; key: string }> {
  const r = await one<RunShareRow>(
    db,
    `SELECT r.id, r.season_id, r.play_mode, DATE_FORMAT(r.play_date, '%Y-%m-%d') AS play_date, r.run_score, r.status,
            se.name_th AS season_th, se.name_en AS season_en, se.name_zh AS season_zh,
            u.nickname, u.nickname_status, u.age_group, u.deleted_at
       FROM runs r JOIN seasons se ON se.id = r.season_id JOIN users u ON u.id = r.user_id
      WHERE r.id = ?`,
    [runId],
  );
  if (!r || r.deleted_at || r.status === 'refunded') throw notFound('RUN_NOT_FOUND');
  const seasonId = Number(r.season_id);
  const [stations, spots, byStation, bySpot] = await Promise.all([
    stationRows(db, seasonId),
    spotRows(db, seasonId),
    bestBy(db, runId, 'station_id'),
    bestBy(db, runId, 'spot_id'),
  ]);
  const order = langOrder(lang, s);
  const stationTiers = stations.map((st) => tierOf(byStation.get(Number(st.id)), s));
  const data: RunImageData = {
    lang,
    runScore: Number(r.run_score),
    stationsPassed: stationTiers.filter((t) => t != null).length,
    stationsTotal: stations.length,
    stationTiers,
    explorerFound: spots.filter((sp) => tierOf(bySpot.get(Number(sp.id)), s) != null).length,
    explorerTotal: spots.length,
    modeLabel: label(lang, `common_${r.play_mode}`),
    seasonName: pick(order, { th: r.season_th, en: r.season_en, zh: r.season_zh }) || null,
    date: r.play_date,
    owner: ownerName(r),
  };
  const key = ['run', r.id, lang, data.runScore, stationTiers.map((t) => t ?? '-').join(','), data.explorerFound, data.owner ?? ''].join('|');
  return { data, key };
}

export async function runPng(db: Db, runId: number, lang: Lang, s: Settings): Promise<Buffer> {
  const { data, key } = await runData(db, runId, lang, s);
  const hit = cache.get(key);
  if (hit) return hit;
  const png = await renderRunImage(data);
  cache.set(key, png);
  return png;
}

// ── share pages (og:image for social previews; people are sent on to the app) ──────────────────────

const esc = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&#39;', '"': '&quot;' })[c]!);

function page(o: { title: string; description: string; image: string; url: string; appUrl: string; lang: Lang }): string {
  const t = esc(o.title);
  const d = esc(o.description);
  return `<!DOCTYPE html>
<html lang="${o.lang === 'zh' ? 'zh-Hans' : o.lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t}</title>
<meta name="description" content="${d}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Botanic Card Quest">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:image" content="${esc(o.image)}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:url" content="${esc(o.url)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${esc(o.image)}">
<meta http-equiv="refresh" content="0; url=${esc(o.appUrl)}">
</head><body><p><a href="${esc(o.appUrl)}">Botanic Card Quest</a></p></body></html>`;
}

export async function cardPage(db: Db, cardId: number, lang: Lang, s: Settings, appUrl: string): Promise<string> {
  const { data } = await cardShareData(db, cardId, lang, s);
  const links = shareLinks('card', cardId);
  const sep = lang === 'zh' ? '，' : lang === 'en' ? ', ' : ' ';
  const atk = data.atk != null ? `${sep}ATK ${data.atk.toLocaleString('en-US')}` : '';
  return page({
    title: `${data.name}${sep}${tierLabel(lang, data.tier)}${atk}`,
    description: `${data.sci}${data.seasonName ? `${sep}${data.seasonName}` : ''} | Botanic Card Quest`,
    image: `${links.image}?lang=${lang}`,
    url: links.page,
    appUrl,
    lang,
  });
}

export async function runPage(db: Db, runId: number, lang: Lang, s: Settings, appUrl: string): Promise<string> {
  const { data } = await runData(db, runId, lang, s);
  const links = shareLinks('run', runId);
  return page({
    title: `${label(lang, 'runcomplete_run_score')} ${data.runScore.toLocaleString('en-US')} | Botanic Card Quest`,
    description: [`${data.stationsPassed}/${data.stationsTotal}`, data.seasonName, data.date].filter(Boolean).join(lang === 'zh' ? '，' : lang === 'en' ? ', ' : ' '),
    image: `${links.image}?lang=${lang}`,
    url: links.page,
    appUrl,
    lang,
  });
}
