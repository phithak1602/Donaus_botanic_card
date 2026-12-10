// SignScan (/sign/:plantId) — design/screens/SignScan.dc.html. After a plant sign QR (Scanner → POST /checkins
// kind 'sign'): the knowledge / heritage card pops in (PlantCard of GET /signs/:plantId), +GP the first time this
// species is scanned (docs/04 §5), "collect only · not for duels", where to find it (the card's station bar),
// and back to the map.
import { Link, Navigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { SignView } from '@bcq/shared';
import { IMG, cardArt } from '@/assets/manifest';
import { R } from '@/app/paths';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { useSign } from '@/api/walk';
import { PlantCard, SpinCard } from '@/components/PlantCard';
import { GameImage } from '@/components/GameImage';
import { routeForError } from '../Station/errors';

const DARK = '#0E2419';
const ff = "Prompt, 'Noto Sans SC', sans-serif";

/** the design's "sign 7/25" counter: optional until the contract has it (see report) */
type SignWithCount = SignView & { signs_scanned?: number; signs_total?: number };

const root: React.CSSProperties = {
  width: '100%',
  maxWidth: 480,
  margin: '0 auto',
  minHeight: '100dvh',
  boxSizing: 'border-box',
  background: '#1B3B2B',
  fontFamily: ff,
  color: '#F7F2E6',
  display: 'flex',
  flexDirection: 'column',
  position: 'relative',
  overflow: 'hidden',
  padding: '16px 16px 26px',
  gap: 14,
};

export default function SignScan() {
  const { plantId } = useParams();
  const pid = Number(plantId);
  if (!Number.isInteger(pid) || pid < 1) return <Navigate to={R.ErrNotFound} replace />;
  return <SignPage plantId={pid} />;
}

function SignPage({ plantId }: { plantId: number }) {
  const { t } = useTranslation();
  const q = useSign(plantId);
  const lang = currentLang();
  const errRoute = q.error ? routeForError(q.error) : null;
  if (errRoute) return <Navigate to={errRoute} replace />;
  const v = q.data as SignWithCount | undefined;

  const twinkle = (pos: React.CSSProperties, size: number, color: string, delay: string) => (
    <span
      aria-hidden="true"
      style={{
        position: 'absolute',
        ...pos,
        fontSize: size,
        color,
        animation: `twinkle 1.6s ease-in-out ${delay} infinite`,
      }}
    >
      ✦
    </span>
  );

  return (
    <div lang={LANG_TAG[lang]} style={root}>
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '50%',
          top: 300,
          width: 760,
          height: 760,
          margin: '-380px 0 0 -380px',
          borderRadius: '50%',
          background: 'repeating-conic-gradient(rgba(232, 201, 90, 0.4) 0 8deg, rgba(232, 201, 90, 0) 8deg 20deg)',
          WebkitMaskImage: 'radial-gradient(circle, #000 10%, transparent 58%)',
          maskImage: 'radial-gradient(circle, #000 10%, transparent 58%)',
          animation: 'spin 22s linear infinite',
        }}
      />
      {twinkle({ left: 40, top: 120 }, 22, '#E8C95A', '0s')}
      {twinkle({ right: 60, top: 200 }, 18, '#FFFDF8', '.6s')}
      {twinkle({ right: 30, top: 440 }, 20, '#E8C95A', '1s')}
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10 }}>
        <Link
          to={R.MapScreen}
          aria-label={t('common_back')}
          style={{
            width: 50,
            height: 50,
            flexShrink: 0,
            borderRadius: 16,
            background: '#FFFDF8',
            border: `3px solid ${DARK}`,
            boxSizing: 'border-box',
            boxShadow: `0 4px 0 ${DARK}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#1B3B2B',
          }}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
        {v?.signs_scanned != null && v.signs_total ? (
          <span
            style={{
              marginLeft: 'auto',
              height: 40,
              padding: '0 14px',
              borderRadius: 999,
              background: 'rgba(247, 242, 230, 0.14)',
              display: 'inline-flex',
              alignItems: 'center',
              fontWeight: 900,
              fontSize: 16,
            }}
          >
            {t('signscan_sign_n', { n: v.signs_scanned, total: v.signs_total })}
          </span>
        ) : null}
      </div>

      {v ? (
        <>
          <h1
            style={{
              margin: 0,
              fontWeight: 900,
              fontSize: 40,
              lineHeight: 1.1,
              textAlign: 'center',
              color: '#E8C95A',
              textShadow: `0 3px 0 ${DARK}, 3px 0 0 ${DARK}, -3px 0 0 ${DARK}, 0 -3px 0 ${DARK}, 0 6px 0 #000`,
              animation: 'pop .6s cubic-bezier(.3,1.6,.5,1) both',
            }}
          >
            {t('signscan_knowledge_card')}
          </h1>
          <div
            style={{
              position: 'relative',
              alignSelf: 'center',
              width: 240,
              height: 336,
              animation: 'pop .6s cubic-bezier(.3,1.6,.5,1) .2s both',
            }}
          >
            <SpinCard sway={false}>
              {(face) => (
                <PlantCard
                  side={face}
                  width={240}
                  cardName={v.card.cardName}
                  sci={v.card.sci}
                  status={v.card.status}
                  cites={v.card.cites}
                  station={v.card.station ?? (v.station_id ? t('station_no_n', { n: v.station_id }) : undefined)}
                  fact={v.card.fact}
                  tier={v.card.tier}
                  atk={v.card.atk}
                  no={v.card.no}
                  art={v.card.art ? cardArt(v.card.art) : null}
                  element={v.card.element}
                />
              )}
            </SpinCard>
          </div>
          <div
            style={{
              position: 'relative',
              display: 'flex',
              justifyContent: 'center',
              gap: 10,
              animation: 'rise .5s ease-out .6s both',
            }}
          >
            {v.gp_awarded > 0 ? (
              <span
                role="status"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  height: 54,
                  padding: '0 16px 0 8px',
                  borderRadius: 999,
                  background: '#FFFDF8',
                  color: '#1B3B2B',
                  border: `3px solid ${DARK}`,
                  boxShadow: `0 5px 0 ${DARK}`,
                  fontWeight: 900,
                  fontSize: 24,
                }}
              >
                <GameImage
                  src={IMG.coin}
                  alt="GP"
                  style={{ width: 38, height: 38, flexShrink: 0, objectFit: 'contain' }}
                />
                +{fmtNum(v.gp_awarded)}
              </span>
            ) : null}
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                height: 54,
                padding: '0 16px',
                borderRadius: 999,
                background: 'rgba(247, 242, 230, 0.14)',
                border: `3px solid ${DARK}`,
                fontWeight: 900,
                fontSize: 16,
                lineHeight: 1.2,
                textAlign: 'center',
              }}
            >
              {t('signscan_collect_only_not_for_duels')}
            </span>
          </div>
        </>
      ) : q.error ? (
        <button
          type="button"
          onClick={() => q.refetch()}
          style={{
            alignSelf: 'center',
            marginTop: 120,
            height: 56,
            padding: '0 24px',
            borderRadius: 18,
            border: `3px solid ${DARK}`,
            boxShadow: `0 4px 0 ${DARK}`,
            background: '#FFFDF8',
            color: '#1B3B2B',
            fontFamily: ff,
            fontWeight: 900,
            fontSize: 18,
          }}
        >
          {t('common_try_again')}
        </button>
      ) : null}

      <Link
        to={R.MapScreen}
        style={{
          position: 'relative',
          overflow: 'hidden',
          marginTop: 'auto',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          height: 68,
          borderRadius: 22,
          background: '#2F7D4A',
          border: `3px solid ${DARK}`,
          boxShadow: `0 7px 0 ${DARK}`,
          color: '#FFFFFF',
          fontWeight: 900,
          fontSize: 26,
          textShadow: '0 2px 0 #1B5A33',
          textDecoration: 'none',
          animation: 'pulse 1.6s ease-in-out infinite',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            width: '40%',
            background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.5), transparent)',
            animation: 'shine 2.6s ease-in-out infinite',
          }}
        />
        {t('signscan_save_to_album')}
      </Link>
    </div>
  );
}
