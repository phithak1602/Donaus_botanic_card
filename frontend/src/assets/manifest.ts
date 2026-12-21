// The one place that maps image names to files (handoff/assets/ASSETS-STATUS.md).
// Files in frontend/public/assets/images keep their names when real art replaces a placeholder: no code change.
import { runtimeConfig } from '@/app/config';

const base = () => runtimeConfig().assetsBase.replace(/\/$/, '');
export const img = (name: string) => `${base()}/images/${name}.webp`;

export const IMG = {
  ant: img('ant'),
  bee: img('bee'),
  bfly_blue: img('bfly_blue'),
  bfly_orange: img('bfly_orange'),
  // hard mode's 4th butterfly (2026-12-08): bfly_blue recoloured into a file, a CSS filter on the SVG <image> does
  // nothing in iPhone Safari, so the pink ones showed blue there
  bfly_pink: img('bfly_pink'),
  bfly_yellow: img('bfly_yellow'),
  bg_cottonsoil: img('bg_cottonsoil'),
  bg_greenhouse: img('bg_greenhouse'),
  bg_lily: img('bg_lily'),
  bg_nightdesert: img('bg_nightdesert'),
  bg_orchid_house: img('bg_orchid_house'),
  bg_pond: img('bg_pond'),
  bg_rainforest: img('bg_rainforest'),
  bg_rootsoil: img('bg_rootsoil'),
  bg_spotdiff: img('bg_spotdiff'),
  bg_start: img('bg_start'),
  basket: img('basket'),
  boll_closed: img('boll_closed'),
  boll_open: img('boll_open'),
  bolt: img('bolt'),
  bromeliad: img('bromeliad'),
  cactus: img('cactus'),
  camera: img('camera'),
  card_golden_barrel: img('card_golden_barrel'),
  card_kerriodoxa_palm: img('card_kerriodoxa_palm'),
  card_phanera_golden_leaf: img('card_phanera_golden_leaf'),
  card_vanilla_siamensis: img('card_vanilla_siamensis'),
  card_victoria_lily: img('card_victoria_lily'),
  // station cards 1-6 (migration 011, 2026-12-08): the game's plant picture on card paper, the lotus painting for 6
  card_s1_nepenthes: img('card_s1_nepenthes'),
  card_s2_horsetail: img('card_s2_horsetail'),
  card_s3_cotton: img('card_s3_cotton'),
  card_s4_thanaka: img('card_s4_thanaka'),
  card_s5_bromeliad: img('card_s5_bromeliad'),
  card_s6_waterlily: img('card_s6_waterlily'),
  cardback: img('cardback'),
  coin: img('coin'),
  cotton_plant: img('cotton_plant_v2'),
  fern: img('fern'),
  fly: img('fly'),
  frog: img('frog'),
  grasstree: img('grasstree'),
  hab_desert: img('hab_desert'),
  hab_highland: img('hab_highland'),
  hab_rainforest: img('hab_rainforest'),
  hab_wetland: img('hab_wetland'),
  horsetail: img('horsetail'),
  leaf: img('leaf'),
  // rainforest AR (station 8) pieces until staff upload cut-outs (2026-12-08, owner: the shapes did not look good):
  // leaf / boll_closed recoloured to a golden leaf and a palm fruit
  leaf_gold: img('leaf_gold'),
  kerri_fruit: img('kerri_fruit'),
  lilypad: img('lilypad'),
  magnifier: img('magnifier'),
  map_greenhouses: img('map_greenhouses'),
  // the park map drawn by the owner (2026-12-08); replaced on the map page by map_greenhouse, kept for now
  map_park: img('map_park'),
  // the map page: the glasshouse area drawn from OpenStreetMap (tools/greenhouse-map.mjs, owner 2026-12-09)
  map_greenhouse: img('map_greenhouse'),
  mascot_bua: img('mascot_bua'),
  mascot_cattleya: img('mascot_cattleya'),
  mascot_chompu: img('mascot_chompu'),
  mascot_kulab: img('mascot_kulab'),
  mascot_pruk: img('mascot_pruk'),
  orchid: img('orchid'),
  pipe_corner: img('pipe_corner'),
  pipe_straight: img('pipe_straight'),
  pitcher: img('pitcher'),
  placeholder_card_art: img('placeholder_card_art'),
  pot: img('pot'),
  rainleaf: img('rainleaf'),
  rank_bush: img('rank_bush'),
  rank_bush_s: img('rank_bush_s'),
  rank_king: img('rank_king'),
  rank_king_s: img('rank_king_s'),
  rank_seed: img('rank_seed'),
  rank_seed_s: img('rank_seed_s'),
  rank_sprout: img('rank_sprout'),
  rank_sprout_s: img('rank_sprout_s'),
  rank_tree: img('rank_tree'),
  rank_tree_s: img('rank_tree_s'),
  rock: img('rock'),
  sparkle: img('sparkle'),
  st_card: img('st_card'),
  st_clock: img('st_clock'),
  st_closed: img('st_closed'),
  st_offline: img('st_offline'),
  st_qr: img('st_qr'),
  st_replay: img('st_replay'),
  stopwatch: img('stopwatch'),
  swords: img('swords'),
  thanaka: img('thanaka'),
  trophy: img('trophy'),
  weed: img('weed'),
  worm: img('worm'),
} as const;

export type ImageName = keyof typeof IMG;

/** Card art uploaded by staff (card_templates.art_url); empty → placeholder (ASSETS-STATUS §3). */
export function cardArt(url?: string | null): string {
  if (!url) return IMG.placeholder_card_art;
  if (/^(https?:|data:|blob:|\/)/.test(url)) return url;
  return `${runtimeConfig().uploadsBase.replace(/\/$/, '')}/${url}`;
}

export type MascotId = 'pruk' | 'chompu' | 'kulab' | 'cattleya' | 'bua';
export type MascotMood = 'greet' | 'explain' | 'happy' | 'encourage' | 'warn' | 'celebrate';

/** Mascot art: mood pose (mascot_<id>_<mood>.webp) when it exists, else the base pose (via <GameImage> fallback). */
export function mascotSrc(id: MascotId, mood?: MascotMood) {
  return mood ? img(`mascot_${id}_${mood}`) : img(`mascot_${id}`);
}

/** What to show when an image fails to load (ASSETS-STATUS §3). */
export function fallbackFor(src: string): string | null {
  const m = /mascot_(pruk|chompu|kulab|cattleya|bua)_[a-z]+\.webp$/.exec(src);
  if (m) return img(`mascot_${m[1]}`);
  if (/\/uploads\//.test(src) || /card_[a-z0-9_]+\.webp$/.test(src)) return IMG.placeholder_card_art;
  if (/spotdiff_.*_[ab]\.webp$/.test(src)) return IMG.bg_spotdiff;
  return null;
}
