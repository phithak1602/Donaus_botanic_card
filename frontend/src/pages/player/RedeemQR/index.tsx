// RedeemQR (/rewards/redeem/:token) — design/screens/RedeemQR.dc.html. The single-use QR made by POST /redemptions
// (the token as-is, plus the 8-character code for typing when the shop camera fails), a countdown ring to expires_at
// (5 min; at 0 → expired), "waiting for the shop" until the status turns redeemed (Socket.IO push, 2 s polling while
// the socket is down) → success with the baht and the new balance. Cancel = POST /redemptions/:token/cancel.
import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { RedemptionStatus, RewardsResponse } from '@bcq/shared';
import { isApiError } from '@/api/client';
import { useCancelRedemption, useRedemption, useRewards } from '@/api/rewards';
import { R } from '@/app/paths';
import KeepWords from '@/components/KeepWords';
import { QrImage } from '@/components/QrImage';
import { StatusScreen } from '@/components/StatusScreen';
import { BackButton } from '@/components/PageHeader';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { routeForError } from '../Station/errors';
import { countdown, loc, shortCodeLabel } from '../Rewards/format';
import {
  buttonGreen,
  cream,
  creamA,
  dangerButton,
  forest,
  forestGround,
  gold,
  goldA,
  goldDeep,
  goldPill,
  goldRim,
  leaf,
  lineOnCream,
  qrWhite,
  withAlpha,
} from '@/theme/themeA';

const DARK = forest;
const RING = 188.5; // 2π·30

/** Current time, ticking while `on`. */
function useNow(on: boolean, everyMs = 250) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(id);
  }, [on, everyMs]);
  return now;
}

export default function RedeemQR() {
  const { token = '' } = useParams();
  const { t } = useTranslation();
  const q = useRedemption(token);
  const qc = useQueryClient();
  const s = q.data;
  const issued = s?.status === 'issued';
  const now = useNow(issued);
  const cached = qc.getQueryData<RewardsResponse>(['rewards']);
  const totalMin = s?.reward?.kind === 'tree' ? (cached?.tree?.qr_minutes ?? 15) : (cached?.rules.token_minutes ?? 5);
  const cd = s ? countdown(s.expires_at, now, totalMin * 60) : null;
  const timedOut = issued && !!cd?.over;

  // the local clock reached 0: ask the server once (the shop may have confirmed in the last second)
  const { refetch } = q;
  useEffect(() => {
    if (timedOut) void refetch();
  }, [timedOut, refetch]);

  if (q.error && !s) {
    if (isApiError(q.error, 'REDEEM_NOT_FOUND') || isApiError(q.error, 'VALIDATION'))
      return (
        <StatusScreen
          icon="qr"
          tone="warn"
          mascot="chompu"
          heading={t('redeemqr_not_found')}
          sub=""
          primary={t('redeemqr_back_rewards')}
          primaryHref={R.Rewards}
        />
      );
    const route = routeForError(q.error);
    if (route && route !== R.ErrOffline) return <Navigate to={route} replace />;
    return (
      <StatusScreen
        icon="wifi"
        tone="warn"
        mascot="chompu"
        sub=""
        onPrimary={() => q.refetch()}
        secondary={t('redeemqr_back_rewards')}
        secondaryHref={R.Rewards}
      />
    );
  }
  if (s?.status === 'redeemed') return <Success s={s} />;
  if (s && (s.status === 'expired' || s.status === 'cancelled' || timedOut))
    return (
      <StatusScreen
        icon="clock"
        tone="warn"
        mascot="chompu"
        heading={t(s.status === 'cancelled' ? 'redeemqr_cancelled_title' : 'redeemqr_expired_title')}
        sub={t('redeemqr_expired_sub')}
        primary={t('redeemqr_new_qr')}
        primaryHref={R.Rewards}
      />
    );
  return <Waiting token={token} s={s} cd={cd} />;
}

function Waiting({
  token,
  s,
  cd,
}: {
  token: string;
  s: RedemptionStatus | undefined;
  cd: ReturnType<typeof countdown> | null;
}) {
  const { t } = useTranslation();
  const lang = currentLang();
  const nav = useNavigate();
  const cancel = useCancelRedemption(token);
  const title = !s
    ? ' '
    : s.kind === 'discount'
      ? t('redeemqr_baht_off', { baht: fmtNum(s.baht ?? 0) })
      : loc(s.reward?.name, lang);
  const isTree = s?.reward?.kind === 'tree';
  const qrValue = s ? (isTree ? `${window.location.origin}/t/${s.token}` : s.token) : '';
  const qrAlt = t(s?.kind === 'item' ? 'redeemqr_item_qr' : 'redeemqr_discount_qr');
  const corner = (pos: React.CSSProperties, radius: string): React.CSSProperties => ({
    position: 'absolute',
    width: 40,
    height: 40,
    borderRadius: radius,
    ...pos,
  });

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
        alignItems: 'center',
        padding: '16px 18px 26px',
        gap: 16,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '50%',
          top: 400,
          width: 760,
          height: 760,
          margin: '-380px 0 0 -380px',
          borderRadius: '50%',
          background: `repeating-conic-gradient(${goldA(0.25)} 0 8deg, ${goldA(0)} 8deg 20deg)`,
          WebkitMaskImage: 'radial-gradient(circle, #000 10%, transparent 58%)',
          maskImage: 'radial-gradient(circle, #000 10%, transparent 58%)',
          animation: 'spin 26s linear infinite',
        }}
      />
      <div style={{ position: 'relative', width: '100%', display: 'flex', alignItems: 'center' }}>
        <BackButton to={R.Rewards} />
      </div>
      <h1
        style={{
          position: 'relative',
          margin: 0,
          textAlign: 'center',
          fontWeight: 800,
          fontSize: s?.kind === 'item' ? 34 : 54,
          lineHeight: 1,
          color: gold,
          textShadow: `0 3px 0 ${goldDeep}`,
          animation: 'pop__RedeemQR .6s cubic-bezier(.3, 1.6, .5, 1) both',
        }}
      >
        {title}
      </h1>
      <div style={{ ...goldRim(34), position: 'relative' }}>
        <div style={{ borderRadius: 30, background: qrWhite, padding: 22 }}>
          <div
            style={{
              position: 'relative',
              width: 250,
              height: 250,
              borderRadius: 16,
              background: qrWhite,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {s ? (
              <span
                data-visual-mask=""
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}
              >
                <QrImage value={qrValue} size={196} alt={qrAlt} dark={DARK} light={qrWhite} />
                <span
                  aria-label={t('redeemqr_code', { code: shortCodeLabel(s.short_code) })}
                  style={{ fontWeight: 800, fontSize: 18, letterSpacing: 2, color: DARK, lineHeight: 1.4 }}
                >
                  {shortCodeLabel(s.short_code)}
                </span>
              </span>
            ) : (
              <span
                aria-hidden="true"
                className="bcq-skeleton"
                style={{ position: 'absolute', inset: 27, borderRadius: 12, background: lineOnCream }}
              />
            )}
            <span
              aria-hidden="true"
              style={corner(
                { left: -6, top: -6, borderLeft: `7px solid ${goldDeep}`, borderTop: `7px solid ${goldDeep}` },
                '12px 0 0 0',
              )}
            />
            <span
              aria-hidden="true"
              style={corner(
                { right: -6, top: -6, borderRight: `7px solid ${goldDeep}`, borderTop: `7px solid ${goldDeep}` },
                '0 12px 0 0',
              )}
            />
            <span
              aria-hidden="true"
              style={corner(
                { left: -6, bottom: -6, borderLeft: `7px solid ${goldDeep}`, borderBottom: `7px solid ${goldDeep}` },
                '0 0 0 12px',
              )}
            />
            <span
              aria-hidden="true"
              style={corner(
                { right: -6, bottom: -6, borderRight: `7px solid ${goldDeep}`, borderBottom: `7px solid ${goldDeep}` },
                '0 0 12px 0',
              )}
            />
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: '6%',
                right: '6%',
                height: 4,
                borderRadius: 4,
                background: buttonGreen,
                boxShadow: `0 0 14px 4px ${withAlpha(leaf, 0.55)}`,
                animation: 'scan__RedeemQR 2.2s ease-in-out infinite',
              }}
            />
          </div>
        </div>
      </div>
      <p
        style={{
          position: 'relative',
          margin: 0,
          minHeight: 58,
          textAlign: 'center',
          fontWeight: 700,
          fontSize: 18,
          lineHeight: 1.6,
        }}
      >
        {isTree ? <KeepWords text={t('redeem_tree_hint')} /> : null}
      </p>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 14 }}>
        <svg
          width="72"
          height="72"
          viewBox="0 0 72 72"
          role="img"
          aria-label={cd ? t('redeemqr_time_left', { m: cd.m, s: cd.s }) : undefined}
        >
          <circle cx="36" cy="36" r="30" fill={DARK} stroke={creamA(0.25)} strokeWidth="8" />
          <circle
            cx="36"
            cy="36"
            r="30"
            fill="none"
            stroke={gold}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={RING}
            strokeDashoffset={cd ? RING * (1 - cd.left) : 0}
            transform="rotate(-90 36 36)"
          />
          <text
            data-visual-mask=""
            x="36"
            y="42"
            textAnchor="middle"
            fontFamily="Prompt, Noto Sans SC"
            fontWeight="800"
            fontSize="17"
            fill={cream}
          >
            {cd?.label ?? ''}
          </text>
        </svg>
        <div role="status" style={{ fontWeight: 800, fontSize: 20 }}>
          {t(isTree ? 'redeem_tree_waiting' : 'redeemqr_waiting_for_shop_scan')}
          <span aria-hidden="true" style={{ animation: 'dot 1.2s infinite' }}>
            .
          </span>
          <span aria-hidden="true" style={{ animation: 'dot 1.2s .2s infinite' }}>
            .
          </span>
          <span aria-hidden="true" style={{ animation: 'dot 1.2s .4s infinite' }}>
            .
          </span>
        </div>
      </div>
      <button
        type="button"
        disabled={!s || cancel.isPending}
        onClick={() =>
          cancel.mutate(undefined, {
            onSuccess: () => nav(R.Rewards),
            // used or expired meanwhile: the fresh status shows it
            onError: () => void cancel.reset(),
          })
        }
        style={{
          ...dangerButton,
          position: 'relative',
          marginTop: 'auto',
          width: '100%',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          padding: 0,
          fontFamily: 'inherit',
          fontSize: 19,
          opacity: !s || cancel.isPending ? 0.6 : 1,
          cursor: 'pointer',
        }}
      >
        {t('common_cancel')}
      </button>
    </div>
  );
}

function Success({ s }: { s: RedemptionStatus }) {
  const { t } = useTranslation();
  const lang = currentLang();
  // gp_balance comes with the push/status of a redeemed QR; otherwise read it from GET /rewards
  const rw = useRewards();
  const left = s.gp_balance ?? rw.data?.gp_balance;
  const shop = loc(s.shop?.name, lang);
  const sub =
    s.kind === 'discount'
      ? shop
        ? t('redeemqr_success_discount_at', { baht: fmtNum(s.baht ?? 0), shop })
        : t('redeemqr_success_discount', { baht: fmtNum(s.baht ?? 0) })
      : t('redeemqr_success_item', { name: loc(s.reward?.name, lang) });
  return (
    <StatusScreen
      icon="qr"
      tone="info"
      mascot="chompu"
      heading={t(s.reward?.kind === 'tree' ? 'redeem_tree_done' : 'redeemqr_success_title')}
      sub={sub}
      primary={t('redeemqr_back_rewards')}
      primaryHref={R.Rewards}
    >
      <p
        style={{
          ...goldPill,
          position: 'relative',
          margin: 0,
          padding: '8px 18px',
          borderRadius: 999,
          color: DARK,
          fontWeight: 800,
          fontSize: 20,
          lineHeight: 1.5,
          textAlign: 'center',
        }}
      >
        {left == null
          ? t('rewards_n_gp', { gp: `−${fmtNum(s.gp)}` })
          : t('redeemqr_gp_used_left', { used: fmtNum(s.gp), left: fmtNum(left) })}
      </p>
    </StatusScreen>
  );
}
