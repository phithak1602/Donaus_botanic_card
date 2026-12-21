import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import type { CardView, Lang, MascotId } from '@bcq/shared';
import { IMG, cardArt, type ImageName } from '@/assets/manifest';
import { GameImage } from '@/components/GameImage';
import { PlantCard } from '@/components/PlantCard';
import { TIER_LABEL_KEY } from '@/components/PlantCard/cardAssets';
import { LANG_TAG, fmtNum } from '@/i18n';
import {
  cream,
  creamA,
  forest,
  forestA,
  forestGround,
  gold,
  goldPill,
  goldRim,
  goldRimInner,
  iconTile,
  leaf,
  lime,
  lineOnCream,
  mutedOnCream,
  primaryButton,
  purple,
  saleRed,
} from '@/theme/themeA';
import { mmss } from './errors';
import { MASCOT_NAME_KEY, mascotImg, type TFn } from './stationContent';

const ff = "Prompt, 'Noto Sans SC', sans-serif";
const WARN_MS = 5 * 60_000;

export const stationRoot: CSSProperties = {
  ...forestGround,
  width: '100%',
  maxWidth: 480,
  margin: '0 auto',
  minHeight: '100dvh',
  flexShrink: 0,
  boxSizing: 'border-box',
  fontFamily: ff,
  color: forest,
  display: 'flex',
  flexDirection: 'column',
};

const glyph = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.4,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;
const rowBase: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  padding: '6px 0',
  minHeight: 52,
  boxSizing: 'border-box',
  borderBottom: `2px solid ${lineOnCream}`,
};
const rowLabel: CSSProperties = { fontWeight: 500, fontSize: 14, lineHeight: 1.5, color: mutedOnCream };
const rowValue: CSSProperties = { fontWeight: 700, fontSize: 18, lineHeight: 1.5 };
const factText: CSSProperties = { flex: 1, fontWeight: 700, fontSize: 16, lineHeight: 1.5 };
const pillBase: CSSProperties = {
  marginLeft: 'auto',
  height: 40,
  padding: '0 16px',
  borderRadius: 999,
  boxSizing: 'border-box',
  display: 'inline-flex',
  alignItems: 'center',
  fontWeight: 700,
  fontSize: 16,
};

export interface StationAction {
  to: string;
  label: string;
  aria?: string;
  icon: ReactNode;
}

export interface StationScreenProps {
  t: TFn;
  lang: Lang;
  no: number;
  name: string;
  title: string;
  bg: ImageName;
  mascot: MascotId;
  line: string | null;
  facts: string[];
  time: string | null;
  lives: number | null;
  maxAtk: number | undefined;
  playsLeft: number;
  perDay: number;
  card: CardView | null;
  bestStep: number | null;
  gpToast: number;
  left: number | null;
  back: string;
  action: StationAction;
}

export default function StationScreen({
  t,
  lang,
  no,
  name,
  title,
  bg,
  mascot,
  line,
  facts,
  time,
  lives,
  maxAtk,
  playsLeft,
  perDay,
  card,
  bestStep,
  gpToast,
  left,
  back,
  action,
}: StationScreenProps) {
  const owned = bestStep != null;
  return (
    <div lang={LANG_TAG[lang]} style={stationRoot}>
      <div style={{ position: 'relative', height: 300, flexShrink: 0, overflow: 'hidden' }}>
        <GameImage
          src={IMG[bg]}
          alt=""
          aria-hidden="true"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
        />
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            background: `linear-gradient(${forestA(0.15)}, ${forestA(0)} 40%, ${forestA(0.6)})`,
          }}
        />
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10, padding: '18px 14px' }}>
          <Link
            to={back}
            aria-label={t('common_back_to_map')}
            style={{
              ...goldPill,
              width: 48,
              height: 48,
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: forest,
              flexShrink: 0,
            }}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </Link>
          <span style={{ ...pillBase, marginLeft: 0, background: forest, border: `2px solid ${gold}`, color: gold }}>
            {t('station_no_n', { n: no })}
          </span>
          {gpToast ? (
            <span
              role="status"
              style={{
                ...pillBase,
                background: gold,
                color: forest,
                border: `2px solid ${gold}`,
                animation: 'toast 1.2s ease-out both',
              }}
            >
              +{fmtNum(gpToast, lang)} GP
            </span>
          ) : left != null && left > 0 ? (
            <span
              role="timer"
              aria-label={t('station_checkin_left', { time: mmss(left) })}
              style={{
                ...pillBase,
                gap: 6,
                background: left < WARN_MS ? saleRed : forest,
                border: `2px solid ${left < WARN_MS ? saleRed : gold}`,
                color: left < WARN_MS ? cream : gold,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" />
              </svg>
              {mmss(left)}
            </span>
          ) : null}
        </div>

        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '50%',
            top: '58%',
            width: 480,
            height: 480,
            margin: '-240px 0 0 -240px',
            borderRadius: '50%',
            background: `repeating-conic-gradient(${creamA(0.6)} 0 10deg, ${creamA(0)} 10deg 24deg)`,
            WebkitMaskImage: 'radial-gradient(circle, black 15%, transparent 62%)',
            maskImage: 'radial-gradient(circle, black 15%, transparent 62%)',
            animation: 'spin 22s linear infinite',
          }}
        />
        <div
          aria-label={owned ? undefined : t('station_mystery_card')}
          role={owned ? undefined : 'img'}
          style={{
            position: 'absolute',
            right: 44,
            top: 78,
            perspective: 600,
            filter: 'drop-shadow(0 10px 12px rgba(0, 0, 0, 0.35))',
          }}
        >
          <div style={{ animation: 'flip__Station 4s ease-in-out infinite' }}>
            {owned && card ? (
              <PlantCard {...cardProps(card)} width={120} effects={false} />
            ) : (
              <PlantCard cardName={t('station_mystery_card')} tier="common" side="cover" width={120} />
            )}
          </div>
        </div>
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: 18,
            top: 82,
            fontSize: 22,
            color: gold,
            animation: 'twinkle 1.6s ease-in-out infinite',
          }}
        >
          ✦
        </span>
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: 124,
            top: 200,
            fontSize: 16,
            color: cream,
            animation: 'twinkle 1.3s ease-in-out .5s infinite',
          }}
        >
          ✦
        </span>
        <GameImage
          src={mascotImg(mascot)}
          alt={t(MASCOT_NAME_KEY[mascot])}
          style={{
            position: 'absolute',
            left: 10,
            bottom: 38,
            width: 140,
            height: 156,
            objectFit: 'contain',
            filter: 'drop-shadow(0 8px 10px rgba(0, 0, 0, 0.3))',
            animation: 'bob__Station 2.4s ease-in-out infinite',
          }}
        />
      </div>

      <div
        style={{
          ...goldRim(32),
          borderRadius: '32px 32px 0 0',
          padding: '4px 4px 0',
          marginTop: -28,
          position: 'relative',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          style={{
            ...goldRimInner(32),
            borderRadius: '28px 28px 0 0',
            background: cream,
            flex: 1,
            boxSizing: 'border-box',
            padding: '22px 22px calc(24px + env(safe-area-inset-bottom))',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontWeight: 800, fontSize: 26, lineHeight: 1.4 }}>{name}</h1>
            <div style={{ marginTop: 2, fontWeight: 500, fontSize: 16, lineHeight: 1.6, color: mutedOnCream }}>
              {title}
            </div>
            {owned && card ? (
              <div style={{ fontWeight: 700, fontSize: 16, lineHeight: 1.6, color: mutedOnCream }}>
                {t('station_best_n', { n: bestStep, tier: t(TIER_LABEL_KEY[card.tier]) })}
              </div>
            ) : null}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', borderTop: `2px solid ${lineOnCream}` }}>
            {line ? (
              <div style={rowBase}>
                <span style={iconTile(purple)}>
                  <svg width="22" height="22" viewBox="0 0 24 24" {...glyph} aria-hidden="true">
                    <path d="M4 5h16v11H10l-5 4v-4H4z" />
                  </svg>
                </span>
                <span style={factText}>
                  {t(MASCOT_NAME_KEY[mascot])}: {line}
                </span>
              </div>
            ) : null}

            {facts.length ? (
              <div role="list" aria-label={t('station_facts')}>
                {facts.slice(0, 3).map((f, i) => (
                  <div key={i} role="listitem" style={rowBase}>
                    <span aria-hidden="true" style={iconTile(leaf)}>
                      <svg width="22" height="22" viewBox="0 0 24 24" {...glyph}>
                        <path d="M12 21V11" />
                        <path d="M12 11c0-4 3-7 8-7 0 5-3 7-8 7zM12 13c0-3-2-6-7-6 0 4 2 6 7 6z" />
                      </svg>
                    </span>
                    <span style={factText}>{f}</span>
                  </div>
                ))}
              </div>
            ) : null}

            <div style={rowBase}>
              <span aria-hidden="true" style={iconTile(gold)}>
                <svg width="22" height="22" viewBox="0 0 24 24" {...glyph}>
                  <path d="M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" />
                </svg>
              </span>
              <span style={{ ...rowValue, flex: 1 }}>{time ?? '–'}</span>
            </div>
            <div
              style={rowBase}
              role="img"
              aria-label={lives != null ? t('station_lives_n', { n: lives }) : t('station_no_lives')}
            >
              <span aria-hidden="true" style={iconTile(purple)}>
                <svg width="22" height="22" viewBox="0 0 24 24" {...glyph}>
                  <path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-3 4.5 4.5 0 0 1 8 3c0 6-8 11-8 11z" />
                </svg>
              </span>
              <span aria-hidden="true" style={{ ...rowValue, flex: 1 }}>
                {lives != null ? `× ${lives}` : '∞'}
              </span>
            </div>
            <div style={rowBase}>
              <span aria-hidden="true" style={iconTile(lime)}>
                <svg width="22" height="22" viewBox="0 0 24 24" {...glyph}>
                  <path d="M13 3L5 13h6l-1 8 8-10h-6z" />
                </svg>
              </span>
              <div style={{ flex: 1 }}>
                <div style={rowLabel}>{t('station_max_atk')}</div>
                <div style={rowValue}>{maxAtk != null ? fmtNum(maxAtk, lang) : '–'}</div>
              </div>
            </div>
            <div style={rowBase}>
              <span aria-hidden="true" style={iconTile(leaf)}>
                <svg width="22" height="22" viewBox="0 0 24 24" {...glyph}>
                  <path d="M5 19C5 10 10 5 19 5c0 9-5 14-14 14z" />
                </svg>
              </span>
              <div style={{ flex: 1 }}>
                <div style={rowLabel}>{t('station_plays')}</div>
                <span
                  role="img"
                  aria-label={t('station_plays_left_n', { n: playsLeft, total: perDay })}
                  style={{ display: 'inline-flex', gap: 8 }}
                >
                  {Array.from({ length: Math.max(perDay, playsLeft) }, (_, i) => (
                    <svg key={i} width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        d="M4 20C4 10 10 4 20 4c0 10-6 16-16 16z"
                        fill={i < playsLeft ? leaf : cream}
                        stroke={i < playsLeft ? forest : mutedOnCream}
                        strokeWidth="1.5"
                        strokeDasharray={i < playsLeft ? undefined : '3 2'}
                      />
                    </svg>
                  ))}
                </span>
              </div>
            </div>
          </div>

          <Link
            to={action.to}
            aria-label={action.aria}
            style={{
              ...primaryButton,
              position: 'relative',
              overflow: 'hidden',
              marginTop: 'auto',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              gap: 10,
              fontSize: 20,
              textDecoration: 'none',
              animation: 'pulse__Station 1.4s ease-in-out infinite',
            }}
          >
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: 0,
                width: '40%',
                background: `linear-gradient(105deg, transparent, ${creamA(0.5)}, transparent)`,
                animation: 'shine 2.4s ease-in-out infinite',
              }}
            />
            <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              {action.icon}
            </svg>
            {action.label}
          </Link>
        </div>
      </div>
    </div>
  );
}

function cardProps(c: CardView) {
  return {
    cardName: c.cardName,
    sci: c.sci,
    status: c.status,
    cites: c.cites,
    station: c.station,
    fact: c.fact,
    tier: c.tier,
    atk: c.atk,
    step: c.step,
    no: c.no,
    art: c.art ? cardArt(c.art) : null,
    element: c.element,
  };
}
