// RunComplete (/run/complete) — design/screens/RunComplete.dc.html. GET /me/runs/:id/summary for the run (router
// state { runId }, ?run=<id>, else the current run): run score (04 §6), today's solo rank (hidden when null), the GP
// balance and the discount it is worth now (04 §8), the run bonuses paid in this run (+200 all 10, +300 step 10
// everywhere, +100 all 25 species, 04 §5), and the ways on: photo with Pruk (ARPhoto), back to the map, Leaderboard, share
// (the public share page with OG image: navigator.share with the PNG when the device can, else copy the link).
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, Navigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { playSound } from '@/games/_shared/sound';
import type { RunBonusKind, RunSummary } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { R } from '@/app/paths';
import { currentLang, fmtNum, LANG_TAG } from '@/i18n';
import { useFixtures } from '@/api/client';
import { useRunPageId, useRunSummary, type RunPageState } from '@/api/run';
import {
  buttonGreen,
  cream,
  creamA,
  forest,
  forestGround,
  gold,
  goldButton,
  goldDeep,
  goldPill,
  goldRim,
  goldRimInner,
  goldA,
  leaf,
  lime,
  mutedOnCream,
  primaryButton,
  purple,
  secondaryButton,
} from '@/theme/themeA';
import { STARS } from '../Profile/format';
import ReviewInvite from '../RunReview/ReviewInvite';

const INK = forest;

const FIREWORKS = [
  { x: 10, y: 40, delay: '0s' },
  { x: 260, y: 20, delay: '.6s' },
  { x: 230, y: 420, delay: '1.1s' },
];
const BITS = (() => {
  const cs = [gold, lime, cream, leaf, goldDeep, purple];
  return Array.from({ length: 20 }, (_, i) => ({
    x: (i * 41) % 370,
    w: i % 2 ? 10 : 7,
    h: i % 2 ? 6 : 10,
    c: cs[i % 6],
    dur: `${3.4 + (i % 5) * 0.5}s`,
    delay: `${(-(i * 0.33)).toFixed(2)}s`,
  }));
})();
const MASCOTS = [
  { src: IMG.mascot_chompu, alt: 'common_chompoonut', h: 86, ml: 0, mr: -16, delay: '.1s' },
  { src: IMG.mascot_kulab, alt: 'runcomplete_kulab', h: 92, ml: 0, mr: -16, delay: '.3s' },
  { src: IMG.mascot_pruk, alt: 'common_pruk', h: 132, ml: 0, mr: 0, delay: '0s' },
  { src: IMG.mascot_cattleya, alt: 'common_cattleya', h: 88, ml: -16, mr: 0, delay: '.2s' },
  { src: IMG.mascot_bua, alt: 'common_bua', h: 78, ml: -16, mr: 0, delay: '.4s' },
] as const;
const BONUS_KEY: Record<RunBonusKind, string> = {
  complete_bonus: 'runcomplete_bonus_complete',
  perfect_bonus: 'runcomplete_bonus_perfect',
  set_bonus: 'runcomplete_bonus_set',
};

const root: CSSProperties = {
  width: '100%',
  maxWidth: 480,
  margin: '0 auto',
  minHeight: '100dvh',
  boxSizing: 'border-box',
  ...forestGround,
  fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
  color: cream,
  display: 'flex',
  flexDirection: 'column',
  padding: '22px 18px 26px',
  gap: 14,
  position: 'relative',
  overflow: 'hidden',
};
const smallBtn = (base: CSSProperties): CSSProperties => ({
  ...base,
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  height: 60,
  fontSize: 17,
  textAlign: 'center',
  textDecoration: 'none',
  fontFamily: "Prompt, 'Noto Sans SC'",
});

export default function RunComplete() {
  const { t } = useTranslation();
  const page = useRunPageId();
  const summary = useRunSummary(page.id);
  const lang = currentLang();

  if (page.missing) return <Navigate to={R.RunHistory} replace />;
  const s = summary.data;
  // not finished: the run is still going (map) or ended short (history)
  if (s && s.stations_passed < s.stations_total)
    return <Navigate to={s.run.status === 'active' ? R.MapScreen : R.RunHistory} replace />;
  if (!s) {
    return (
      <div lang={LANG_TAG[lang]} style={{ ...root, justifyContent: 'center', alignItems: 'center' }}>
        {summary.isError ? (
          <>
            <p role="alert" style={{ margin: 0, fontWeight: 800, fontSize: 20, textAlign: 'center' }}>
              {t('statusscreen_something_went_wrong')}
            </p>
            <button
              type="button"
              onClick={() => summary.refetch()}
              style={{ ...smallBtn(secondaryButton), padding: '0 24px' }}
            >
              {t('common_try_again')}
            </button>
            <Link
              to={R.MapScreen}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 48,
                fontWeight: 800,
                fontSize: 17,
                color: gold,
              }}
            >
              {t('common_back_to_map')}
            </Link>
          </>
        ) : (
          <>
            <span
              aria-hidden="true"
              style={{
                width: 64,
                height: 64,
                borderRadius: '50%',
                border: `6px solid ${creamA(0.2)}`,
                borderTopColor: gold,
                animation: 'spin 1s linear infinite',
              }}
            />
            <p role="status" style={{ margin: 0, fontWeight: 800, fontSize: 20 }}>
              {t('runcomplete_loading')}
            </p>
          </>
        )}
      </div>
    );
  }
  return <RunCompleteView s={s} queryRun={page.fromQuery} />;
}

type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/** The share PNG as a File when the device can share files (fetched ahead: iOS needs share() inside the tap). */
function useShareImage(s: RunSummary, lang: string) {
  const fixtures = useFixtures();
  const [file, setFile] = useState<File | null>(null);
  useEffect(() => {
    if (fixtures || typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) return;
    let on = true;
    const sep = s.share.image.includes('?') ? '&' : '?';
    fetch(`${s.share.image}${sep}lang=${lang}`)
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (!on || !b) return;
        const f = new File([b], `botanic-card-quest-run-${s.run.id}.png`, { type: b.type || 'image/png' });
        if (navigator.canShare({ files: [f] })) setFile(f);
      })
      .catch(() => {
        /* no image: share the link only */
      });
    return () => {
      on = false;
    };
  }, [fixtures, s.share.image, s.run.id, lang]);
  return file;
}

function RunCompleteView({ s, queryRun }: { s: RunSummary; queryRun: number | null }) {
  const { t } = useTranslation();
  const lang = currentLang();
  const image = useShareImage(s, lang);
  const [toast, setToast] = useState<'copied' | 'failed' | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // all 10 stations: the fanfare, then the coins of the bonuses
  useEffect(() => {
    playSound('fanfare');
    const tm = window.setTimeout(() => playSound('coin'), 1200);
    return () => window.clearTimeout(tm);
  }, []);

  const bonuses = s.bonuses.filter((b) => b.awarded);
  const photoTo = queryRun ? `${R.ARPhoto}?run=${queryRun}` : R.ARPhoto;
  const photoState: RunPageState = { runId: s.run.id };

  function flash(kind: 'copied' | 'failed') {
    setToast(kind);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), 2500);
  }

  async function share(): Promise<ShareResult> {
    const title = 'Botanic Card Quest';
    const text = t('runcomplete_share_text', { score: fmtNum(s.run_score, lang) });
    const url = s.share.page;
    if (navigator.share) {
      try {
        await navigator.share(image ? { files: [image], title, text, url } : { title, text, url });
        return 'shared';
      } catch (e) {
        if ((e as DOMException)?.name === 'AbortError') return 'cancelled';
        if (image) {
          try {
            await navigator.share({ title, text, url });
            return 'shared';
          } catch (e2) {
            if ((e2 as DOMException)?.name === 'AbortError') return 'cancelled';
          }
        }
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      return 'copied';
    } catch {
      return 'failed';
    }
  }

  async function onShare() {
    const r = await share();
    if (r === 'copied' || r === 'failed') flash(r);
  }

  const titleShadow = `0 3px 0 ${INK}, 3px 0 0 ${INK}, -3px 0 0 ${INK}, 0 -3px 0 ${INK}, 2px 2px 0 ${INK}, -2px -2px 0 ${INK}, 2px -2px 0 ${INK}, -2px 2px 0 ${INK}, 0 8px 0 ${forest}`;

  return (
    <div lang={LANG_TAG[lang]} style={root}>
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '50%',
          top: 200,
          width: 820,
          height: 820,
          margin: '-410px 0 0 -410px',
          borderRadius: '50%',
          background: `repeating-conic-gradient(${goldA(0.35)} 0 8deg, ${goldA(0)} 8deg 20deg)`,
          WebkitMaskImage: 'radial-gradient(circle, #000 10%, transparent 60%)',
          maskImage: 'radial-gradient(circle, #000 10%, transparent 60%)',
          animation: 'spin 20s linear infinite',
        }}
      />
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
        {FIREWORKS.map((f, i) => (
          <img
            key={`f${i}`}
            src={IMG.sparkle}
            alt=""
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: f.x,
              top: f.y,
              width: 120,
              height: 120,
              objectFit: 'contain',
              animation: `firework 1.8s ease-out ${f.delay} infinite`,
            }}
          />
        ))}
        {BITS.map((b, i) => (
          <span
            key={`b${i}`}
            style={{
              position: 'absolute',
              top: -30,
              left: b.x,
              width: b.w,
              height: b.h,
              borderRadius: 2,
              background: b.c,
              animation: `confetti__RunComplete ${b.dur} linear ${b.delay} infinite`,
            }}
          />
        ))}
      </div>

      <div
        style={{
          position: 'relative',
          textAlign: 'center',
          animation: 'pop__RunComplete .7s cubic-bezier(.3, 1.6, .5, 1) both',
        }}
      >
        <h1
          style={{
            margin: 0,
            fontWeight: 800,
            fontSize: 52,
            lineHeight: 1.05,
            color: cream,
            textShadow: titleShadow,
          }}
        >
          {t('runcomplete_all_10')}
        </h1>
      </div>

      <div
        style={{ position: 'relative', height: 150, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      >
        {MASCOTS.map((m) => (
          <img
            key={m.alt}
            src={m.src}
            alt={t(m.alt)}
            style={{
              height: m.h,
              objectFit: 'contain',
              marginLeft: m.ml || undefined,
              marginRight: m.mr || undefined,
              animation: `jump__RunComplete 1s ease-in-out ${m.delay} infinite`,
            }}
          />
        ))}
      </div>

      <div style={{ ...goldRim(28), position: 'relative' }}>
        <div
          style={{
            ...goldRimInner(28),
            background: cream,
            color: INK,
            padding: '14px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: 15, color: mutedOnCream }}>{t('runcomplete_run_score')}</div>
            <div style={{ fontWeight: 800, fontSize: 40, lineHeight: 1.2, fontVariantNumeric: 'tabular-nums' }}>
              {fmtNum(s.run_score, lang)}
            </div>
          </div>
          {s.rank_today != null ? (
            <div
              role="img"
              aria-label={t('runcomplete_rank_today_aria', { rank: s.rank_today, mode: t(`common_${s.mode}`) })}
              style={{
                width: 86,
                height: 86,
                borderRadius: '50%',
                background: gold,
                border: `3px solid ${goldDeep}`,
                boxShadow: `0 4px 0 ${goldDeep}`,
                boxSizing: 'border-box',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                lineHeight: 1,
                animation: 'pop__RunComplete .6s cubic-bezier(.3, 1.6, .5, 1) .6s both',
              }}
            >
              <span aria-hidden="true" style={{ fontWeight: 800, fontSize: 30 }}>
                {t('runcomplete_rank_n', { rank: s.rank_today })}
              </span>
              <span aria-hidden="true" style={{ fontWeight: 700, fontSize: 13 }}>
                {t('common_today')}
              </span>
              <span aria-hidden="true" style={{ fontSize: 13, marginTop: 2 }}>
                {STARS[s.mode]}
              </span>
            </div>
          ) : null}
        </div>
      </div>

      <div
        role="group"
        aria-label={t('runcomplete_gp_balance_aria', { gp: fmtNum(s.gp_balance, lang), baht: s.discount_baht })}
        style={{
          ...goldPill,
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          color: INK,
          borderRadius: 20,
          padding: 10,
        }}
      >
        <img src={IMG.coin} alt="" aria-hidden="true" style={{ width: 40, height: 40, objectFit: 'contain' }} />
        <span aria-hidden="true" style={{ fontWeight: 800, fontSize: 30, fontVariantNumeric: 'tabular-nums' }}>
          {t('runcomplete_gp_n', { gp: fmtNum(s.gp_balance, lang) })}
        </span>
        <span
          aria-hidden="true"
          style={{ fontWeight: 800, fontSize: 18, color: buttonGreen, fontVariantNumeric: 'tabular-nums' }}
        >
          {t('runcomplete_baht_eq', { baht: fmtNum(s.discount_baht, lang) })}
        </span>
      </div>

      {bonuses.length ? (
        <ul
          data-run-bonuses=""
          style={{
            position: 'relative',
            listStyle: 'none',
            margin: 0,
            padding: 0,
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 10,
          }}
        >
          {bonuses.map((b) => (
            <li
              key={b.kind}
              style={{
                ...goldPill,
                padding: '4px 14px',
                borderRadius: 999,
                color: INK,
                fontWeight: 800,
                fontSize: 16,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {t(BONUS_KEY[b.kind], { gp: fmtNum(b.gp, lang) })}
            </li>
          ))}
        </ul>
      ) : null}

      <div style={{ position: 'relative', marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <ReviewInvite runId={s.run.id} />
        <Link
          to={photoTo}
          state={photoState}
          style={{
            ...primaryButton,
            position: 'relative',
            overflow: 'hidden',
            height: 66,
            textDecoration: 'none',
            fontFamily: "Prompt, 'Noto Sans SC'",
            fontSize: 22,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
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
          <svg
            width="26"
            height="26"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />
          </svg>
          {t('runcomplete_photo_with_pruk')}
        </Link>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
          <Link to={R.MapScreen} style={smallBtn(goldButton)}>
            {t('common_back_to_map')}
          </Link>
          <Link to={`${R.Leaderboard}?mode=${s.mode}`} style={smallBtn(secondaryButton)}>
            {t('common_ranks')}
          </Link>
          {/* a <button> in the design too: border-box (56 px tall with its border) */}
          <button type="button" onClick={onShare} style={smallBtn(secondaryButton)}>
            {t('common_share')}
          </button>
        </div>
      </div>

      {toast ? (
        <div
          role="status"
          style={{
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: 170,
            padding: '12px 16px',
            ...goldPill,
            borderRadius: 20,
            color: INK,
            fontWeight: 800,
            fontSize: 18,
            textAlign: 'center',
            animation: 'pop .4s cubic-bezier(.3,1.6,.5,1) both',
          }}
        >
          {t(toast === 'copied' ? 'runcomplete_link_copied' : 'runcomplete_share_failed')}
        </div>
      ) : null}
    </div>
  );
}
