// PlantCard built from the owner's template (handoff/card-template/, 1200×1680 px, 63×88 mm).
// Everything is laid out in template pixels and the whole card is scaled to `width` (never re-laid out).
// Props keep the design's names (cardName, sci, status, station, fact, tier, atk, no, art, element, side).
import '@fontsource/sarabun/400.css';
import '@fontsource/sarabun/400-italic.css';
import '@fontsource/sarabun/600.css';
import './plantCard.css';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { Lang, Tier } from '@bcq/shared';
import { LANG_TAG } from '@/i18n';
import { IMG } from '@/assets/manifest';
import { GameImage } from '../GameImage';
import { ART_BG, INK, TIER_LABEL_KEY, badgeFor, frameSrc, habitatSrc, normElement, shineSrc } from './cardAssets';
import { TierSymbols } from './TierSymbols';
import { useFitText } from './useFitText';
import { useTilt } from './useTilt';

export const CARD_W = 1200;
export const CARD_H = 1680;

export interface PlantCardBack {
  traits?: string;
  significance?: string;
  /** "สถานภาพ" sentence (IUCN/CITES explained) */
  statusText?: string;
  location?: string;
  didYouKnow?: string;
  earnedAt?: string;
  serial?: string;
}

export interface PlantCardProps {
  cardName: string;
  sci?: string;
  /** IUCN code (LC/NT/VU/EN/VU (TH)) or cultivated/hybrid */
  status?: string | null;
  /** CITES appendix, e.g. "II" */
  cites?: string | null;
  /** station bar, left side, e.g. "สถานี 7 · พืชทนแล้ง" */
  station?: string;
  /** step 0–10 shown at the right of the station bar */
  step?: number | null;
  fact?: string;
  tier: Tier;
  atk?: number | null;
  /** no ATK on this card (knowledge / secret kinds, 04 §3): the ATK slot shows "collect only" like heritage */
  collectOnly?: boolean;
  /** card number, e.g. "No.07/10" or "E1" */
  no?: string;
  art?: string | null;
  /** forest | water | dry (or the design's ป่า | น้ำ | แล้ง) */
  element?: string | null;
  side?: 'front' | 'back' | 'cover';
  back?: PlantCardBack;
  /** rendered width in CSS px (height = width × 1.4) */
  width?: number;
  /** holo / foil effects (off in lists with many cards) */
  effects?: boolean;
  style?: CSSProperties;
  className?: string;
  /** render in this language instead of the current one (Game Lab shows all 3 side by side) */
  lang?: Lang;
}

const abs = (x: number, y: number, w: number, h: number): CSSProperties => ({ position: 'absolute', left: x, top: y, width: w, height: h, boxSizing: 'border-box' });
/** rough width of a pill label at 40 px */
const c2w = (s: string) => Math.round(s.length * 26);
const PROMPT = "Prompt, 'Noto Sans SC', sans-serif";
const SARABUN = "Sarabun, 'Noto Sans SC', sans-serif";

export function PlantCard(p: PlantCardProps) {
  const { t } = useTranslation(undefined, { lng: p.lang });
  const width = p.width ?? 240;
  const scale = width / CARD_W;
  const side = p.side ?? 'front';
  const tier = p.tier;
  const heritage = tier === 'heritage' || !!p.collectOnly;
  const effects = p.effects !== false;
  const holo = effects && (tier === 'legend' || tier === 'heritage');
  const foil = effects && tier === 'epic';
  // template shine (screen blend) sits on the frame but under the text so names stay readable
  const shine = effects && tier !== 'seedling' && tier !== 'common';
  const tiltRef = useTilt<HTMLDivElement>(holo);
  const el = normElement(p.element);
  const tierName = t(TIER_LABEL_KEY[tier]);
  const aria = `${p.cardName} · ${tierName}${!heritage && p.atk != null ? ` · ATK ${p.atk}` : ''}`;

  return (
    <div
      ref={tiltRef}
      data-testid="plant-card"
      data-tier={tier}
      lang={p.lang ? LANG_TAG[p.lang] : undefined}
      role="img"
      aria-label={aria}
      className={p.className}
      style={{ position: 'relative', width, height: width * 1.4, flexShrink: 0, ...p.style }}
    >
      <div style={{ position: 'absolute', left: 0, top: 0, width: CARD_W, height: CARD_H, transform: `scale(${scale})`, transformOrigin: '0 0', borderRadius: 64, overflow: 'hidden' }}>
        {side === 'cover' ? <Cover /> : side === 'back' ? <Back {...p} tierName={tierName} shine={shine} /> : <Front {...p} el={el} tierName={tierName} shine={shine} />}
        {foil && side === 'front' ? <div className="pc-foil" /> : null}
        {holo && side !== 'cover' ? <div className="pc-holo" /> : null}
      </div>
    </div>
  );
}

function Front(p: PlantCardProps & { el: ReturnType<typeof normElement>; tierName: string; shine: boolean }) {
  const { t } = useTranslation(undefined, { lng: p.lang });
  const heritage = p.tier === 'heritage' || !!p.collectOnly;
  // status badges from the template; codes without a template badge (CR, DD, CITES I …) get a pill in the same place
  const codes = [p.status, p.cites ? `CITES ${p.cites.replace(/^CITES\s*/, '')}` : null].filter(Boolean) as string[];
  const marks = codes.map((c) => ({ c, b: badgeFor(c) }));
  const badgeW = marks.reduce((w, m) => w + (m.b ? m.b.w : 44 + c2w(m.c)), 0) + Math.max(0, marks.length - 1) * 12;
  const nameRef = useFitText<HTMLDivElement>([p.cardName], 98, 50);
  const sciRef = useFitText<HTMLDivElement>([p.sci, badgeW], 55, 34);
  const factRef = useFitText<HTMLDivElement>([p.fact], 57, 38, true);
  const stationRef = useFitText<HTMLSpanElement>([p.station], 50, 32);
  const rightEdge = 1121;
  return (
    <>
      <div style={{ ...abs(79, 297, 1042, 749), background: ART_BG[p.tier], display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 30, overflow: 'hidden' }}>
        {p.art ? (
          <GameImage src={p.art} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        ) : (
          <img src={IMG.leaf} alt="" style={{ width: 380, height: 380, objectFit: 'contain', opacity: 0.85 }} />
        )}
      </div>
      <img src={frameSrc(p.tier)} alt="" draggable={false} style={{ ...abs(0, 0, CARD_W, CARD_H), display: 'block' }} />
      {p.shine ? <div className="pc-shine" style={{ backgroundImage: `url(${shineSrc()})` }} /> : null}
      <div ref={nameRef} style={{ ...abs(79, 80, 900, 113), fontFamily: PROMPT, fontWeight: 700, fontSize: 98, lineHeight: '113px', color: INK.name, whiteSpace: 'nowrap', overflow: 'hidden' }}>
        {p.cardName}
      </div>
      {p.el ? (
        <img src={habitatSrc(p.el)} alt={t({ forest: 'duelpick_forest', water: 'common_water', dry: 'common_dry' }[p.el])} style={abs(1001, 77, 120, 120)} />
      ) : null}
      <div ref={sciRef} style={{ ...abs(79, 205, rightEdge - 79 - badgeW - 24, 72), fontFamily: SARABUN, fontStyle: 'italic', fontSize: 55, lineHeight: '72px', color: INK.sci, whiteSpace: 'nowrap', overflow: 'hidden' }}>
        {p.sci}
      </div>
      <div style={{ position: 'absolute', right: CARD_W - rightEdge, top: 207, height: 69, display: 'flex', gap: 12 }}>
        {marks.map((m) =>
          m.b ? (
            <img key={m.c} src={m.b.src} alt={m.c} style={{ width: m.b.w, height: 69 }} />
          ) : (
            <span key={m.c} style={{ height: 69, padding: '0 22px', borderRadius: 35, background: '#1B3B2B', color: '#FFFDF8', fontFamily: PROMPT, fontWeight: 700, fontSize: 40, display: 'inline-flex', alignItems: 'center', boxSizing: 'border-box', whiteSpace: 'nowrap' }}>
              {m.c}
            </span>
          ),
        )}
      </div>
      <div style={{ ...abs(79, 1064, 1042, 78), display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 30px', gap: 20, fontFamily: PROMPT, fontWeight: 500, fontSize: 50, color: '#FFFFFF' }}>
        <span ref={stationRef} style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden' }}>
          {p.station}
        </span>
        {p.step != null ? <span style={{ color: INK.stepText, whiteSpace: 'nowrap' }}>{t('plantcard_step', { n: p.step })}</span> : null}
      </div>
      <div ref={factRef} style={{ ...abs(79, 1160, 1042, 264), fontFamily: SARABUN, fontSize: 57, lineHeight: 1.4, color: INK.fact, overflow: 'hidden' }}>
        {p.fact}
      </div>
      <div style={{ position: 'absolute', left: 79, top: 1484, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <TierSymbols tier={p.tier} />
        <span style={{ fontFamily: PROMPT, fontWeight: 600, fontSize: 52, lineHeight: '64px', color: INK.tierName, whiteSpace: 'nowrap' }}>{p.tierName}</span>
      </div>
      {p.no ? (
        <span style={{ position: 'absolute', left: 79, top: 1590, fontFamily: PROMPT, fontWeight: 600, fontSize: 30, lineHeight: '36px', color: '#7A7F76', pointerEvents: 'none' }}>{p.no}</span>
      ) : null}
      {heritage ? (
        <span style={{ position: 'absolute', right: CARD_W - rightEdge, top: 1530, height: 72, display: 'flex', alignItems: 'center', fontFamily: PROMPT, fontWeight: 700, fontSize: 52, color: INK.heritageLabel, whiteSpace: 'nowrap' }}>
          {t('signscan_collect_only_not_for_duels')}
        </span>
      ) : (
        <div style={{ position: 'absolute', right: CARD_W - rightEdge, top: 1459, height: 144, display: 'flex', alignItems: 'baseline', gap: 22 }}>
          <span style={{ fontFamily: PROMPT, fontWeight: 700, fontSize: 50, color: INK.atkLabel }}>ATK</span>
          <span style={{ fontFamily: PROMPT, fontWeight: 700, fontSize: 144, lineHeight: '144px', color: INK.atk, letterSpacing: -2 }}>{p.atk != null ? p.atk.toLocaleString('en-US') : '—'}</span>
        </div>
      )}
    </>
  );
}

function Back(p: PlantCardProps & { tierName: string; shine: boolean }) {
  const { t } = useTranslation(undefined, { lng: p.lang });
  const b = p.back ?? {};
  const status = b.statusText ?? [p.status, p.cites ? `CITES ${p.cites.replace(/^CITES\s*/, '')}` : null].filter(Boolean).join(', ');
  const rows: [string, string | undefined][] = [
    ['plantcard_back_traits', b.traits],
    ['plantcard_back_significance', b.significance],
    ['plantcard_back_status', status || undefined],
    ['plantcard_back_location', b.location ?? p.station],
  ].filter(([, v]) => v) as [string, string][];
  // a card without its back texts yet still says something: the front fact goes in the "did you know" box
  const note = b.didYouKnow ?? (!b.traits && !b.significance ? p.fact : undefined);
  const panel = p.tier === 'heritage' ? '#F8F3FF' : p.tier === 'legend' ? '#FFF7E6' : '#FFFAF0';
  // the name wraps to 2 lines and shrinks to fit instead of being cut with "…"
  const nameRef = useFitText<HTMLDivElement>([p.cardName], 72, 44, true);
  const sciRef = useFitText<HTMLDivElement>([p.sci], 48, 32);
  const bodyRef = useFitText<HTMLDivElement>([JSON.stringify(b), p.station, p.status, p.fact], 54, 34, true);
  return (
    <>
      <img src={frameSrc(p.tier)} alt="" draggable={false} style={{ ...abs(0, 0, CARD_W, CARD_H), display: 'block' }} />
      {/* cover the front-only parts of the frame (art window, station bar) with the panel colour */}
      <div style={{ ...abs(60, 60, 1080, 1560), borderRadius: 44, background: panel }} />
      {p.shine ? <div className="pc-shine" style={{ backgroundImage: `url(${shineSrc()})` }} /> : null}
      <div style={{ ...abs(100, 70, 1000, 290), display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
        <div ref={nameRef} style={{ maxHeight: 220, fontFamily: PROMPT, fontWeight: 700, fontSize: 72, lineHeight: 1.5, color: INK.name, overflow: 'hidden', overflowWrap: 'anywhere' }}>
          {p.cardName}
        </div>
        <div ref={sciRef} style={{ marginTop: 6, fontFamily: SARABUN, fontStyle: 'italic', fontSize: 48, lineHeight: '64px', color: INK.sci, whiteSpace: 'nowrap', overflow: 'hidden', flexShrink: 0 }}>
          {p.sci}
        </div>
      </div>
      <div style={{ ...abs(100, 368, 1000, 6), borderRadius: 3, background: '#2F7D4A', opacity: 0.35 }} />
      <div ref={bodyRef} style={{ ...abs(100, 400, 1000, 1020), display: 'flex', flexDirection: 'column', gap: 0, fontFamily: SARABUN, fontSize: 54, lineHeight: 1.35, color: INK.fact, overflow: 'hidden' }}>
        {rows.map(([k, v], i) => (
          <div key={k} style={{ padding: '0.45em 0', borderTop: i ? '3px solid rgba(47,125,74,0.18)' : 'none' }}>
            <div style={{ fontFamily: PROMPT, fontWeight: 700, fontSize: '0.78em', lineHeight: 1.2, color: '#2F7D4A', marginBottom: '0.15em' }}>{t(k)}</div>
            <div>{v}</div>
          </div>
        ))}
        {note ? (
          <div style={{ marginTop: '0.5em', background: '#F6EDCF', border: '6px solid #0E2419', borderRadius: 36, padding: '0.45em 0.6em' }}>
            <div style={{ fontFamily: PROMPT, fontWeight: 700, fontSize: '0.78em', lineHeight: 1.2, color: '#9A7A12', marginBottom: '0.15em' }}>{t('carddetail_did_you_know')}</div>
            <div>{note}</div>
          </div>
        ) : null}
      </div>
      <div style={{ ...abs(100, 1440, 1000, 170), display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 8, fontFamily: PROMPT, fontWeight: 600, fontSize: 40, color: '#55685C' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <TierSymbols tier={p.tier} size={32} />
          <span style={{ color: INK.tierName }}>{p.tierName}</span>
          {p.step != null ? <span>{t('plantcard_step', { n: p.step })}</span> : null}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
          <span>{b.earnedAt ?? ''}</span>
          <span style={{ fontFamily: 'monospace', letterSpacing: 2 }}>{b.serial ?? p.no ?? ''}</span>
        </div>
      </div>
    </>
  );
}

function Cover() {
  return <img src={IMG.cardback} alt="" draggable={false} style={{ ...abs(0, 0, CARD_W, CARD_H), objectFit: 'cover', display: 'block' }} />;
}
