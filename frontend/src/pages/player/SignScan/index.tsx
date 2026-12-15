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
import { backButtonStyle } from '@/components/PageHeader';
import { cream, creamA, forest, forestGround, gold, goldA, goldDeep, goldPill, primaryButton, secondaryButton } from '@/theme/themeA';

const ff = "Prompt, 'Noto Sans SC', sans-serif";

/** the design's "sign 7/25" counter: optional until the contract has it (see report) */
type SignWithCount = SignView & { signs_scanned?: number; signs_total?: number };

const root: React.CSSProperties = {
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
          background: `repeating-conic-gradient(${goldA(0.4)} 0 8deg, ${goldA(0)} 8deg 20deg)`,
          WebkitMaskImage: 'radial-gradient(circle, #000 10%, transparent 58%)',
          maskImage: 'radial-gradient(circle, #000 10%, transparent 58%)',
          animation: 'spin 22s linear infinite',
        }}
      />
      {twinkle({ left: 40, top: 120 }, 22, gold, '0s')}
      {twinkle({ right: 60, top: 200 }, 18, cream, '.6s')}
      {twinkle({ right: 30, top: 440 }, 20, gold, '1s')}
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10 }}>
        <Link
          to={R.MapScreen}
          aria-label={t('common_back')}
          style={backButtonStyle}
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
              ...goldPill,
              marginLeft: 'auto',
              height: 40,
              padding: '0 14px',
              borderRadius: 999,
              color: forest,
              display: 'inline-flex',
              alignItems: 'center',
              fontWeight: 800,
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
              alignSelf: 'center',
              maxWidth: '100%',
              boxSizing: 'border-box',
              padding: '6px 28px',
              borderRadius: 28,
              background: forest,
              border: `3px solid ${gold}`,
              boxShadow: `0 4px 0 ${goldDeep}`,
              fontWeight: 800,
              fontSize: 40,
              lineHeight: 1.3,
              textAlign: 'center',
              color: gold,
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
                  ...goldPill,
                  height: 54,
                  padding: '0 16px 0 8px',
                  borderRadius: 999,
                  color: forest,
                  fontWeight: 800,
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
                ...goldPill,
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 54,
                padding: '0 16px',
                borderRadius: 999,
                color: forest,
                fontWeight: 800,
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
            ...secondaryButton,
            marginTop: 120,
            height: 56,
            padding: '0 24px',
            fontFamily: ff,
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
          ...primaryButton,
          height: 68,
          fontSize: 26,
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
            left: 0,
            width: '40%',
            background: `linear-gradient(105deg, transparent, ${creamA(0.5)}, transparent)`,
            animation: 'shine 2.6s ease-in-out infinite',
          }}
        />
        {t('signscan_save_to_album')}
      </Link>
    </div>
  );
}
