import { useTranslation } from 'react-i18next';
import { useHeading } from './useHeading';
import { cream, forest, gold, goldDeep, saleRed } from '@/theme/themeA';

const INK = forest;
const CONE = 84;

interface HeadingLayerProps {
  me: { x: number; y: number } | null;
  enabled: boolean;
  showButton: boolean;
}

export function HeadingLayer({ me, enabled, showButton }: HeadingLayerProps) {
  const { t } = useTranslation();
  const { heading, askTap, enable } = useHeading(enabled);
  if (!me) return null;
  return (
    <>
      {heading != null ? (
        <svg
          aria-hidden="true"
          data-testid="map-heading"
          data-heading={Math.round(((heading % 360) + 360) % 360)}
          width={CONE * 2}
          height={CONE * 2}
          viewBox={`${-CONE} ${-CONE} ${CONE * 2} ${CONE * 2}`}
          style={{
            position: 'absolute',
            left: me.x - CONE,
            top: me.y - CONE,
            pointerEvents: 'none',
            transform: `rotate(${heading}deg)`,
            transition: 'transform 150ms linear',
          }}
        >
          <defs>
            <radialGradient id="map-heading-fade" cx="0" cy="0" r={CONE} gradientUnits="userSpaceOnUse">
              <stop offset="0.1" stopColor="#2B7FAE" stopOpacity="0.8" />
              <stop offset="1" stopColor="#2B7FAE" stopOpacity="0" />
            </radialGradient>
          </defs>
          <path
            d={`M0 0 L${-CONE * 0.5} ${-CONE * 0.87} A${CONE} ${CONE} 0 0 1 ${CONE * 0.5} ${-CONE * 0.87} Z`}
            fill="url(#map-heading-fade)"
          />
        </svg>
      ) : null}
      {askTap && showButton ? (
        <button
          type="button"
          data-testid="map-compass-on"
          data-tour="map-heading"
          onClick={enable}
          style={{
            position: 'absolute',
            left: 10,
            top: 10,
            minHeight: 48,
            boxSizing: 'border-box',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '6px 14px 6px 8px',
            borderRadius: 999,
            background: cream,
            border: `3px solid ${gold}`,
            boxShadow: `0 3px 0 ${goldDeep}`,
            fontFamily: 'inherit',
            fontWeight: 800,
            fontSize: 16,
            lineHeight: 1.6,
            color: INK,
            maxWidth: 'calc(100% - 120px)',
            textAlign: 'left',
          }}
        >
          <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
            <circle cx="12" cy="12" r="10" fill={gold} stroke={INK} strokeWidth="2" />
            <path d="M12 4l3 8h-6z" fill={saleRed} />
            <path d="M12 20l-3-8h6z" fill={cream} stroke={INK} strokeWidth="1" strokeLinejoin="round" />
          </svg>
          <span>{t('mapscreen_compass_on')}</span>
        </button>
      ) : null}
    </>
  );
}
