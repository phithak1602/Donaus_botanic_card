// The explorer card result inside /explore/:spotId (Result /station/:id/result reads the station brief and offers
// "play again" via the station intro, so a spot result — station_id null — is shown here; no own design exists:
// it follows Result.dc.html's look, without the staged reveal). Also the "waiting to send" (offline) and the
// friendly problem states (too far, no GPS, spot not found, done for today).
import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { DEFAULT_SETTINGS, tierForStep } from '@bcq/shared';
import type { ExplorePlayResponse, Tier } from '@bcq/shared';
import { P, R } from '@/app/paths';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { PlantCard, SpinCard } from '@/components/PlantCard';
import { plantCardProps } from '../CardDetail/cardProps';
import { cream, creamA, forest, forestGround, gold, goldA, goldDeep, goldButton, goldPill, lineOnCream, primaryButton, secondaryButton } from '@/theme/themeA';

const FONT = "Prompt, 'Noto Sans SC', sans-serif";

const STEP_COLOR: Record<Tier, string> = { seedling: '#C9A97A', common: '#7FC8A9', rare: '#5FA8D3', epic: gold, legend: '#E8B4C8', heritage: '#B48CE0' };
const TITLE_KEY: Record<Tier, string> = {
  seedling: 'explore_result_title',
  common: 'result_title_common',
  rare: 'result_excellent',
  epic: 'result_title_epic',
  legend: 'result_title_legend',
  heritage: 'result_excellent',
};

export const titleStyle: CSSProperties = {
  display: 'inline-block',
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
};
const pill: CSSProperties = { ...goldPill, height: 40, padding: '0 14px', borderRadius: 999, color: forest, display: 'inline-flex', alignItems: 'center', fontWeight: 800, fontSize: 18, whiteSpace: 'nowrap' };
const bigBase: CSSProperties = {
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  height: 56,
  fontFamily: FONT,
  fontSize: 18,
  textDecoration: 'none',
};
export const primaryBtn: CSSProperties = { ...primaryButton, ...bigBase };
export const secondaryBtn: CSSProperties = { ...secondaryButton, ...bigBase };
export const goldBtn: CSSProperties = { ...goldButton, ...bigBase, height: 64, fontSize: 22 };

/** page frame (dark, like Result) */
export function ExploreShell({ children }: { children: ReactNode }) {
  const lang = currentLang();
  return (
    <div lang={LANG_TAG[lang]} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', ...forestGround, fontFamily: FONT, color: cream, display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '22px 20px 26px', gap: 14, position: 'relative', overflow: 'hidden' }}>
      <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: 300, width: 320, height: 320, margin: '-160px 0 0 -160px', borderRadius: '50%', background: `radial-gradient(circle, ${goldA(0.45)}, ${goldA(0)} 70%)` }} />
      {children}
    </div>
  );
}

export function ExploreResultView({ r }: { r: ExplorePlayResponse }) {
  const { t } = useTranslation();
  const playTier: Tier = r.tier === 'heritage' ? tierForStep(r.step, DEFAULT_SETTINGS.step_to_tier) : r.tier;
  const cardId = r.card_id ?? r.card.id ?? null;
  return (
    <ExploreShell>
      <div style={{ position: 'relative', animation: 'pop .6s cubic-bezier(.3, 1.6, .5, 1) both' }}>
        <h1 style={{ margin: 0, ...titleStyle }}>{t(TITLE_KEY[playTier])}</h1>
        <div role="img" aria-label={t('result_level_n', { n: r.step })} style={{ marginTop: 6, height: 25, display: 'flex', justifyContent: 'center', gap: 4 }}>
          {Array.from({ length: 10 }, (_, i) => (
            <span key={i} style={{ width: 18, height: 18, borderRadius: 5, background: i < r.step ? STEP_COLOR[r.tier] : creamA(0.25), border: `2px solid ${forest}`, transform: 'rotate(45deg) scale(.8)' }} />
          ))}
        </div>
      </div>
      <div style={{ position: 'relative', animation: 'float 3s ease-in-out infinite' }}>
        <SpinCard sway={false}>{(face) => <PlantCard {...plantCardProps(r.card)} side={face} width={240} />}</SpinCard>
      </div>
      <div role="status" style={{ position: 'relative', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
        <span style={pill}>+{fmtNum(r.gp_awarded)} GP</span>
        <span style={pill}>{t('exploreralert_explorer_card')}</span>
      </div>
      {r.previous_step != null ? (
        <p style={{ position: 'relative', margin: 0, textAlign: 'center', fontWeight: 800, fontSize: 16, color: cream }}>
          {r.upgraded ? t('result_upgraded_from_n', { n: r.previous_step }) : t('result_kept_best_n', { n: Math.max(r.previous_step, r.card.step ?? 0) })}
        </p>
      ) : null}
      {r.flagged ? (
        <p style={{ position: 'relative', margin: 0, padding: '6px 12px', borderRadius: 14, border: `2px dashed ${lineOnCream}`, textAlign: 'center', fontWeight: 800, fontSize: 16, lineHeight: 1.35, color: cream }}>{t('result_flagged')}</p>
      ) : null}
      <div style={{ position: 'relative', marginTop: 'auto', width: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {r.quiz_available && cardId != null ? (
          <Link to={P.quiz(cardId)} style={goldBtn}>
            {t('result_bonus_question_gp', { gp: fmtNum(DEFAULT_SETTINGS.gp_sources.quiz) })}
          </Link>
        ) : null}
        <Link to={R.MapScreen} style={primaryBtn}>
          {t('explore_back_to_map')}
        </Link>
      </div>
    </ExploreShell>
  );
}

/** A message page with Pruk-style title/body, an optional "try again" and "back to map". */
export function ExploreProblem({ title, body, onRetry }: { title: string; body: string; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <ExploreShell>
      <div role="alert" style={{ position: 'relative', marginTop: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, textAlign: 'center' }}>
        <h1 style={{ margin: 0, ...titleStyle, fontSize: 34 }}>{title}</h1>
        <p style={{ margin: 0, maxWidth: 340, fontWeight: 800, fontSize: 18, lineHeight: 1.4 }}>{body}</p>
      </div>
      <div style={{ position: 'relative', marginTop: 'auto', width: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {onRetry ? (
          <button type="button" onClick={onRetry} style={secondaryBtn}>
            {t('common_try_again')}
          </button>
        ) : null}
        <Link to={R.MapScreen} style={primaryBtn}>
          {t('explore_back_to_map')}
        </Link>
      </div>
    </ExploreShell>
  );
}
