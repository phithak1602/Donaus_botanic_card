// Mode (/start/mode) · design: handoff/design/screens/Mode.dc.html (docs/02, docs/04 §7).
// Difficulty (max ATK from settings.max_atk) × player type (solo / team / school, prices from settings.prices)
// × seats (bounds from settings.group_sizes) → flow store → /start/register.
// The design's dashed "ต้นแบบ: จ่ายแบบโรงเรียน" chip is not built (docs/11); its slot holds the error line.
import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { Mode as GameMode, OrderKind, PublicSettings } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { GameImage } from '@/components/GameImage';
import { R } from '@/app/paths';
import { getFlow, setFlow } from '@/app/flow';
import { useLeaveStartIfRunInUse } from '@/app/runInUse';
import { LANG_TAG, currentLang } from '@/i18n';
import { useFixtures } from '@/api/client';
import { usePublicSettings } from '@/api/settings';
import { useMe } from '@/api/onboarding';
import { DemoSlot } from '@/demo';
import { PAGE_TITLE } from '@/components/PageHeader';

const FONT = "Prompt, 'Noto Sans SC', sans-serif";
const BTN_FONT = "Prompt, 'Noto Sans SC'"; // as in the design's buttons
const num = new Intl.NumberFormat('en-US');

const LEVELS: { id: GameMode; key: string; stars: string }[] = [
  { id: 'easy', key: 'common_easy', stars: '★☆☆' },
  { id: 'medium', key: 'common_medium', stars: '★★☆' },
  { id: 'hard', key: 'common_hard', stars: '★★★' },
];
const TYPES: { id: OrderKind; key: string; icon: string }[] = [
  { id: 'solo', key: 'common_solo', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6' },
  {
    id: 'team',
    key: 'common_team',
    icon: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM17 11a3 3 0 1 0 0-6M3 20c.7-3 3-5 6-5s5.3 2 6 5M15 15c3 0 5 2 6 5',
  },
  { id: 'school', key: 'common_school', icon: 'M3 9l9-5 9 5-9 5-9-5zM7 11v5c3 2 7 2 10 0v-5' },
];

/** One line of text that shrinks its font size when a long translation (e.g. "Medium" at 28px) would overflow. */
function FitText({ text, size, style }: { text: string; size: number; style: React.CSSProperties }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [fs, setFs] = useState(size);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = size + 'px';
      const ratio = el.clientWidth / el.scrollWidth;
      setFs(ratio < 1 ? Math.floor(size * ratio) : size);
    };
    fit();
    void document.fonts?.ready.then(fit);
  }, [text, size]);
  return (
    <span ref={ref} style={{ ...style, display: 'block', maxWidth: '100%', whiteSpace: 'nowrap', fontSize: fs }}>
      {text}
    </span>
  );
}

/** Seat bounds per type (solo = 1; team / school from settings, max null = no upper limit). */
function bounds(kind: OrderKind, s: PublicSettings | undefined): [number, number] {
  if (kind === 'solo' || !s) return [1, 1];
  const g = s.group_sizes[kind];
  return [g.min, g.max ?? Number.POSITIVE_INFINITY];
}
const clamp = (n: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, n));

/** Price per person shown on the type card. Solo shows the adult price: the child price applies on Register. */
function priceOf(kind: OrderKind, s: PublicSettings | undefined): number | null {
  if (!s) return null;
  return kind === 'solo' ? s.prices.solo_adult : s.prices[kind];
}

export default function Mode() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const settings = usePublicSettings();
  const s = settings.data;
  const demo = useFixtures();
  // "มีบัญชีแล้ว เข้าสู่ระบบ" lives here now (owner, 2026-12-08: off the first page); only when signed out
  const signedOut = !useMe().data;
  const leaving = useLeaveStartIfRunInUse();
  // default = the design's constructor (medium, team, 4); a previous choice in this tab wins (back from Register)
  const [init] = useState(() => {
    const f = demo ? {} : getFlow();
    return { level: f.mode ?? 'medium', type: f.kind ?? 'team', seats: f.seats ?? 4 };
  });
  const [level, setLevel] = useState<GameMode>(init.level);
  const [type, setType] = useState<OrderKind>(init.type);
  const [seatsRaw, setSeatsRaw] = useState<number>(init.seats);
  const [typed, setTyped] = useState<string | null>(null);

  const range = bounds(type, s);
  const seats = s ? clamp(seatsRaw, range) : seatsRaw;
  const free = s?.free_play === true;
  const each = priceOf(type, s);
  const total = free ? t('mode_free') : each != null ? `${num.format(each * seats)} ${t('common_s_5')}` : '';

  function pickType(k: OrderKind) {
    setType(k);
    setTyped(null);
    setSeatsRaw((n) => clamp(n, bounds(k, s)));
  }
  const step = (d: number) => {
    setTyped(null);
    setSeatsRaw(clamp(seats + d, range));
  };
  function next() {
    if (!s) return;
    setFlow({ kind: type, mode: level, seats });
    nav(R.Register);
  }

  const stepBtn: React.CSSProperties = {
    width: 62,
    height: 62,
    borderRadius: 20,
    border: '3px solid #1B3B2B',
    background: '#FFFDF8',
    boxShadow: '0 5px 0 #1B3B2B',
    fontSize: 34,
    fontWeight: 800,
    color: '#1B3B2B',
    lineHeight: 1,
  };

  if (leaving) return null;

  return (
    <div
      lang={LANG_TAG[currentLang()]}
      style={{
        width: '100%',
        maxWidth: 480,
        margin: '0 auto',
        minHeight: '100dvh',
        boxSizing: 'border-box',
        background: '#F7F2E6',
        fontFamily: FONT,
        color: '#1B3B2B',
        display: 'flex',
        flexDirection: 'column',
        padding: '20px 20px 26px',
        gap: 16,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <GameImage
        src={IMG.leaf}
        alt=""
        aria-hidden="true"
        style={{
          width: 220,
          height: 220,
          objectFit: 'contain',
          position: 'absolute',
          right: -70,
          top: 70,
          opacity: 0.13,
          transformOrigin: '80% 80%',
          animation: 'sway__Mode 6s ease-in-out infinite',
        }}
      />
      <GameImage
        src={IMG.leaf}
        alt=""
        aria-hidden="true"
        style={{
          width: 180,
          height: 180,
          objectFit: 'contain',
          position: 'absolute',
          left: -60,
          bottom: 150,
          opacity: 0.12,
          transformOrigin: '20% 80%',
          animation: 'sway__Mode 7s ease-in-out 1s infinite',
        }}
      />
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 12, minHeight: 48 }}>
        <Link
          to={R.Main}
          aria-label={t('common_back_2')}
          style={{
            width: 48,
            height: 48,
            borderRadius: 16,
            background: '#FFFDF8',
            border: '3px solid #1B3B2B',
            boxSizing: 'border-box',
            boxShadow: '0 4px 0 #1B3B2B',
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
        <h1 style={PAGE_TITLE}>{t('mode_choose_mode')}</h1>
      </div>
      <div
        role="img"
        aria-label={t('mode_step_1_of_3')}
        style={{ position: 'relative', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}
      >
        <span
          style={{
            position: 'relative',
            overflow: 'hidden',
            height: 12,
            borderRadius: 999,
            background: '#2F7D4A',
            border: '2px solid #1B3B2B',
          }}
        >
          <span
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              width: '40%',
              background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.7), transparent)',
              animation: 'shine 2s ease-in-out infinite',
            }}
          />
        </span>
        <span style={{ height: 12, borderRadius: 999, background: '#E2DACB', border: '2px solid #CFC6B4' }} />
        <span style={{ height: 12, borderRadius: 999, background: '#E2DACB', border: '2px solid #CFC6B4' }} />
      </div>
      <p
        data-testid="mode-day-pass"
        style={{ position: 'relative', margin: 0, fontWeight: 700, fontSize: 16, lineHeight: 1.6, textAlign: 'center', color: '#1B3B2B', visibility: s ? 'visible' : 'hidden' }}
      >
        {t(free ? 'mode_day_pass_note_free' : 'mode_day_pass_note')}
      </p>

      <section
        aria-label={t('mode_difficulty')}
        style={{ position: 'relative', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}
      >
        {LEVELS.map((l) => {
          const on = level === l.id;
          const atk = s?.max_atk?.[l.id];
          return (
            <button
              key={l.id}
              type="button"
              onClick={() => setLevel(l.id)}
              aria-pressed={on}
              style={{
                height: 156,
                borderRadius: 22,
                border: '3px solid #1B3B2B',
                background: on ? '#1B3B2B' : '#FFFDF8',
                boxShadow: '0 6px 0 #1B3B2B',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                fontFamily: BTN_FONT,
                color: on ? '#F7F2E6' : '#1B3B2B',
                animation: on ? 'pulse 1.8s ease-in-out infinite' : 'none',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  fontSize: 24,
                  letterSpacing: 1,
                  color: '#E8C95A',
                  textShadow: '0 2px 0 #1B3B2B',
                  animation: on ? 'twinkle__Mode 1.2s ease-in-out infinite' : 'none',
                }}
              >
                {l.stars}
              </span>
              <FitText text={t(l.key)} size={28} style={{ fontWeight: 900 }} />
              <span
                style={{
                  fontWeight: 700,
                  fontSize: 14,
                  whiteSpace: 'nowrap',
                  borderRadius: 999,
                  padding: '2px 10px',
                  background: on ? '#C9A227' : '#ECE6D8',
                }}
              >
                ATK {atk != null ? num.format(atk) : '–'}
              </span>
            </button>
          );
        })}
      </section>

      <section
        aria-label={t('mode_player_type')}
        style={{ position: 'relative', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}
      >
        {TYPES.map((it) => {
          const on = type === it.id;
          const p = priceOf(it.id, s);
          return (
            <button
              key={it.id}
              type="button"
              onClick={() => pickType(it.id)}
              aria-pressed={on}
              style={{
                height: 136,
                borderRadius: 22,
                border: '3px solid #1B3B2B',
                background: on ? '#BFE3B4' : '#FFFDF8',
                boxShadow: '0 6px 0 #1B3B2B',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                fontFamily: BTN_FONT,
                color: '#1B3B2B',
              }}
            >
              <span
                style={{
                  width: 50,
                  height: 50,
                  borderRadius: '50%',
                  background: on ? '#FFFDF8' : '#E4EFE3',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  animation: on ? 'bob__Mode 1.4s ease-in-out infinite' : 'none',
                }}
              >
                <svg
                  width="30"
                  height="30"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#1B3B2B"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d={it.icon} />
                </svg>
              </span>
              <span style={{ fontWeight: 900, fontSize: 21 }}>{t(it.key)}</span>
              <span style={{ fontWeight: 700, fontSize: 15 }}>
                {free ? t('mode_free') : p == null ? '' : t(it.id === 'solo' ? 'mode_price' : 'mode_price_person', { price: num.format(p) })}
              </span>
            </button>
          );
        })}
      </section>

      {type !== 'solo' ? (
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 22 }}>
          <button
            type="button"
            onClick={() => step(-1)}
            disabled={!s || seats <= range[0]}
            aria-label={t('mode_fewer_people')}
            style={{ ...stepBtn, opacity: s && seats <= range[0] ? 0.5 : 1 }}
          >
            −
          </button>
          <span style={{ textAlign: 'center', minWidth: 96 }}>
            <input
              inputMode="numeric"
              pattern="[0-9]*"
              aria-label={t('mode_people')}
              value={typed ?? String(seats)}
              onChange={(e) => setTyped(e.target.value.replace(/\D/g, '').slice(0, 4))}
              onBlur={() => {
                if (typed != null) setSeatsRaw(clamp(Number(typed) || range[0], range));
                setTyped(null);
              }}
              onFocus={(e) => e.target.select()}
              style={{
                display: 'block',
                width: 96,
                height: 46,
                margin: '0 auto',
                padding: 0,
                border: 'none',
                background: 'transparent',
                color: 'inherit',
                textAlign: 'center',
                fontFamily: FONT,
                fontWeight: 900,
                fontSize: 46,
                lineHeight: 1,
              }}
            />
            <span style={{ fontWeight: 700, fontSize: 16 }}>{t('mode_people')}</span>
          </span>
          <button
            type="button"
            onClick={() => step(1)}
            disabled={!s || seats >= range[1]}
            aria-label={t('mode_more_people')}
            style={{ ...stepBtn, opacity: s && seats >= range[1] ? 0.5 : 1 }}
          >
            +
          </button>
        </div>
      ) : null}

      <div
        style={{
          position: 'relative',
          marginTop: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          animation: 'rise .5s ease-out both',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10 }} aria-live="polite">
          <GameImage
            src={IMG.coin}
            alt=""
            aria-hidden="true"
            style={{ width: 40, height: 40, objectFit: 'contain' }}
          />
          <span style={{ fontWeight: 900, fontSize: 40 }}>{total}</span>
        </div>
        <button
          type="button"
          onClick={next}
          disabled={!s}
          style={{
            position: 'relative',
            overflow: 'hidden',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            height: 68,
            borderRadius: 22,
            background: '#2F7D4A',
            border: '3px solid #1B3B2B',
            boxShadow: '0 7px 0 #1B3B2B',
            color: '#FFFFFF',
            fontFamily: FONT,
            fontWeight: 900,
            fontSize: 26,
            textShadow: '0 2px 0 #1B5A33',
            animation: 'pulse 1.6s ease-in-out infinite',
            boxSizing: 'content-box',
            padding: 0,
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
          {t('common_next')}
        </button>
      </div>
      {settings.isError ? (
        <p role="alert" style={{ position: 'relative', margin: 0, minHeight: 38, alignSelf: 'center', textAlign: 'center', fontWeight: 800, fontSize: 16, color: '#C8553D' }}>
          {t('statusscreen_something_went_wrong')}
        </p>
      ) : signedOut ? (
        <Link to={R.Login} style={{ position: 'relative', alignSelf: 'center', minHeight: 48, display: 'flex', alignItems: 'center', fontWeight: 800, fontSize: 17, color: '#1B3B2B', textDecoration: 'underline' }}>
          {t('main_have_an_account_sign_in')}
        </Link>
      ) : (
        <div style={{ minHeight: 38 }} />
      )}
      <DemoSlot page="mode" api={{ level }} style={{ position: 'relative' }} />
    </div>
  );
}
