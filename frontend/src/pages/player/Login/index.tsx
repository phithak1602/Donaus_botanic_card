// Login (/login) · design: handoff/design/screens/Login.dc.html (docs/02, docs/03 §1, docs/04 §7.1).
// Phone + 6-digit PIN → POST /auth/pin/verify (intent login) (SMS OTP retired 2026-12-16):
//   session → /map if the run is still active, else /start/mode · choose → /login/pick · new → /start/mode
//   · set_pin (a temporary code from staff) → /set-pin.
// The design's dashed "ต้นแบบ:" chip is not built (docs/11); its slot holds the error line so the layout does not jump.
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { IMG } from '@/assets/manifest';
import { GameImage } from '@/components/GameImage';
import PinInput from '@/components/PinInput';
import { R } from '@/app/paths';
import { setFlow } from '@/app/flow';
import { DemoSlot } from '@/demo';
import { LANG_TAG, currentLang } from '@/i18n';
import { isApiError } from '@/api/client';
import { pinVerify } from '@/api/onboarding';
import { becomePlayer } from '@/api/session';
import { errorKey, goAfterSignIn, PICK_KEY } from './signin';
import {
  cream,
  creamA,
  errorTone,
  forest,
  forestGround,
  gold,
  goldA,
  goldPill,
  inputField,
  inputFocusOutlineOnForest,
  primaryButton,
} from '@/theme/themeA';

const FONT = "Prompt, 'Noto Sans SC', sans-serif";
const digitsOf = (s: string) => s.replace(/\D/g, '');
const bangkokTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Bangkok',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

export default function Login() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [phoneFocus, setPhoneFocus] = useState(false);
  const [busy, setBusy] = useState(false);
  const routeState = useLocation().state as { transfer?: string } | null;
  const [error, setError] = useState(() => (routeState?.transfer === 'failed' ? t('login_transfer_failed') : ''));

  function messageOf(e: unknown): string {
    if (isApiError(e, 'PIN_LOCKED')) {
      const until = (e.details as { locked_until?: string } | undefined)?.locked_until;
      return until ? t('login_err_pin_locked', { time: bangkokTime(until) }) : t('login_err_pin_locked_plain');
    }
    return t(errorKey(e));
  }

  async function signIn(rawPhone = phone, value = pin) {
    if (busy) return;
    const p = digitsOf(rawPhone);
    if (p.length < 9 || p.length > 15) return setError(t('login_err_phone_invalid'));
    if (!/^\d{6}$/.test(value)) return setError(t('pin_err_length'));
    setBusy(true);
    setError('');
    try {
      const r = await pinVerify({ phone: p, pin: value, intent: 'login' });
      if (r.kind === 'session') {
        becomePlayer(qc, r.player);
        await goAfterSignIn(qc, nav);
      } else if (r.kind === 'choose') {
        sessionStorage.setItem(PICK_KEY, JSON.stringify({ phone: p, players: r.players, can_add: r.can_add }));
        nav(R.LoginPick);
      } else if (r.kind === 'set_pin') {
        nav(R.SetPin, { state: { via: 'temp', phone: p } });
      } else {
        setFlow({ phoneVerified: p });
        nav(R.Mode);
      }
    } catch (e) {
      setError(messageOf(e));
      setPin('');
    } finally {
      setBusy(false);
    }
  }

  /** demo mode only (DemoSlot): sign in with the fixture's sample PIN */
  async function demoSignIn(p: string) {
    setPhone(p);
    setPin('482913');
    await signIn(p, '482913');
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
        ...forestGround,
        fontFamily: FONT,
        color: cream,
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
          background: `repeating-conic-gradient(${goldA(0.3)} 0 8deg, ${goldA(0)} 8deg 20deg)`,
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
            ...goldPill,
            borderRadius: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: forest,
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
          color: cream,
          textShadow: `0 3px 0 ${forest}, 3px 0 0 ${forest}, -3px 0 0 ${forest}, 0 -3px 0 ${forest}, 0 6px 0 ${forest}`,
          animation: 'pop .6s cubic-bezier(.3,1.6,.5,1) both',
        }}
      >
        {t('login_continue_playing')}
      </h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void signIn();
        }}
        style={{ display: 'contents' }}
      >
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label htmlFor="login-phone" style={{ fontWeight: 800, fontSize: 18, lineHeight: 1.6 }}>
            {t('common_phone')}
          </label>
          <input
            id="login-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value.replace(/[^\d\s+-]/g, ''));
              setError('');
            }}
            onFocus={() => setPhoneFocus(true)}
            onBlur={() => setPhoneFocus(false)}
            style={{
              ...inputField,
              ...(phoneFocus ? inputFocusOutlineOnForest : null),
              height: 66,
              padding: '0 16px',
              borderRadius: 18,
              width: '100%',
              minWidth: 0,
              boxSizing: 'border-box',
              fontWeight: 900,
              fontSize: 26,
              letterSpacing: 1,
            }}
          />
        </div>
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <PinInput
            id="login-pin"
            label={t('pin_enter_label')}
            value={pin}
            onChange={(v) => {
              setPin(v);
              setError('');
            }}
            autoComplete="current-password"
            invalid={!!error}
            describedBy="login-pin-help"
          />
          <p
            id="login-pin-help"
            style={{ margin: 0, fontWeight: 700, fontSize: 16, lineHeight: 1.6, color: creamA(0.85) }}
          >
            {t('pin_temp_hint')}
          </p>
        </div>
        <button
          type="submit"
          disabled={busy}
          aria-busy={busy || undefined}
          style={{
            ...primaryButton,
            opacity: busy ? 0.75 : 1,
            position: 'relative',
            overflow: 'hidden',
            marginTop: 'auto',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            height: 74,
            borderRadius: 22,
            boxShadow: `0 7px 0 ${forest}`,
            fontFamily: FONT,
            fontWeight: 900,
            fontSize: 26,
            textShadow: `0 2px 0 ${forest}`,
            animation: 'pulse 1.6s ease-in-out infinite',
            padding: 0,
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
          {t('login_signin')}
        </button>
      </form>
      <p
        style={{
          position: 'relative',
          margin: 0,
          textAlign: 'center',
          fontWeight: 800,
          fontSize: 16,
          lineHeight: 1.6,
          color: gold,
        }}
      >
        {t('pin_forgot')}
      </p>
      <Link
        to={R.Mode}
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: 48,
          textAlign: 'center',
          fontWeight: 900,
          fontSize: 18,
          color: gold,
        }}
      >
        {t('login_no_account_start_new')}
      </Link>
      <p
        role="alert"
        style={{
          position: 'relative',
          margin: 0,
          minHeight: '4.8em',
          alignSelf: 'center',
          textAlign: 'center',
          fontWeight: 800,
          fontSize: 16,
          lineHeight: 1.6,
          color: errorTone,
        }}
      >
        {error}
      </p>
      <DemoSlot page="login" api={{ signIn: demoSignIn }} style={{ position: 'relative' }} />
    </div>
  );
}
