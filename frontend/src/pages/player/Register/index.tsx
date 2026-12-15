// Register (/start/register) — design/screens/Register.dc.html, prop `mode` (solo / team / school).
// Game name, team/school name (buyers; members joining see their group's name), phone + OTP (skipped when
// LoginPick already verified the phone), age group (under 15 needs parent consent, docs/09 PDPA), terms + PDPA.
// Next: POST /auth/verify (intent register) → POST /users → join the group (members) or go to Payment.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import {
  checkNickname,
  type AgeGroup,
  type CurrentRunResponse,
  type Me,
  type OrderKind,
  type PlayerChoice,
} from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { P, R } from '@/app/paths';
import { clearFlow, getFlow, setFlow } from '@/app/flow';
import { runInUse, useLeaveStartIfRunInUse } from '@/app/runInUse';
import { VISUAL_MODE } from '@/app/env';
import { DemoSlot } from '@/demo';
import { currentLang, LANG_TAG } from '@/i18n';
import { api, isApiError, useFixtures } from '@/api/client';
import {
  requestOtp,
  useCreateUser,
  useJoinGroup,
  useLogout,
  useMe,
  useSelectPlayer,
  verifyOtp,
} from '@/api/onboarding';
import { OtpInput, type OtpInputHandle } from '@/components/OtpInput';
import { MainButton, PageHeader, StepBar, errorTextStyle, purchaseErrorKey } from '@/components/PurchaseUi';
import { DESIGN_SAMPLE } from './designSample';
import { ExistingAccounts } from './ExistingAccounts';
import { buttonGreen, cream, forest, forestGround, goldButton, goldDeep, goldRim, goldRimInner, inputField, inputFocusOutline, lime, lineOnCream, mutedOnCream, saleRed, withAlpha } from '@/theme/themeA';

const INK = forest;
const PANEL_R = 28;
const OTP_LEN = 6;

const labelStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  fontWeight: 800,
  fontSize: 18,
};
const inputStyle: React.CSSProperties = {
  ...inputField,
  height: 56,
  margin: 0,
  fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
  fontSize: 20,
  fontWeight: 700,
};
const pageStyle: React.CSSProperties = {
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
  padding: '20px 20px 26px',
  gap: 14,
  position: 'relative',
  overflow: 'hidden',
};
const panelInner: React.CSSProperties = {
  ...goldRimInner(PANEL_R),
  background: cream,
  color: INK,
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
  padding: '18px 16px',
};
const checkStyle: React.CSSProperties = { width: 28, height: 28, margin: 0, accentColor: buttonGreen, flexShrink: 0 };
/** one consent = one big tap area, apart from the next (owner, 2026-12-08: the two boxes were too close to tick) */
const consentRow: React.CSSProperties = {
  display: 'flex',
  gap: 12,
  alignItems: 'center',
  minHeight: 56,
  padding: '4px 0',
  cursor: 'pointer',
};
const consentDivider: React.CSSProperties = { ...consentRow, borderTop: `2px solid ${lineOnCream}` };

/** 0812345678 → 081-234-5678 (Thai mobile), anything else as typed digits */
function formatPhone(raw: string) {
  const d = raw.replace(/\D/g, '').slice(0, 10);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
}
const phoneOk = (p: string) => /^0\d{8,9}$/.test(p.replace(/\D/g, ''));
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** seconds left until `until` (ms), ticking every second; frozen in visual mode like the animations */
function useCountdown(until: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until == null || VISUAL_MODE) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [until]);
  return until == null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
}

function Panel({ children, overlay }: { children: React.ReactNode; overlay?: React.ReactNode }) {
  return (
    <div style={{ ...goldRim(PANEL_R), position: 'relative' }}>
      <div style={panelInner}>{children}</div>
      {overlay}
    </div>
  );
}

export default function Register() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const lang = currentLang();
  const fixtures = useFixtures();
  const flow = useMemo(getFlow, []);
  const leaving = useLeaveStartIfRunInUse();
  const join = flow.join;

  // design prop `mode`: from the flow; ?mode= only in fixture mode (design comparison)
  const qsMode = fixtures ? (new URLSearchParams(location.search).get('mode') as OrderKind | null) : null;
  const mode: OrderKind = join?.kind ?? qsMode ?? flow.kind ?? 'solo';
  const isGroup = mode !== 'solo';
  const sample = fixtures ? DESIGN_SAMPLE : null;

  const [nickname, setNickname] = useState(sample?.nickname ?? '');
  const [groupName, setGroupName] = useState(
    join?.name ?? flow.groupName ?? (sample ? sample.groupName[mode === 'school' ? 'school' : 'team'] : ''),
  );
  const [phone, setPhone] = useState(() =>
    flow.phoneVerified ? formatPhone(flow.phoneVerified) : (sample?.phone ?? ''),
  );
  const [otp, setOtp] = useState<string[]>(() => sample?.otp ?? Array(OTP_LEN).fill(''));
  const [sentTo, setSentTo] = useState<string | null>(sample ? sample.phone.replace(/\D/g, '') : null);
  /** SMS_PROVIDER=mock: the code the server did not send (shown on screen for testing on a phone) */
  const [resendUntil, setResendUntil] = useState<number | null>(sample ? Date.now() + sample.resendIn * 1000 : null);
  const [sending, setSending] = useState(false);
  /** phone whose OTP is verified (bcq_pending cookie set): from LoginPick or after the first verify */
  const [verified, setVerified] = useState<string | null>(flow.phoneVerified ?? null);
  const [age, setAge] = useState<AgeGroup | null>(sample?.age ?? null);
  const [parentOk, setParentOk] = useState(!!sample);
  const [termsOk, setTermsOk] = useState(!!sample);
  const [pdpaOk, setPdpaOk] = useState(!!sample);
  const [error, setError] = useState<{ key: string; field?: 'nickname' | 'group' | 'phone' | 'otp' | 'age' } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const created = useRef(false);
  const [existing, setExisting] = useState<{ players: PlayerChoice[]; canAdd: boolean; fromSubmit: boolean } | null>(
    null,
  );
  const [checking, setChecking] = useState(false);
  const [existingError, setExistingError] = useState('');
  const selectPlayer = useSelectPlayer();
  const qc = useQueryClient();
  const me = useMe();
  const logout = useLogout();
  const signedInAs = !fixtures && !verified ? (me.data ?? null) : null;

  const nickRef = useRef<HTMLInputElement>(null);
  const groupRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const otpRef = useRef<OtpInputHandle>(null);
  const createUser = useCreateUser();
  const joinMut = useJoinGroup();
  const resendLeft = useCountdown(resendUntil);
  const [focus, setFocus] = useState<string | null>(null);
  const fx = (name: string) => ({
    onFocus: () => setFocus(name),
    onBlur: () => setFocus((f) => (f === name ? null : f)),
  });
  const fieldStyle = (name: string, field: NonNullable<typeof error>['field']): React.CSSProperties => ({
    ...inputStyle,
    ...(error?.field === field ? { borderColor: saleRed } : null),
    ...(focus === name ? inputFocusOutline : null),
  });

  const isKid = age === 'under15';
  const consentsOk = termsOk && pdpaOk && (!isKid || parentOk);

  const fail = (key: string, field?: NonNullable<typeof error>['field']) => {
    setError({ key, field });
    const el = { nickname: nickRef.current, group: groupRef.current, phone: phoneRef.current }[field as 'nickname'];
    if (el) el.focus();
    else if (field === 'otp') otpRef.current?.focus(0);
  };

  async function sendOtp() {
    const digits = phone.replace(/\D/g, '');
    if (!phoneOk(digits)) return fail('purchase_err_phone_invalid', 'phone');
    setSending(true);
    setError(null);
    try {
      const r = await requestOtp(digits);
      setSentTo(digits);
      setResendUntil(Date.now() + r.resend_in * 1000);
      if (import.meta.env.DEV && r.dev_code) console.info('[dev] OTP', r.dev_code);
      // mock SMS (server answered dev_code): the boxes get the code just sent; a real SMS leaves them empty
      const mock = r.dev_code && /^\d+$/.test(r.dev_code) ? r.dev_code.slice(0, OTP_LEN).split('') : null;
      setOtp(mock ?? Array(OTP_LEN).fill(''));
      if (!mock) otpRef.current?.focus(0);
    } catch (e) {
      fail(purchaseErrorKey(e), isApiError(e, 'PHONE_INVALID') ? 'phone' : undefined);
    } finally {
      setSending(false);
    }
  }

  function forgetVerified() {
    setVerified(null);
    setSentTo(null);
    setFlow({ phoneVerified: undefined });
  }

  function changePhone() {
    forgetVerified();
    setResendUntil(null);
    setOtp(Array(OTP_LEN).fill(''));
    setError(null);
    requestAnimationFrame(() => phoneRef.current?.focus());
  }

  const isOtpError = (e: unknown) =>
    isApiError(e, 'OTP_INVALID') || isApiError(e, 'OTP_EXPIRED') || isApiError(e, 'OTP_TOO_MANY_ATTEMPTS');

  async function verifyNow(to: string, code: string) {
    setChecking(true);
    setError(null);
    try {
      const r = await verifyOtp({ phone: to, code, intent: 'register' });
      setVerified(to);
      setFlow({ phoneVerified: to });
      if (r.kind === 'choose') {
        setExistingError('');
        setExisting({ players: r.players, canAdd: r.can_add, fromSubmit: false });
      }
    } catch (e) {
      if (isOtpError(e)) setOtp(Array(OTP_LEN).fill(''));
      fail(purchaseErrorKey(e), isOtpError(e) ? 'otp' : isApiError(e, 'PHONE_INVALID') ? 'phone' : undefined);
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => {
    if (fixtures || verified || checking || !sentTo) return;
    const code = otp.join('');
    if (code.length === OTP_LEN) void verifyNow(sentTo, code);
  }, [otp, sentTo, verified, fixtures]);

  async function proceed() {
    if (join) {
      await joinMut.mutateAsync({ groupId: join.groupId, code: join.code });
      clearFlow();
      nav(R.Tutorial, { replace: true });
    } else {
      setFlow({ phoneVerified: undefined, groupName: isGroup ? groupName.trim() : undefined });
      nav(R.Payment);
    }
  }

  async function continueSignedIn() {
    if (busy) return;
    setError(null);
    if (isGroup && !join && !groupName.trim()) return fail('purchase_err_group_name', 'group');
    setBusy(true);
    try {
      await proceed();
    } catch (e) {
      if (isApiError(e, 'GROUP_CODE_INVALID')) return nav(R.ErrGroupCode, { replace: true });
      if (isApiError(e, 'NO_SESSION')) {
        await qc.invalidateQueries({ queryKey: ['me'] });
        return;
      }
      fail(purchaseErrorKey(e));
    } finally {
      setBusy(false);
    }
  }

  function signOutForOtherAccount() {
    setError(null);
    logout.mutate(undefined, { onError: (e) => fail(purchaseErrorKey(e)) });
  }

  async function chooseExisting(p: PlayerChoice) {
    setExistingError('');
    try {
      await selectPlayer.mutateAsync(p.id);
      setFlow({ phoneVerified: undefined });
      let cur: CurrentRunResponse | null = null;
      try {
        cur = await api.get<CurrentRunResponse>('/me/run/current');
        qc.setQueryData(['run', 'current'], cur);
      } catch {
        cur = null;
      }
      if (runInUse(cur?.run)) {
        clearFlow();
        nav(R.MapScreen, { replace: true });
        return;
      }
      await proceed();
    } catch (e) {
      if (isApiError(e, 'GROUP_CODE_INVALID')) return nav(R.ErrGroupCode, { replace: true });
      if (isApiError(e, 'NO_PENDING')) {
        forgetVerified();
        setExisting(null);
        return fail(purchaseErrorKey(e), 'phone');
      }
      setExistingError(t(purchaseErrorKey(e)));
    }
  }

  function createAnyway() {
    const fromSubmit = existing?.fromSubmit ?? false;
    setExisting(null);
    if (fromSubmit) void submit();
    else if (!nickname.trim()) requestAnimationFrame(() => nickRef.current?.focus());
  }

  async function submit() {
    if (busy || checking) return;
    setError(null);
    const nick = checkNickname(nickname);
    if (!nick.ok)
      return fail(
        {
          NICKNAME_EMPTY: 'purchase_err_nickname_empty',
          NICKNAME_LONG: 'purchase_err_nickname_long',
          NICKNAME_BAD: 'purchase_err_nickname_bad',
        }[nick.code],
        'nickname',
      );
    if (isGroup && !join && !groupName.trim()) return fail('purchase_err_group_name', 'group');
    const code = otp.join('');
    if (!verified) {
      if (!phoneOk(phone)) return fail('purchase_err_phone_invalid', 'phone');
      if (!sentTo || code.length !== OTP_LEN) return fail('purchase_err_otp_needed', sentTo ? 'otp' : 'phone');
    }
    if (!age) return fail('purchase_err_age', 'age');
    if (!consentsOk) return;

    setBusy(true);
    try {
      if (!verified) {
        const r = await verifyOtp({ phone: sentTo!, code, intent: 'register' });
        setVerified(sentTo);
        setFlow({ phoneVerified: sentTo! });
        if (r.kind === 'choose') {
          setExistingError('');
          setExisting({ players: r.players, canAdd: r.can_add, fromSubmit: true });
          return;
        }
      }
      if (!created.current) {
        await createUser.mutateAsync({
          nickname: nick.value,
          age_group: age,
          guardian_consent: isKid && parentOk,
          consent: true,
          locale: lang,
        });
        created.current = true;
      }
      await proceed();
    } catch (e) {
      if (isApiError(e, 'GROUP_CODE_INVALID')) return nav(R.ErrGroupCode, { replace: true });
      if (isApiError(e, 'NO_PENDING')) forgetVerified();
      const otpErr = isOtpError(e);
      if (otpErr) setOtp(Array(OTP_LEN).fill(''));
      fail(
        purchaseErrorKey(e),
        isApiError(e, 'NICKNAME_NOT_ALLOWED')
          ? 'nickname'
          : otpErr
            ? 'otp'
            : isApiError(e, 'PHONE_INVALID')
              ? 'phone'
              : undefined,
      );
    } finally {
      setBusy(false);
    }
  }

  const ages: [AgeGroup, string][] = [
    ['adult', t('register_15_or_older')],
    ['under15', t('register_under_15')],
  ];
  const errId = 'register-error';
  const errFor = (f: NonNullable<typeof error>['field']) =>
    error?.field === f ? { 'aria-invalid': true, 'aria-describedby': errId } : {};

  if (leaving) return null;
  if (!fixtures && me.isPending) return null;

  if (signedInAs) {
    return (
      <div lang={LANG_TAG[lang]} style={pageStyle}>
        <PageHeader
          back={join ? R.JoinGroup : R.Mode}
          backLabel={t('common_back_2')}
          title={t('register_signed_in_title')}
        />
        <StepBar step={2} label={t('register_step_2_of_3')} />
        <Panel>
          <SignedInCard player={signedInAs} />
          {isGroup ? (
            <label style={labelStyle}>
              {t(mode === 'school' ? 'register_school_name' : 'register_team_name')}
              <input
                ref={groupRef}
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                readOnly={!!join}
                maxLength={60}
                autoComplete="organization"
                {...errFor('group')}
                {...fx('group')}
                style={{
                  ...fieldStyle('group', 'group'),
                  width: '100%',
                  ...(join ? { background: lineOnCream } : null),
                }}
              />
            </label>
          ) : null}
          <p id={errId} role="alert" style={{ ...errorTextStyle, minHeight: 22 }}>
            {error ? t(error.key) : ''}
          </p>
        </Panel>
        <div style={{ flex: 1 }} />
        <MainButton onClick={continueSignedIn} busy={busy}>
          {t('common_next')}
        </MainButton>
        <button
          type="button"
          data-testid="register-use-other-account"
          onClick={signOutForOtherAccount}
          disabled={logout.isPending || busy}
          style={{
            alignSelf: 'center',
            minHeight: 48,
            padding: '0 12px',
            border: 'none',
            background: 'transparent',
            fontFamily: 'inherit',
            fontWeight: 800,
            fontSize: 17,
            color: cream,
            textDecoration: 'underline',
            cursor: 'pointer',
            opacity: logout.isPending ? 0.5 : 1,
          }}
        >
          {t('register_use_other_account')}
        </button>
      </div>
    );
  }

  return (
    <div lang={LANG_TAG[lang]} style={pageStyle}>
      <PageHeader back={join ? R.JoinGroup : R.Mode} backLabel={t('common_back_2')} title={t('register_sign_up')} />
      <StepBar step={2} label={t('register_step_2_of_3')} />

      <Panel
        overlay={
          <img
            src={IMG.mascot_pruk}
            alt=""
            aria-hidden="true"
            style={{
              position: 'absolute',
              right: 10,
              bottom: 8,
              width: 92,
              height: 124,
              objectFit: 'contain',
              transformOrigin: '50% 100%',
              animation: 'bob__Register 2.4s ease-in-out infinite',
              pointerEvents: 'none',
            }}
          />
        }
      >
        <label style={labelStyle}>
          {t('register_game_name')}
          <input
            ref={nickRef}
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={20}
            autoComplete="nickname"
            enterKeyHint="next"
            {...errFor('nickname')}
            {...fx('nickname')}
            style={fieldStyle('nickname', 'nickname')}
          />
        </label>

        {isGroup ? (
          <label style={labelStyle}>
            {t(mode === 'school' ? 'register_school_name' : 'register_team_name')}
            <input
              ref={groupRef}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              readOnly={!!join}
              maxLength={60}
              autoComplete="organization"
              {...errFor('group')}
              {...fx('group')}
              style={{
                ...fieldStyle('group', 'group'),
                width: '100%',
                ...(join ? { background: lineOnCream } : null),
              }}
            />
          </label>
        ) : null}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor="phone" style={{ fontWeight: 800, fontSize: 18 }}>
            {t('common_phone')}
          </label>
          <div style={{ display: 'flex', gap: 10 }}>
            <input
              ref={phoneRef}
              id="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              value={phone}
              readOnly={!!verified}
              onChange={(e) => {
                setPhone(formatPhone(e.target.value));
                if (sentTo && e.target.value.replace(/\D/g, '') !== sentTo) {
                  // another number: the code sent to the old one must not stay in the boxes
                  setSentTo(null);
                  setResendUntil(null);
                  setOtp(Array(OTP_LEN).fill(''));
                }
              }}
              {...errFor('phone')}
              {...fx('phone')}
              style={{ ...fieldStyle('phone', 'phone'), flex: 1, minWidth: 0 }}
            />
            <button
              type="button"
              data-testid={verified ? 'register-change-phone' : 'register-send-otp'}
              onClick={verified ? changePhone : sendOtp}
              disabled={!verified && (sending || checking || resendLeft > 0)}
              aria-busy={sending || undefined}
              style={{
                ...goldButton,
                height: 56,
                minWidth: 132,
                margin: 0,
                padding: '0 16px',
                borderRadius: 16,
                border: `3px solid ${goldDeep}`,
                boxShadow: `0 4px 0 ${goldDeep}`,
                fontFamily: "Prompt, 'Noto Sans SC'",
                fontSize: 18,
                flexShrink: 0,
                opacity: !verified && (sending || resendLeft > 0) ? 0.6 : 1,
                cursor: !verified && (sending || resendLeft > 0) ? 'default' : 'pointer',
              }}
            >
              {verified ? t('register_change_phone') : t('register_send_otp')}
            </button>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span style={{ fontWeight: 800, fontSize: 18 }}>OTP</span>
            {resendLeft > 0 && !verified ? (
              <span role="timer" style={{ fontWeight: 800, fontSize: 16, color: saleRed, fontVariantNumeric: 'tabular-nums' }}>
                {mmss(resendLeft)}
              </span>
            ) : null}
          </div>
          {verified ? (
            <div
              role="status"
              data-testid="register-phone-verified"
              style={{
                height: 62,
                boxSizing: 'border-box',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '0 16px',
                borderRadius: 14,
                background: withAlpha(lime, 0.3),
                fontWeight: 800,
                fontSize: 18,
                lineHeight: 1.6,
              }}
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke={buttonGreen}
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 12l5 5 9-10" />
              </svg>
              {t('register_phone_verified')}
            </div>
          ) : (
            <OtpInput
              ref={otpRef}
              value={otp}
              onChange={setOtp}
              disabled={checking}
              labelPrefix={t('register_otp_digit')}
              invalid={error?.field === 'otp'}
            />
          )}
        </div>

        <div
          role="radiogroup"
          aria-label={t('register_age')}
          style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}
        >
          {ages.map(([id, label]) => {
            const on = age === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setAge(id)}
                style={{
                  height: 56,
                  margin: 0,
                  padding: '1px 6px',
                  borderRadius: 16,
                  border: `3px solid ${error?.field === 'age' ? saleRed : on ? buttonGreen : goldDeep}`,
                  background: on ? buttonGreen : cream,
                  boxSizing: 'border-box',
                  fontFamily: "Prompt, 'Noto Sans SC'",
                  fontWeight: 800,
                  fontSize: 19,
                  color: on ? cream : INK,
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 0,
            fontWeight: 700,
            fontSize: 17,
            minHeight: 132,
            paddingRight: 100,
          }}
        >
          {isKid ? (
            <label style={consentRow}>
              <input
                type="checkbox"
                checked={parentOk}
                onChange={(e) => setParentOk(e.target.checked)}
                style={checkStyle}
              />
              {t('register_parent_consent')}
            </label>
          ) : null}
          <label style={isKid ? consentDivider : consentRow}>
            <input
              type="checkbox"
              checked={termsOk}
              onChange={(e) => setTermsOk(e.target.checked)}
              style={checkStyle}
            />
            <span>
              {t('register_i_agree')}{' '}
              <Link
                to={P.legal('terms')}
                target="_blank"
                rel="noopener"
                style={{ color: buttonGreen, textDecoration: 'underline' }}
              >
                {t('register_terms')}
              </Link>
            </span>
          </label>
          <label style={consentDivider}>
            <input type="checkbox" checked={pdpaOk} onChange={(e) => setPdpaOk(e.target.checked)} style={checkStyle} />
            <span>
              {t('register_consent')}{' '}
              <Link
                to={P.legal('privacy')}
                target="_blank"
                rel="noopener"
                style={{ color: buttonGreen, textDecoration: 'underline' }}
              >
                PDPA
              </Link>
            </span>
          </label>
        </div>
        <p id={errId} role="alert" style={{ ...errorTextStyle, minHeight: 22, paddingRight: 100 }}>
          {error ? t(error.key) : ''}
        </p>
      </Panel>

      <MainButton onClick={submit} disabled={!consentsOk} busy={busy}>
        {t('common_next')}
      </MainButton>
      {existing ? (
        <ExistingAccounts
          players={existing.players}
          canAdd={existing.canAdd}
          nickname={nickname.trim()}
          busyId={selectPlayer.isPending ? (selectPlayer.variables ?? null) : null}
          creating={busy}
          error={existingError}
          onChoose={(p) => void chooseExisting(p)}
          onCreate={createAnyway}
        />
      ) : null}
      <DemoSlot
        page="register"
        api={{
          // demo mode only: the code arrives without an SMS / the phone counts as verified
          fillOtp: () => {
            const digits = phone.replace(/\D/g, '');
            if (phoneOk(digits)) setSentTo(digits);
            setOtp('482100'.split(''));
            setError(null);
          },
          skipOtp: () => {
            const digits = phone.replace(/\D/g, '');
            setVerified(phoneOk(digits) ? digits : '0812345678');
            setError(null);
          },
        }}
      />
    </div>
  );
}

function SignedInCard({ player }: { player: Me }) {
  const { t } = useTranslation();
  return (
    <section
      data-testid="register-signed-in"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        paddingBottom: 14,
        borderBottom: `2px solid ${lineOnCream}`,
        lineHeight: 1.6,
      }}
    >
      <span style={{ fontWeight: 800, fontSize: 16 }}>{t('register_signed_in_as')}</span>
      <span style={{ fontWeight: 900, fontSize: 24, overflowWrap: 'anywhere' }}>{player.nickname}</span>
      <span style={{ fontWeight: 700, fontSize: 16, fontVariantNumeric: 'tabular-nums' }}>{player.phone_masked}</span>
      <span style={{ fontWeight: 700, fontSize: 16, color: mutedOnCream }}>{t('register_signed_in_hint')}</span>
    </section>
  );
}
