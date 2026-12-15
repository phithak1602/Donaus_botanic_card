// CardDetail (/cards/:id) — design/screens/CardDetail.dc.html. GET /cards/:id (user_cards.id): the card (PlantCard
// from the owner's template, scaled 1.3 with the design's tilt), front/back tabs (back = PlantCard side "back": traits,
// significance, status, where to find it, did you know, date earned, level, serial), the bonus quiz while it is open,
// "share" (the public card page with its OG image: navigator.share, else copy the link) and "add to deck".
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useCard } from '@/api/cards';
import { usePublicSettings } from '@/api/settings';
import { P, R } from '@/app/paths';
import { LANG_TAG, currentLang } from '@/i18n';
import { PlantCard } from '@/components/PlantCard';
import { routeForError } from '../Station/errors';
import { plantCardProps } from './cardProps';
import { SpinCard } from '@/components/PlantCard';
import { BackButton, PAGE_HEADER_ROW } from '@/components/PageHeader';
import { buttonGreen, cream, creamA, forest, forestGround, gold, goldA, goldButton, goldPill, goldRim, primaryButton, secondaryButton } from '@/theme/themeA';

const CARD_SCALE = 1.3;
const CARD_W = 240;
const CARD_H = 336;
const ff = "Prompt, 'Noto Sans SC'";

export default function CardDetail() {
  const { id } = useParams();
  const cid = Number(id);
  if (!Number.isInteger(cid) || cid < 1) return <Navigate to={R.ErrNotFound} replace />;
  return <DetailPage id={cid} />;
}

function DetailPage({ id }: { id: number }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const lang = currentLang();
  const q = useCard(id);
  const settings = usePublicSettings();
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [shareNote, setShareNote] = useState<'copied' | 'failed' | null>(null);
  const noteTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(noteTimer.current), []);
  const errRoute = q.error ? routeForError(q.error) : null;
  if (errRoute && errRoute !== R.ErrOffline) return <Navigate to={errRoute} replace />;
  if (q.error && (q.error as { code?: string }).code === 'CARD_NOT_FOUND')
    return <Navigate to={R.ErrNotFound} replace />;
  const d = q.data;
  const front = side === 'front';
  const quizGp = settings.data?.gp_sources.quiz ?? 20;
  // only main and explorer cards go into a duel deck (04 §3: knowledge, royal and secret cards are collect-only)
  const duel = !!d && (d.card.kind === 'hero' || d.card.kind === 'explorer') && d.card.tier !== 'heritage';

  async function share() {
    if (!d) return;
    const title = 'Botanic Card Quest';
    const text = t('carddetail_share_text', { name: d.card.cardName });
    const url = d.share.page;
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (e) {
        if ((e as DOMException)?.name === 'AbortError') return;
      }
    }
    let note: 'copied' | 'failed' = 'copied';
    try {
      await navigator.clipboard.writeText(`${text}
${url}`);
    } catch {
      note = 'failed';
    }
    setShareNote(note);
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => setShareNote(null), 2500);
  }

  const tab = (on: boolean, label: string, onClick: () => void) => (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={onClick}
      style={{
        height: 48,
        padding: '0 18px',
        borderRadius: 15,
        border: 'none',
        background: on ? buttonGreen : 'transparent',
        boxShadow: on ? `inset 0 -4px 0 ${gold}` : 'none',
        fontFamily: ff,
        fontWeight: 800,
        fontSize: 17,
        color: on ? cream : forest,
        cursor: 'pointer',
      }}
    >
      {label}
    </button>
  );

  return (
    <div
      lang={LANG_TAG[lang]}
      style={{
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
        padding: '16px 16px 26px',
        gap: 14,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '50%',
          top: 340,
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
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 34,
          top: 160,
          fontSize: 26,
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
          right: 30,
          top: 470,
          fontSize: 22,
          color: gold,
          animation: 'twinkle 2s ease-in-out .6s infinite',
        }}
      >
        ✦
      </span>
      <div style={{ position: 'relative', ...PAGE_HEADER_ROW }}>
        <BackButton onClick={() => (window.history.length > 1 ? nav(-1) : nav(R.Collection))} />
        <div
          role="tablist"
          aria-label={t('carddetail_card_side')}
          style={{ ...goldPill, marginLeft: 'auto', display: 'flex', borderRadius: 18, gap: 0 }}
        >
          {tab(front, t('common_page'), () => setSide('front'))}
          {tab(!front, t('carddetail_back'), () => setSide('back'))}
        </div>
      </div>

      <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', paddingTop: 12, minHeight: 470 }}>
        {d ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ ...goldRim(20), width: CARD_W * CARD_SCALE + 8, height: CARD_H * CARD_SCALE + 8 }}>
              <div style={{ transform: `scale(${CARD_SCALE})`, transformOrigin: 'top left', width: CARD_W, height: CARD_H }}>
                <SpinCard side={side} onSide={setSide}>
                  {(face) => <PlantCard {...plantCardProps(d.card, (date) => t('carddetail_got_on_date', { date }))} side={face} width={CARD_W} />}
                </SpinCard>
              </div>
            </div>
            <p style={{ margin: '10px 0 0', fontWeight: 700, fontSize: 16, color: cream, textAlign: 'center' }}>{t('carddetail_rotate_hint')}</p>
          </div>
        ) : !q.error ? (
          <span aria-hidden="true" className="bcq-skeleton" style={{ display: 'block', width: CARD_W * CARD_SCALE + 8, height: CARD_H * CARD_SCALE + 8, borderRadius: 20, background: creamA(0.6) }} />
        ) : (
          <button
            type="button"
            onClick={() => q.refetch()}
            style={{
              ...secondaryButton,
              alignSelf: 'center',
              height: 56,
              padding: '0 24px',
              fontFamily: ff,
              fontSize: 18,
              cursor: 'pointer',
            }}
          >
            {t('common_try_again')}
          </button>
        )}
      </div>

      <div style={{ position: 'relative', marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {d?.quiz.available ? (
          <Link
            to={P.quiz(id)}
            style={{
              position: 'relative',
              overflow: 'hidden',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              ...goldButton,
              fontSize: 20,
              textDecoration: 'none',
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
                background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.6), transparent)',
                animation: 'shine 2.4s ease-in-out infinite',
              }}
            />
            {t('result_bonus_question_gp', { gp: quizGp })}
          </Link>
        ) : null}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <button
            type="button"
            disabled={!d}
            onClick={() => void share()}
            aria-live="polite"
            style={{
              ...secondaryButton,
              gridColumn: 1,
              fontFamily: ff,
              fontSize: shareNote ? 17 : 20,
              cursor: 'pointer',
              opacity: d ? 1 : 0.6,
            }}
          >
            {shareNote === 'copied' ? t('carddetail_link_copied') : shareNote === 'failed' ? t('carddetail_share_failed') : t('common_share')}
          </button>
          {duel ? (
            <Link
              to={R.DeckBuilder}
              style={{
                gridColumn: 2,
                position: 'relative',
                overflow: 'hidden',
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                ...primaryButton,
                fontSize: 20,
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
                  background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.5), transparent)',
                  animation: 'shine 2.6s ease-in-out infinite',
                }}
              />
              {t('carddetail_add_to_deck')}
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}
