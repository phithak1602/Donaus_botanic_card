// Pieces shared by the purchase pages (Register, Payment, PaySuccess): header with back link, 3-step bar,
// the big green "next" button and the API error → i18n key map. Values are the designs' inline styles.
import { Link } from 'react-router';
import type { CSSProperties, ReactNode } from 'react';
import { isApiError } from '@/api/client';

const INK = '#1B3B2B';

export function PageHeader({ back, backLabel, title }: { back: string; backLabel: string; title: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <Link
        to={back}
        aria-label={backLabel}
        style={{
          width: 50,
          height: 50,
          flexShrink: 0,
          borderRadius: 16,
          background: '#FFFDF8',
          border: `3px solid ${INK}`,
          boxSizing: 'border-box',
          boxShadow: `0 4px 0 ${INK}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: INK,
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
      <h1 style={{ margin: 0, fontWeight: 900, fontSize: 30 }}>{title}</h1>
    </div>
  );
}

/** 3 segments; `step` (1-based) is the current one with the running shine, later ones are empty. */
export function StepBar({ step, label }: { step: number; label: string }) {
  const done: CSSProperties = { height: 12, borderRadius: 999, background: '#2F7D4A', border: `2px solid ${INK}` };
  const todo: CSSProperties = { height: 12, borderRadius: 999, background: '#E2DACB', border: '2px solid #CFC6B4' };
  return (
    <div
      role="img"
      aria-label={label}
      style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}
    >
      {[1, 2, 3].map((i) =>
        i === step ? (
          <span key={i} style={{ ...done, position: 'relative', overflow: 'hidden' }}>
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
        ) : (
          <span key={i} style={i < step ? done : todo} />
        ),
      )}
    </div>
  );
}

/** The design's big green <a> (68 px + 3 px border, pulse + shine), rendered as a <button>. */
export function MainButton({
  children,
  onClick,
  disabled,
  busy,
  style,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  busy?: boolean;
  style?: CSSProperties;
}) {
  const off = disabled || busy;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-busy={busy || undefined}
      style={{
        position: 'relative',
        overflow: 'hidden',
        marginTop: 'auto',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        height: 68,
        borderRadius: 22,
        background: disabled ? '#B9C2BB' : '#2F7D4A',
        border: `3px solid ${INK}`,
        boxShadow: `0 7px 0 ${INK}`,
        color: '#FFFFFF',
        fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
        fontWeight: 900,
        fontSize: 26,
        textShadow: disabled ? undefined : '0 2px 0 #1B5A33',
        animation: off ? undefined : 'pulse 1.6s ease-in-out infinite',
        cursor: disabled ? 'not-allowed' : busy ? 'progress' : 'pointer',
        opacity: busy ? 0.85 : 1,
        boxSizing: 'content-box',
        padding: 0,
        ...style,
      }}
    >
      {off ? null : (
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
      )}
      {children}
    </button>
  );
}

export const errorTextStyle: CSSProperties = {
  margin: 0,
  fontWeight: 800,
  fontSize: 16,
  lineHeight: 1.35,
  color: '#C8553D',
};

/** API error → i18n key (+ values) for the purchase pages. Unknown errors → the generic message. */
export function purchaseErrorKey(e: unknown): string {
  if (!isApiError(e)) return 'statusscreen_something_went_wrong';
  const map: Record<string, string> = {
    NICKNAME_NOT_ALLOWED: 'purchase_err_nickname_bad',
    OTP_INVALID: 'purchase_err_otp_invalid',
    OTP_EXPIRED: 'purchase_err_otp_expired',
    NO_PENDING: 'purchase_err_otp_expired',
    OTP_TOO_MANY_ATTEMPTS: 'purchase_err_otp_too_many',
    PHONE_INVALID: 'purchase_err_phone_invalid',
    PHONE_PLAYER_LIMIT: 'purchase_err_phone_player_limit',
    GUARDIAN_CONSENT_REQUIRED: 'purchase_err_guardian_consent',
    GROUP_FULL: 'purchase_err_group_full',
    GROUP_OTHER_TODAY: 'purchase_err_group_other_today',
    RATE_LIMITED: 'purchase_err_rate_limited',
    PARK_CLOSED: 'purchase_err_park_closed',
    SEATS_OUT_OF_RANGE: 'purchase_err_seats',
    METHOD_NOT_ALLOWED: 'purchase_err_method',
    OFFLINE: 'erroffline_no_internet',
  };
  return map[e.code] ?? 'statusscreen_something_went_wrong';
}
