import type { CSSProperties, ReactNode } from 'react';
import type { Lang, MascotId, Mode } from '@bcq/shared';
import { IMG, type ImageName } from '@/assets/manifest';
import { BackButton } from '@/components/GameButton';
import { GameImage } from '@/components/GameImage';
import { LANG_TAG } from '@/i18n';
import {
  cream,
  creamA,
  forest,
  forestA,
  forestGround,
  gold,
  goldA,
  goldDeep,
  goldPill,
  lime,
  lineOnCream,
  listRow,
  primaryButton,
  purple,
  saleRed,
} from '@/theme/themeA';
import { MASCOT_NAME_KEY, mascotImg, type IntroContent, type TFn } from '../Station/stationContent';

const RULE_TILE = [lime, gold, purple] as const;
const ff = "Prompt, 'Noto Sans SC', sans-serif";
export const introRoot: CSSProperties = {
  width: '100%',
  maxWidth: 480,
  margin: '0 auto',
  minHeight: '100dvh',
  boxSizing: 'border-box',
  ...forestGround,
  fontFamily: ff,
  color: cream,
  display: 'flex',
  flexDirection: 'column',
  position: 'relative',
  overflow: 'hidden',
  padding: '16px 16px 26px',
  gap: 14,
};

const pill: CSSProperties = { display: 'inline-flex', alignItems: 'center', height: 40, borderRadius: 999 };

export interface IntroScreenProps {
  t: TFn;
  lang: Lang;
  no: number;
  mode: Mode;
  time: string | null;
  content: IntroContent;
  bg: ImageName;
  mascot: MascotId;
  back: string;
  starting?: boolean;
  onStart?: () => void;
  children?: ReactNode;
}

export default function IntroScreen({
  t,
  lang,
  no,
  mode,
  time,
  content,
  bg,
  mascot,
  back,
  starting = false,
  onStart,
  children,
}: IntroScreenProps) {
  return (
    <div lang={LANG_TAG[lang]} style={introRoot}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10 }}>
        <BackButton to={back} label={t('common_back')} />
        <span
          style={{
            ...pill,
            ...goldPill,
            background: gold,
            padding: '0 14px',
            color: forest,
            fontWeight: 800,
            fontSize: 17,
          }}
        >
          {t('gameintro_station_n', { n: no })}
        </span>
        <span
          style={{
            ...pill,
            ...goldPill,
            marginLeft: 'auto',
            padding: '0 12px',
            color: forest,
            fontWeight: 800,
            fontSize: 16,
          }}
        >
          {t(`gameintro_${mode}`)}
          {time ? ` ${time}` : ''}
        </span>
      </div>
      <h1
        style={{
          position: 'relative',
          margin: 0,
          fontWeight: 800,
          fontSize: 36,
          lineHeight: 1.1,
          textAlign: 'center',
          color: cream,
          textShadow: `0 3px 0 ${forest}, 3px 0 0 ${forest}, -3px 0 0 ${forest}, 0 -3px 0 ${forest}, 0 6px 0 ${forest}`,
          animation: 'pop .6s cubic-bezier(.3,1.6,.5,1) both',
        }}
      >
        {content.title}
      </h1>
      <ol
        style={{
          position: 'relative',
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: 8,
          margin: 0,
          padding: 0,
          listStyle: 'none',
        }}
      >
        {content.rules.map((r, i) => (
          <li
            key={i}
            style={{
              ...listRow,
              minHeight: 150,
              padding: '8px 4px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              animation: `rise .5s ease-out ${(0.1 + i * 0.1).toFixed(1)}s both`,
            }}
          >
            <span
              style={{
                position: 'relative',
                width: 72,
                height: 72,
                borderRadius: '50%',
                background: r.no ? lineOnCream : RULE_TILE[i],
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              }}
            >
              <GameImage
                key={r.src}
                src={r.src}
                fallback={r.fallback}
                alt=""
                aria-hidden="true"
                style={{ width: 58, height: 58, objectFit: 'contain' }}
              />
              {r.no ? (
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: 4,
                    borderRadius: '50%',
                    border: `4px solid ${saleRed}`,
                    background: `linear-gradient(45deg, transparent 46%, ${saleRed} 46%, ${saleRed} 54%, transparent 54%)`,
                  }}
                />
              ) : null}
            </span>
            <span style={{ fontWeight: 800, fontSize: 16, textAlign: 'center', lineHeight: 1.15 }}>{r.text}</span>
          </li>
        ))}
      </ol>
      <div
        style={{
          position: 'relative',
          flex: '1 0 230px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 6,
          animation: 'rise .5s ease-out .35s both',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '50%',
            top: '62%',
            width: 640,
            height: 640,
            margin: '-320px 0 0 -320px',
            borderRadius: '50%',
            background: `repeating-conic-gradient(${goldA(0.28)} 0 8deg, ${goldA(0)} 8deg 20deg)`,
            WebkitMaskImage: 'radial-gradient(circle, #000 12%, transparent 56%)',
            maskImage: 'radial-gradient(circle, #000 12%, transparent 56%)',
            animation: 'spin 22s linear infinite',
            pointerEvents: 'none',
          }}
        />
        <GameImage
          src={IMG[bg]}
          alt=""
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '50%',
            top: '62%',
            width: 300,
            height: 300,
            margin: '-150px 0 0 -150px',
            borderRadius: '50%',
            objectFit: 'cover',
            opacity: 0.5,
            WebkitMaskImage: 'radial-gradient(circle, #000 35%, transparent 70%)',
            maskImage: 'radial-gradient(circle, #000 35%, transparent 70%)',
            pointerEvents: 'none',
          }}
        />
        <div
          style={{
            position: 'relative',
            maxWidth: 330,
            padding: '10px 18px',
            boxSizing: 'border-box',
            borderRadius: 22,
            background: cream,
            color: forest,
            border: `3px solid ${gold}`,
            boxShadow: `0 4px 0 ${goldDeep}`,
            fontWeight: 700,
            fontSize: 18,
            lineHeight: 1.3,
            textAlign: 'center',
            animation: 'pop .5s cubic-bezier(.3,1.6,.5,1) .5s both',
          }}
        >
          {content.tip}
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: '50%',
              bottom: -11,
              width: 18,
              height: 18,
              marginLeft: -9,
              background: cream,
              borderRight: `3px solid ${gold}`,
              borderBottom: `3px solid ${gold}`,
              transform: 'rotate(45deg)',
              borderBottomRightRadius: 4,
            }}
          />
        </div>
        <div
          style={{
            position: 'relative',
            flex: '1 1 0',
            minHeight: 130,
            width: '100%',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'flex-end',
            paddingTop: 10,
            boxSizing: 'border-box',
          }}
        >
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: '50%',
              bottom: 0,
              width: 190,
              height: 34,
              marginLeft: -95,
              borderRadius: '50%',
              background: `radial-gradient(closest-side, ${goldA(0.55)}, ${goldA(0.18)} 60%, transparent)`,
            }}
          />
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: '50%',
              bottom: 6,
              width: 120,
              height: 16,
              marginLeft: -60,
              borderRadius: '50%',
              background: `radial-gradient(closest-side, ${forestA(0.6)}, transparent)`,
            }}
          />
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 'calc(50% - 110px)',
              top: '28%',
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
              left: 'calc(50% + 92px)',
              top: '48%',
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
              position: 'relative',
              height: '100%',
              maxHeight: 300,
              maxWidth: '86%',
              marginBottom: 12,
              objectFit: 'contain',
              objectPosition: '50% 100%',
              WebkitMaskImage: 'linear-gradient(180deg, #000 88%, transparent)',
              maskImage: 'linear-gradient(180deg, #000 88%, transparent)',
              animation: 'bob 2.4s ease-in-out infinite',
            }}
          />
        </div>
      </div>
      <button
        type="button"
        onClick={onStart}
        aria-disabled={starting}
        data-sfx="none"
        style={{
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          width: '100%',
          padding: 0,
          ...primaryButton,
          height: 74,
          fontFamily: ff,
          fontSize: 26,
          cursor: 'pointer',
          animation: 'pulse 1.6s ease-in-out infinite',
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
            animation: 'shine 2.6s ease-in-out infinite',
          }}
        />
        {t('common_start')}
      </button>
      {children}
    </div>
  );
}
