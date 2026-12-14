// Login (/login) · design: handoff/design/screens/Login.dc.html (docs/02, docs/03 §1, docs/04 §7.1).
// Phone → POST /auth/otp → 6 OTP boxes → POST /auth/verify (intent login):
//   session → /map if the run is still active, else /start/mode · choose → /login/pick · new → /start/mode.
// The design's dashed "ต้นแบบ:" chip is not built (docs/11); its slot holds the error line so the layout does not jump.
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { IMG } from '@/assets/manifest';
import { GameImage } from '@/components/GameImage';
import { R } from '@/app/paths';
import { setFlow } from '@/app/flow';
import { VISUAL_MODE } from '@/app/env';
import { DemoSlot } from '@/demo';
import { LANG_TAG, currentLang } from '@/i18n';
import { useFixtures } from '@/api/client';
import { requestOtp, verifyOtp } from '@/api/onboarding';
import { becomePlayer } from '@/api/session';
import { errorKey, goAfterSignIn, PICK_KEY } from './signin';

const FONT = "Prompt, 'Noto Sans SC', sans-serif";
const LEN = 6;
const digitsOf = (s: string) => s.replace(/\D/g, '');
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function Login() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  // ?fixture=design shows the design's state: code sent to 081-234-4521, 4 digits typed, resend in 0:42
  const demo = useFixtures();
  const [phone, setPhone] = useState(demo ? '081-234-4521' : '');
  const [sentTo, setSentTo] = useState<string | null>(demo ? '0812344521' : null);
  /** SMS_PROVIDER=mock: the code the server did not send (shown on screen for testing on a phone) */
  const [code, setCode] = useState<string[]>(() => (demo ? ['4', '8', '2', '1', '', ''] : Array(LEN).fill('')));
  const [resendAt, setResendAt] = useState(() => (demo ? Date.now() + 42_000 : 0));
  const [now, setNow] = useState(() => Date.now());
  const [focused, setFocused] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const routeState = useLocation().state as { transfer?: string } | null;
  const [error, setError] = useState(() => (routeState?.transfer === 'failed' ? t('login_transfer_failed') : ''));
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  const left = Math.max(0, Math.ceil((resendAt - now) / 1000));
  useEffect(() => {
    if (VISUAL_MODE || left <= 0) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [left]);

  const sent = sentTo != null && sentTo === digitsOf(phone);
  const firstEmpty = code.findIndex((c) => !c);
  const active = focused ?? (sent ? firstEmpty : -1);

  async function send() {
    const p = digitsOf(phone);
    if (p.length < 9 || p.length > 15) return setError(t('login_err_phone_invalid'));
    setBusy(true);
    setError('');
    try {
      const r = await requestOtp(p);
      if (r.dev_code && import.meta.env.DEV) console.info('[dev] OTP', r.dev_code);
      setSentTo(p);
      // mock SMS (server answered dev_code): the boxes get the code just sent, the player taps play
      const mock = r.dev_code && /^\d+$/.test(r.dev_code) ? r.dev_code.slice(0, LEN).split('') : null;
      setCode(mock ?? Array(LEN).fill(''));
      setNow(Date.now());
      setResendAt(Date.now() + r.resend_in * 1000);
      if (!mock) setTimeout(() => boxes.current[0]?.focus(), 0);
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  }

  async function verify(digits: string[], to = sentTo) {
    const value = digits.join('');
    if (value.length < LEN) {
      boxes.current[
        Math.max(
          0,
          digits.findIndex((c) => !c),
        )
      ]?.focus();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const r = await verifyOtp({ phone: to!, code: value, intent: 'login' });
      if (r.kind === 'session') {
        becomePlayer(qc, r.player);
        await goAfterSignIn(qc, nav);
      } else if (r.kind === 'choose') {
        sessionStorage.setItem(PICK_KEY, JSON.stringify({ phone: to, players: r.players, can_add: r.can_add }));
        nav(R.LoginPick);
      } else {
        // a phone with no player yet: choose a mode, Register then skips the OTP (cookie bcq_pending)
        setFlow({ phoneVerified: to! });
        nav(R.Mode);
      }
    } catch (e) {
      setError(t(errorKey(e)));
      setCode(Array(LEN).fill(''));
      boxes.current[0]?.focus();
    } finally {
      setBusy(false);
    }
  }

  function fill(from: number, raw: string) {
    const d = digitsOf(raw);
    const next = [...code];
    if (!d) next[from] = '';
    for (let i = 0; i < d.length && from + i < LEN; i++) next[from + i] = d[i];
    setCode(next);
    setError('');
    const to = Math.min(LEN - 1, from + d.length);
    if (d) boxes.current[to]?.focus();
    if (d && next.every(Boolean)) void verify(next);
  }

  const onPlay = () => (sent ? void verify(code) : void send());

  /** demo mode only (DemoSlot): the code arrives without an SMS — send to `p`, type the code, verify */
  async function demoSignIn(p: string) {
    setPhone(p);
    const r = await requestOtp(p);
    const digits = (r.dev_code ?? '482100').split('');
    setSentTo(p);
    setCode(digits);
    await verify(digits, p);
  }

  return (
    <div
      lang={LANG_TAG[currentLang()]}
      style={{
        width: '100%',
        maxWidth: 480,
        margin: '0 auto',
        minHeight: '100dvh',
        boxSizing: 'border-box',
        background: '#1B3B2B',
        fontFamily: FONT,
        color: '#F7F2E6',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
        padding: '16px 18px 26px',
        gap: 14,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '50%',
          top: 250,
          width: 760,
          height: 760,
          margin: '-380px 0 0 -380px',
          borderRadius: '50%',
          background: 'repeating-conic-gradient(rgba(232, 201, 90, 0.3) 0 8deg, rgba(232, 201, 90, 0) 8deg 20deg)',
          WebkitMaskImage: 'radial-gradient(circle, #000 10%, transparent 58%)',
          maskImage: 'radial-gradient(circle, #000 10%, transparent 58%)',
          animation: 'spin 22s linear infinite',
        }}
      />
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10 }}>
        <Link
          to={R.Main}
          aria-label={t('common_back')}
          style={{
            width: 50,
            height: 50,
            flexShrink: 0,
            borderRadius: 16,
            background: '#FFFDF8',
            border: '3px solid #0E2419',
            boxSizing: 'border-box',
            boxShadow: '0 4px 0 #0E2419',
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
      </div>
      <GameImage
        src={IMG.mascot_pruk}
        alt=""
        style={{
          position: 'relative',
          alignSelf: 'center',
          height: 150,
          objectFit: 'contain',
          animation: 'bob 2.4s ease-in-out infinite',
        }}
      />
      <h1
        style={{
          margin: 0,
          fontWeight: 900,
          fontSize: 38,
          lineHeight: 1.1,
          textAlign: 'center',
          color: '#FFFDF8',
          textShadow: '0 3px 0 #0E2419, 3px 0 0 #0E2419, -3px 0 0 #0E2419, 0 -3px 0 #0E2419, 0 6px 0 #000',
          animation: 'pop .6s cubic-bezier(.3,1.6,.5,1) both',
        }}
      >
        {t('login_continue_playing')}
      </h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onPlay();
        }}
        style={{ display: 'contents' }}
      >
        <label
          htmlFor="login-phone"
          style={{
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            fontWeight: 800,
            fontSize: 18,
          }}
        >
          {/* the label also wraps the send button: name the field by its text only */}
          <span id="login-phone-label">{t('common_phone')}</span>
          <span style={{ display: 'flex', gap: 10 }}>
            <input
              id="login-phone"
              aria-labelledby="login-phone-label"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value.replace(/[^\d\s+-]/g, ''));
                setError('');
                // another number: the code sent to the old one must not stay in the boxes
                if (sentTo && digitsOf(e.target.value) !== sentTo) {
                  setCode(Array(LEN).fill(''));
                }
              }}
              style={{
                height: 66,
                padding: '0 16px',
                borderRadius: 18,
                background: '#FFFDF8',
                color: '#1B3B2B',
                border: '3px solid #0E2419',
                boxSizing: 'border-box',
                width: '100%',
                minWidth: 0,
                flex: 1,
                fontFamily: FONT,
                fontWeight: 900,
                fontSize: 26,
                letterSpacing: 1,
              }}
            />
            {!sent ? (
              <button
                type="button"
                onClick={() => void send()}
                disabled={busy}
                style={{
                  flexShrink: 0,
                  height: 66,
                  padding: '0 16px',
                  boxSizing: 'border-box',
                  borderRadius: 18,
                  border: '3px solid #0E2419',
                  background: '#E8C95A',
                  color: '#1B3B2B',
                  fontFamily: FONT,
                  fontWeight: 900,
                  fontSize: 18,
                  boxShadow: '0 4px 0 #0E2419',
                  opacity: busy ? 0.6 : 1,
                }}
              >
                {t('register_send_otp')}
              </button>
            ) : null}
          </span>
        </label>
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 18 }}>
            <span>{t('login_otp_code')}</span>
            {sent && left > 0 ? (
              <span style={{ color: '#E8C95A' }} aria-live="polite">
                {t('login_resend_in', { time: mmss(left) })}
              </span>
            ) : sent ? (
              <button
                type="button"
                onClick={() => void send()}
                disabled={busy}
                style={{
                  height: 48,
                  margin: '-10px 0',
                  padding: 0,
                  border: 'none',
                  background: 'none',
                  color: '#E8C95A',
                  fontFamily: FONT,
                  fontWeight: 800,
                  fontSize: 18,
                  textDecoration: 'underline',
                }}
              >
                {t('login_resend')}
              </button>
            ) : null}
          </div>
          <div style={{ display: 'flex', gap: 6 }} role="group" aria-label={t('login_6_digit_code')}>
            {code.map((c, i) => (
              <input
                key={i}
                ref={(el) => {
                  boxes.current[i] = el;
                }}
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={LEN}
                autoComplete={i === 0 ? 'one-time-code' : 'off'}
                aria-label={`${t('login_otp_digit')} ${i + 1}`}
                value={c}
                disabled={!sent}
                onFocus={(e) => {
                  setFocused(i);
                  e.target.select();
                }}
                onBlur={() => setFocused(null)}
                onChange={(e) => fill(i, e.target.value.replace(c, '') || e.target.value)}
                onPaste={(e) => {
                  e.preventDefault();
                  fill(i, e.clipboardData.getData('text'));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Backspace' && !c && i > 0) {
                    e.preventDefault();
                    const next = [...code];
                    next[i - 1] = '';
                    setCode(next);
                    boxes.current[i - 1]?.focus();
                  } else if (e.key === 'ArrowLeft' && i > 0) boxes.current[i - 1]?.focus();
                  else if (e.key === 'ArrowRight' && i < LEN - 1) boxes.current[i + 1]?.focus();
                }}
                style={{
                  width: 0,
                  minWidth: 0,
                  boxSizing: 'border-box',
                  textAlign: 'center',
                  fontFamily: FONT,
                  flex: 1,
                  height: 64,
                  borderRadius: 16,
                  background: '#FFFDF8',
                  color: '#1B3B2B',
                  border: `3px solid ${i === active ? '#E8C95A' : '#0E2419'}`,
                  fontWeight: 900,
                  fontSize: 30,
                  outline: 'none',
                  opacity: 1,
                  animation: i === active ? 'beat 1s ease-in-out infinite' : undefined,
                }}
              />
            ))}
          </div>
        </div>
        <button
          type="submit"
          disabled={busy}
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
            border: '3px solid #0E2419',
            boxShadow: '0 7px 0 #0E2419',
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
          {t('login_play')}
        </button>
      </form>
      <Link
        to={R.Mode}
        style={{ position: 'relative', textAlign: 'center', fontWeight: 900, fontSize: 18, color: '#E8C95A' }}
      >
        {t('login_no_account_start_new')}
      </Link>
      <p
        role="alert"
        style={{
          position: 'relative',
          margin: 0,
          minHeight: 38,
          alignSelf: 'center',
          textAlign: 'center',
          fontWeight: 800,
          fontSize: 16,
          lineHeight: 1.35,
          color: '#F2B8A8',
        }}
      >
        {error}
      </p>
      <DemoSlot page="login" api={{ signIn: demoSignIn }} style={{ position: 'relative' }} />
    </div>
  );
}
