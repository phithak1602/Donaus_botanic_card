// PaySuccess (/start/pay/success?order=<id>) — design/screens/PaySuccess.dc.html.
// Reads the order (GET /orders/:id, polled while the gateway has not confirmed yet). Team / school: invite card
// (QR of <origin>/join?code=…, the 6-letter join code, share) + seats taken x/y from GET /groups/:id and a link
// to GroupHost. Solo: no invite card. "Let's start!" clears the purchase flow and opens the Tutorial.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { playSound } from '@/games/_shared/sound';
import type { GroupMemberView } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { P, R } from '@/app/paths';
import { clearFlow, getFlow } from '@/app/flow';
import { currentLang, LANG_TAG } from '@/i18n';
import { useFixtures } from '@/api/client';
import { useGroup, useOrder } from '@/api/onboarding';
import { QrImage } from '@/components/QrImage';
import { MainButton } from '@/components/PurchaseUi';

const INK = '#1B3B2B';
/** order shown in ?fixture=design mode when no ?order= is given (the fixture answers the design's team order) */
const DESIGN_ORDER_ID = 4702;
/** member circles shown before the x/y count (the design: 4 seats) */
const SLOTS = 4;
const MEMBER_BG = ['#2F7D4A', '#2B7FAE', '#C8553D', '#8B5FBF'];

const CONFETTI = (() => {
  const cs = ['#E8C95A', '#2F7D4A', '#C8553D', '#2B7FAE', '#E8B4C8', '#8B5FBF', '#7FC8A9'];
  return Array.from({ length: 22 }, (_, i) => ({
    x: (i * 37) % 370,
    w: i % 3 === 0 ? 8 : 12,
    h: i % 3 === 0 ? 8 : 6,
    r: i % 3 === 0 ? '50%' : '2px',
    c: cs[i % cs.length],
    dur: `${3.5 + (i % 5) * 0.6}s`,
    delay: `${(-(i * 0.37)).toFixed(2)}s`,
  }));
})();

/** short name for a 54 px circle: the first word (Thai has no spaces: ใบบัว → ใบ), at most 4 characters */
function shortName(nickname: string, lang: string) {
  let word = nickname.trim();
  try {
    const seg = new Intl.Segmenter(lang, { granularity: 'word' });
    word = [...seg.segment(word)].find((s) => s.isWordLike)?.segment ?? word;
    return [...new Intl.Segmenter(lang, { granularity: 'grapheme' }).segment(word)]
      .slice(0, 4)
      .map((s) => s.segment)
      .join('');
  } catch {
    return [...word].slice(0, 3).join('');
  }
}

/** one-line title that steps its font size down (to 18 px) when a language does not fit, then wraps */
function useFitOneLine(ref: React.RefObject<HTMLElement | null>, key: string) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = '';
      el.style.whiteSpace = 'nowrap';
      let size = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth && size > 18) el.style.fontSize = `${--size}px`;
      if (el.scrollWidth > el.clientWidth) el.style.whiteSpace = 'normal';
    };
    fit();
    let on = true;
    document.fonts?.ready.then(() => on && fit());
    return () => {
      on = false;
    };
  }, [ref, key]);
}

export default function PaySuccess() {
  const fixtures = useFixtures();
  const [qs] = useSearchParams();
  const id = Number(qs.get('order')) || getFlow().orderId || (fixtures ? DESIGN_ORDER_ID : null);
  if (!id) return <Navigate to="/" replace />;
  return <PaySuccessPage id={id} />;
}

function PaySuccessPage({ id }: { id: number }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const lang = currentLang();
  const order = useOrder(id);
  const o = order.data;
  const group = o && o.kind !== 'solo' ? o.group : null;
  const members = useGroup(group?.id);
  const [copied, setCopied] = useState(false);
  const inviteTitle = useRef<HTMLHeadingElement>(null);
  useFitOneLine(inviteTitle, `${lang}:${o?.status}:${o?.group?.id}`);

  useEffect(() => {
    if (o?.status === 'failed') nav(`${R.PayFailed}?order=${id}`, { replace: true });
  }, [o?.status, id, nav]);
  // paid: the bright chord once
  const paid = o?.status === 'paid';
  useEffect(() => {
    if (paid) playSound('success');
  }, [paid]);
  const qc = useQueryClient();
  const runMade = paid || o?.status === 'invoiced';
  useEffect(() => {
    if (runMade) void qc.invalidateQueries({ queryKey: ['run'] });
  }, [runMade, qc]);

  const inviteUrl = useMemo(
    () => (group ? `${location.origin}/join?code=${encodeURIComponent(group.join_code)}` : ''),
    [group],
  );

  const start = () => {
    clearFlow();
    nav(R.Tutorial);
  };

  async function share() {
    if (!group) return;
    const text = `${t('paysuccess_invite_friends_to_your_team')} ${t('paysuccess_code_n', { code: group.join_code })}`;
    try {
      if (navigator.share) return await navigator.share({ title: group.name, text, url: inviteUrl });
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${inviteUrl}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      /* clipboard blocked: the code and QR stay on screen */
    }
  }

  const root: React.CSSProperties = {
    width: '100%',
    maxWidth: 480,
    margin: '0 auto',
    minHeight: '100dvh',
    boxSizing: 'border-box',
    background: '#F7F2E6',
    fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
    color: INK,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: '22px 20px 26px',
    gap: 16,
    position: 'relative',
    overflow: 'hidden',
  };

  // still waiting for the gateway (card return before the webhook) or loading
  if (!o || o.status === 'pending' || o.status === 'failed') {
    return (
      <div lang={LANG_TAG[lang]} style={{ ...root, justifyContent: 'center' }}>
        <span
          aria-hidden="true"
          style={{
            width: 64,
            height: 64,
            borderRadius: '50%',
            border: '6px solid #CFE0D2',
            borderTopColor: '#2F7D4A',
            animation: 'spin 1s linear infinite',
          }}
        />
        <p role="status" style={{ margin: 0, fontWeight: 800, fontSize: 20, textAlign: 'center' }}>
          {order.isError ? t('statusscreen_something_went_wrong') : t('paysuccess_checking')}
        </p>
      </div>
    );
  }

  const seats = members.data?.seats ?? o.seats;
  const used = members.data?.seats_used ?? 0;
  const list: GroupMemberView[] = members.data?.members ?? [];
  const slots = Math.min(SLOTS, seats);
  const textShadow = `0 3px 0 ${INK}, 3px 0 0 ${INK}, -3px 0 0 ${INK}, 0 -3px 0 ${INK}, 2px 2px 0 ${INK}, -2px -2px 0 ${INK}, 2px -2px 0 ${INK}, -2px 2px 0 ${INK}, 0 6px 0 #0E2419`;

  // solo: only the tick, the title and "เริ่มเลย!" — kept together in the middle of the screen (owner, 2026-12-08)
  // instead of the title at the top and the button at the bottom; a team / school keeps the design's layout
  return (
    <div lang={LANG_TAG[lang]} style={group ? root : { ...root, justifyContent: 'center', gap: 28 }}>
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
        {CONFETTI.map((b, i) => (
          <span
            key={i}
            style={{
              position: 'absolute',
              top: -30,
              left: b.x,
              width: b.w,
              height: b.h,
              borderRadius: b.r,
              background: b.c,
              animation: `confetti__PaySuccess ${b.dur} linear ${b.delay} infinite`,
            }}
          />
        ))}
      </div>

      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
        <div
          style={{
            position: 'relative',
            width: 96,
            height: 96,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: -40,
              borderRadius: '50%',
              background:
                'repeating-conic-gradient(rgba(232, 201, 90, 0.55) 0 10deg, rgba(232, 201, 90, 0) 10deg 24deg)',
              WebkitMaskImage: 'radial-gradient(circle, #000 25%, transparent 70%)',
              maskImage: 'radial-gradient(circle, #000 25%, transparent 70%)',
              animation: 'spin 14s linear infinite',
            }}
          />
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: '50%',
              border: '4px solid #2F7D4A',
              animation: 'ripple 1.6s ease-out infinite',
            }}
          />
          <span
            aria-hidden="true"
            style={{
              position: 'relative',
              width: 84,
              height: 84,
              borderRadius: '50%',
              background: '#2F7D4A',
              border: `4px solid ${INK}`,
              boxShadow: `0 5px 0 ${INK}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              animation: 'pop .6s cubic-bezier(.3, 1.6, .5, 1) both',
            }}
          >
            <svg
              width="46"
              height="46"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 12l5 5 9-10" />
            </svg>
          </span>
        </div>
        <h1 style={{ margin: 0, fontWeight: 900, fontSize: 40, textAlign: 'center', color: '#FFFDF8', textShadow }}>
          {t(o.status === 'invoiced' ? 'paysuccess_invoiced' : o.method === 'free' ? 'paysuccess_free' : 'paysuccess_paid')}
        </h1>
      </div>

      {group ? (
        <>
          <div
            style={{
              position: 'relative',
              width: '100%',
              background: '#FFFFFF',
              border: `3px solid ${INK}`,
              borderRadius: 26,
              padding: 18,
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
              boxShadow: `0 6px 0 ${INK}`,
            }}
          >
            <img
              src={IMG.mascot_chompu}
              alt=""
              aria-hidden="true"
              style={{
                position: 'absolute',
                right: -6,
                top: -52,
                width: 84,
                height: 96,
                objectFit: 'contain',
                animation: 'jump__PaySuccess 1.2s ease-in-out infinite',
              }}
            />
            <h2
              ref={inviteTitle}
              style={{ width: '100%', margin: 0, fontWeight: 900, fontSize: 24, textAlign: 'center' }}
            >
              {t('paysuccess_invite_friends_to_your_team')}
            </h2>
            <div
              style={{
                width: 180,
                height: 180,
                borderRadius: 16,
                border: '3px dashed #B8AE98',
                background: '#F7F2E6',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <span data-visual-mask="" style={{ display: 'block' }}>
                <QrImage value={inviteUrl} size={164} alt={t('paysuccess_invite_qr')} dark={INK} light="#F7F2E6" />
              </span>
            </div>
            <div
              role="img"
              aria-label={t('paysuccess_code_n', { code: group.join_code })}
              style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 6, width: '100%' }}
            >
              {group.join_code.split('').map((ch, i) => (
                <span
                  key={i}
                  aria-hidden="true"
                  style={{
                    height: 50,
                    borderRadius: 12,
                    background: INK,
                    color: '#E8C95A',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 900,
                    fontSize: 26,
                    animation: `hop__PaySuccess 1.8s ease-in-out ${(i * 0.12).toFixed(2)}s infinite`,
                  }}
                >
                  {ch}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={share}
              style={{
                height: 50,
                margin: 0,
                padding: '0 28px',
                borderRadius: 16,
                border: `3px solid ${INK}`,
                background: '#E8C95A',
                boxShadow: `0 4px 0 ${INK}`,
                fontFamily: "Prompt, 'Noto Sans SC'",
                fontWeight: 900,
                fontSize: 18,
                color: INK,
              }}
            >
              {t('common_share')}
            </button>
            {copied ? (
              <span role="status" style={{ fontWeight: 800, fontSize: 16, color: '#2F7D4A' }}>
                {t('paysuccess_link_copied')}
              </span>
            ) : null}
          </div>

          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10 }}>
            {Array.from({ length: slots }, (_, i) => {
              const m = list[i];
              return m ? (
                <span
                  key={i}
                  title={m.nickname}
                  style={{
                    width: 54,
                    height: 54,
                    borderRadius: '50%',
                    background: MEMBER_BG[i % MEMBER_BG.length],
                    border: `3px solid ${INK}`,
                    color: '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 900,
                    fontSize: 18,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    animation: `pop .5s cubic-bezier(.3, 1.6, .5, 1) ${(0.3 + i * 0.15).toFixed(2)}s both`,
                  }}
                >
                  {shortName(m.nickname, lang)}
                </span>
              ) : (
                <span
                  key={i}
                  aria-hidden="true"
                  style={{
                    width: 54,
                    height: 54,
                    borderRadius: '50%',
                    border: '3px dashed #9DB39F',
                    boxSizing: 'border-box',
                  }}
                />
              );
            })}
            <span style={{ fontWeight: 900, fontSize: 26, marginLeft: 4 }}>{`${used}/${seats}`}</span>
          </div>
        </>
      ) : null}

      <MainButton onClick={start} style={{ width: '100%', boxSizing: 'border-box', ...(group ? null : { marginTop: 0 }) }}>
        {t('paysuccess_let_s_start')}
      </MainButton>
      {group ? (
        <Link to={P.group(group.id)} style={{ textAlign: 'center', fontWeight: 900, fontSize: 17, color: '#E8C95A' }}>
          {t('paysuccess_see_group_members')}
        </Link>
      ) : null}
    </div>
  );
}
