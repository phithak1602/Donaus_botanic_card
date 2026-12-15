// Payment (/start/pay) — design/screens/Payment.dc.html, prop `kind` (solo / team / school; PaySchool = school,
// which adds the invoice option). Amount = price × seats from GET /settings/public until the order exists,
// then the order's amount (the server prices it). PromptPay: the order is created when the QR tab is shown,
// its QR is the gateway payload and the order is polled every 2 s → PaySuccess / PayFailed (also when the QR
// runs out). Card: POST /orders then the gateway page (it returns to /start/pay/success|failed?order=).
// Invoice (school): POST /orders with the invoice details → status "invoiced" → PaySuccess.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  pricePerSeat,
  type CreateOrderResponse,
  type InvoiceInfo,
  type Mode,
  type OrderKind,
  type PayMethod,
} from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { R } from '@/app/paths';
import { getFlow, setFlow } from '@/app/flow';
import { VISUAL_MODE } from '@/app/env';
import { currentLang, fmtDate, LANG_TAG } from '@/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { isApiError, useFixtures } from '@/api/client';
import { createOrder, useMe, useOrder } from '@/api/onboarding';
import { usePublicSettings } from '@/api/settings';
import { QrImage } from '@/components/QrImage';
import { MockPayButtons } from '@/components/MockService';
import { MainButton, PageHeader, StepBar, purchaseErrorKey } from '@/components/PurchaseUi';
import { DemoSlot } from '@/demo';
import FreePay from './FreePay';
import { buttonGreen, cream, errorTone, forest, forestGround, gold, goldDeep, goldPill, goldRim, goldRimInner, inputField, inputFocusOutline, listRow, mutedOnCream, saleRed } from '@/theme/themeA';

const INK = forest;
const PANEL_R = 26;
/** PromptPay QR lifetime if an (older) order response has no promptpay_expires_at (see DECISIONS.md) */
const QR_MINUTES_FALLBACK = 10;
/** the design's sample seat counts (fixture mode only, when Mode was skipped) */
const DESIGN_SEATS: Record<OrderKind, number> = { solo: 1, team: 4, school: 30 };

const MODE_LABEL: Record<Mode, string> = {
  easy: 'payment_mode_easy',
  medium: 'payment_medium',
  hard: 'payment_mode_hard',
};
const METHOD_LABEL: Record<PayMethod, string> = {
  promptpay: 'payment_scan_to_pay',
  card: 'payment_card',
  invoice: 'payment_invoice',
  free: 'mode_free',
};

const invLabel: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontWeight: 800, fontSize: 16 };
const invInput: CSSProperties = {
  ...inputField,
  height: 52,
  margin: 0,
  fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
  fontWeight: 700,
  fontSize: 17,
};
const panelInner: CSSProperties = {
  ...goldRimInner(PANEL_R),
  background: cream,
  color: INK,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  padding: 16,
};
const corner = (pos: CSSProperties, radius: string): CSSProperties => ({
  position: 'absolute',
  width: 34,
  height: 34,
  borderRadius: radius,
  ...pos,
});

export default function Payment() {
  const fixtures = useFixtures();
  const flow = useMemo(getFlow, []);
  const free = usePublicSettings().data?.free_play === true;
  // design prop `kind`: from Mode (flow); ?kind= only in fixture mode (design comparison)
  const qsKind = fixtures ? (new URLSearchParams(location.search).get('kind') as OrderKind | null) : null;
  const kind = qsKind ?? flow.kind;
  if (!kind || (!fixtures && !flow.mode)) return <Navigate to={R.Mode} replace />;
  const mode: Mode = flow.mode ?? 'medium';
  const seats = kind === 'solo' ? 1 : (flow.seats ?? DESIGN_SEATS[kind]);
  if (free) return <FreePay kind={kind} mode={mode} seats={seats} groupName={kind === 'solo' ? undefined : flow.groupName} />;
  return <PaymentPage kind={kind} mode={mode} seats={seats} groupName={kind === 'solo' ? undefined : flow.groupName} />;
}

function PaymentPage({
  kind,
  mode,
  seats,
  groupName,
}: {
  kind: OrderKind;
  mode: Mode;
  seats: number;
  groupName?: string;
}) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const lang = currentLang();
  const me = useMe();
  const settings = usePublicSettings();
  const qc = useQueryClient();
  const [method, setMethod] = useState<PayMethod>('promptpay');
  const [pp, setPp] = useState<CreateOrderResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ key: string; vars?: Record<string, unknown> } | null>(null);
  const [inv, setInv] = useState<InvoiceInfo>({
    org: kind === 'school' ? (groupName ?? '') : '',
    tax_id: '',
    email: '',
  });
  const ppStarted = useRef(false);
  const [focus, setFocus] = useState<string | null>(null);
  const invFocus = (name: string): CSSProperties => ({ ...invInput, ...(focus === name ? inputFocusOutline : null) });

  const methods: PayMethod[] = kind === 'school' ? ['promptpay', 'card', 'invoice'] : ['promptpay', 'card'];
  const age = me.data?.age_group ?? 'adult';
  const preview = settings.data ? pricePerSeat(kind, age, settings.data.prices) * seats : null;
  const amount = pp?.order.amount ?? preview;
  const fmt = new Intl.NumberFormat(LANG_TAG[lang]);
  const kindLabel =
    kind === 'solo'
      ? t(age === 'under15' ? 'payment_kind_solo_child' : 'payment_kind_solo')
      : kind === 'team'
        ? t('payment_team_of_n', { count: seats })
        : t('payment_kind_school_n', { count: seats });

  // signed out (the session cookie ran out): sign in again
  useEffect(() => {
    if (me.data === null) nav(R.Login, { replace: true });
  }, [me.data, nav]);

  function onError(e: unknown) {
    if (isApiError(e, 'NO_SESSION')) return nav(R.Login, { replace: true });
    if (isApiError(e, 'RUN_ALREADY_ACTIVE')) return nav(R.MapScreen, { replace: true });
    if (isApiError(e, 'PAYMENT_OFF')) return void qc.invalidateQueries({ queryKey: ['settings', 'public'] });
    const hours = settings.data?.park_hours;
    setMsg({ key: purchaseErrorKey(e), vars: hours ? { open: hours.open, close: hours.close } : undefined });
  }

  async function order(m: PayMethod, invoice?: InvoiceInfo) {
    const r = await createOrder({ kind, mode, seats, method: m, group_name: groupName || undefined, invoice });
    setFlow({ orderId: r.order.id });
    return r;
  }

  async function startPromptPay() {
    setBusy(true);
    setMsg(null);
    try {
      setPp(await order('promptpay'));
    } catch (e) {
      ppStarted.current = false;
      onError(e);
    } finally {
      setBusy(false);
    }
  }

  // the QR tab is the default: create its order as soon as the player is known
  useEffect(() => {
    if (method !== 'promptpay' || pp || ppStarted.current || !me.data || !settings.data || settings.data.free_play) return;
    ppStarted.current = true;
    void startPromptPay();
  }, [method, pp, me.data, settings.data]);

  // poll the PromptPay order (useOrder refetches every 2 s while pending)
  const status = useOrder(pp?.order.id);
  const ppId = pp?.order.id;
  useEffect(() => {
    const s = status.data?.status;
    if (!ppId || !s) return;
    if (s === 'paid' || s === 'invoiced') nav(`${R.PaySuccess}?order=${ppId}`, { replace: true });
    else if (s === 'failed') nav(`${R.PayFailed}?order=${ppId}`, { replace: true });
  }, [status.data?.status, ppId, nav]);

  // QR countdown → PayFailed when it runs out
  const expiresAt = useMemo(() => {
    if (!pp) return null;
    const given = pp.promptpay_expires_at;
    return given ? Date.parse(given) : Date.parse(pp.order.created_at) + QR_MINUTES_FALLBACK * 60_000;
  }, [pp]);
  const left = useSecondsLeft(expiresAt);
  useEffect(() => {
    if (expiresAt != null && left === 0 && ppId && !VISUAL_MODE) nav(`${R.PayFailed}?order=${ppId}`, { replace: true });
  }, [left, expiresAt, ppId, nav]);

  async function startCard() {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await order('card');
      if (r.card_redirect_url) window.location.assign(r.card_redirect_url);
      else nav(`${R.PaySuccess}?order=${r.order.id}`);
    } catch (e) {
      onError(e);
      setBusy(false);
    }
  }

  async function sendInvoice() {
    if (busy) return;
    const invoice = { org: inv.org.trim(), tax_id: inv.tax_id.replace(/\D/g, ''), email: inv.email.trim() };
    if (!invoice.org || invoice.tax_id.length !== 13 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invoice.email))
      return setMsg({ key: 'purchase_err_invoice' });
    setBusy(true);
    setMsg(null);
    try {
      const r = await order('invoice', invoice);
      if (r.order.status === 'failed') nav(`${R.PayFailed}?order=${r.order.id}`);
      else nav(`${R.PaySuccess}?order=${r.order.id}`);
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  }

  /** "Paid" on the QR tab: check now instead of waiting for the next poll */
  async function checkPaid() {
    if (!pp) return startPromptPay();
    const r = await status.refetch();
    if (r.data?.status === 'pending') setMsg({ key: 'payment_not_received_yet' });
  }

  const onMain = method === 'card' ? startCard : method === 'invoice' ? sendInvoice : checkPaid;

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
        padding: '20px 20px 26px',
        gap: 14,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <PageHeader back={R.Register} backLabel={t('common_back_2')} title={t('payment_pay')} />
      <StepBar step={3} label={t('payment_step_3_of_3')} />

      <div style={goldRim(PANEL_R)}>
        <div style={{ ...panelInner, position: 'relative', textAlign: 'center', gap: 0, padding: '14px 16px' }}>
          <img
            src={IMG.coin}
            alt=""
            aria-hidden="true"
            style={{ width: 34, height: 34, objectFit: 'contain', position: 'absolute', left: 18, top: 14 }}
          />
          <img
            src={IMG.coin}
            alt=""
            aria-hidden="true"
            style={{ width: 26, height: 26, objectFit: 'contain', position: 'absolute', right: 22, top: 52 }}
          />
          <div
            aria-live="polite"
            style={{
              minHeight: 63,
              fontWeight: 900,
              fontSize: 60,
              lineHeight: 1.05,
              color: INK,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {amount != null ? t('payment_amount', { amount: fmt.format(amount) }) : ' '}
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            <span
              style={{
                background: buttonGreen,
                color: cream,
                borderRadius: 999,
                padding: '5px 17px',
                fontWeight: 800,
                fontSize: 16,
              }}
            >
              {t(MODE_LABEL[mode])}
            </span>
            <span
              style={{
                ...goldPill,
                borderRadius: 999,
                padding: '2px 14px',
                fontWeight: 800,
                fontSize: 16,
                color: INK,
              }}
            >
              {kindLabel}
            </span>
          </div>
          <div data-testid="day-pass" style={{ marginTop: 10, fontWeight: 800, fontSize: 17, lineHeight: 1.6, fontVariantNumeric: 'tabular-nums' }}>
            {t('payment_day_pass_d', { date: fmtDate(new Date(), { day: 'numeric', month: 'short', year: 'numeric' }, lang) })}
          </div>
        </div>
      </div>

      <div
        role="radiogroup"
        aria-label={t('payment_payment_method')}
        style={{ display: 'grid', gridTemplateColumns: `repeat(${methods.length}, minmax(0, 1fr))`, gap: 10 }}
      >
        {methods.map((m) => {
          const on = method === m;
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                setMethod(m);
                setMsg(null);
              }}
              style={{
                height: 60,
                margin: 0,
                padding: '1px 6px',
                borderRadius: 18,
                ...goldPill,
                background: on ? buttonGreen : cream,
                outline: on ? `3px solid ${gold}` : '3px solid transparent',
                outlineOffset: 3,
                boxShadow: `0 5px 0 ${on ? INK : goldDeep}`,
                fontFamily: "Prompt, 'Noto Sans SC'",
                fontWeight: 900,
                fontSize: 19,
                lineHeight: 1.1,
                color: on ? cream : INK,
              }}
            >
              {t(METHOD_LABEL[m])}
            </button>
          );
        })}
      </div>

      {method === 'promptpay' ? (
        <div style={goldRim(PANEL_R)}>
          <div style={{ ...panelInner, alignItems: 'center', gap: 10 }}>
          <div
            style={{
              position: 'relative',
              width: 220,
              height: 220,
              borderRadius: 14,
              background: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {pp?.promptpay_qr ? (
              <span data-visual-mask="" style={{ display: 'block' }}>
                <QrImage value={pp.promptpay_qr} size={150} alt="PromptPay QR" dark={INK} light="#FFFFFF" />
              </span>
            ) : null}
            <span
              aria-hidden="true"
              style={corner(
                { left: -4, top: -4, borderLeft: `6px solid ${goldDeep}`, borderTop: `6px solid ${goldDeep}` },
                '10px 0 0 0',
              )}
            />
            <span
              aria-hidden="true"
              style={corner(
                { right: -4, top: -4, borderRight: `6px solid ${goldDeep}`, borderTop: `6px solid ${goldDeep}` },
                '0 10px 0 0',
              )}
            />
            <span
              aria-hidden="true"
              style={corner(
                { left: -4, bottom: -4, borderLeft: `6px solid ${goldDeep}`, borderBottom: `6px solid ${goldDeep}` },
                '0 0 0 10px',
              )}
            />
            <span
              aria-hidden="true"
              style={corner(
                { right: -4, bottom: -4, borderRight: `6px solid ${goldDeep}`, borderBottom: `6px solid ${goldDeep}` },
                '0 0 10px 0',
              )}
            />
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: '8%',
                right: '8%',
                height: 4,
                borderRadius: 4,
                background: buttonGreen,
                boxShadow: '0 0 12px 3px rgba(19, 128, 74, 0.55)',
                animation: 'scan__Payment 2.4s ease-in-out infinite',
              }}
            />
          </div>
          <div
            role="timer"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontWeight: 900,
              fontSize: 24,
              color: saleRed,
              animation: 'tick 1s ease-in-out infinite',
              visibility: expiresAt == null ? 'hidden' : undefined,
            }}
          >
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
              <path d="M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" />
            </svg>
            {`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}
          </div>
          {/* PAYMENT_PROVIDER=mock: the QR points at the mock checkout, which a phone cannot scan itself */}
          <MockPayButtons
            orderCode={pp?.order.order_code}
            enabled={pp?.mock_payment}
            onDone={(st) => {
              if (!pp) return;
              void status.refetch();
              nav(`${st === 'paid' || st === 'invoiced' ? R.PaySuccess : R.PayFailed}?order=${pp.order.id}`, { replace: true });
            }}
          />
          </div>
        </div>
      ) : null}

      {method === 'card' ? (
        <button
          type="button"
          onClick={startCard}
          aria-busy={busy || undefined}
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            height: 120,
            margin: 0,
            padding: 0,
            boxSizing: 'content-box',
            ...listRow,
            borderRadius: PANEL_R,
            boxShadow: `0 6px 0 ${goldDeep}`,
            color: INK,
            fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
            fontWeight: 900,
            fontSize: 22,
          }}
        >
          {t('payment_go_to_card_payment')}
        </button>
      ) : null}

      {method === 'invoice' ? (
        <div style={goldRim(PANEL_R)}>
          <div style={panelInner}>
          <label style={invLabel}>
            {t('payment_inv_org')}
            <input
              value={inv.org}
              onChange={(e) => setInv({ ...inv, org: e.target.value })}
              maxLength={150}
              autoComplete="organization"
              onFocus={() => setFocus('org')}
              onBlur={() => setFocus(null)}
              style={invFocus('org')}
            />
          </label>
          <label style={invLabel}>
            {t('payment_inv_tax')}
            <input
              inputMode="numeric"
              maxLength={17}
              placeholder="0-0000-00000-00-0"
              value={inv.tax_id}
              onChange={(e) => setInv({ ...inv, tax_id: e.target.value.replace(/[^\d-]/g, '') })}
              onFocus={() => setFocus('tax')}
              onBlur={() => setFocus(null)}
              style={invFocus('tax')}
            />
          </label>
          <label style={invLabel}>
            {t('payment_inv_email')}
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="teacher@school.ac.th"
              value={inv.email}
              onChange={(e) => setInv({ ...inv, email: e.target.value })}
              onFocus={() => setFocus('email')}
              onBlur={() => setFocus(null)}
              style={invFocus('email')}
            />
          </label>
          <span style={{ fontWeight: 700, fontSize: 14, color: mutedOnCream }}>{t('payment_inv_note')}</span>
          </div>
        </div>
      ) : null}

      <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 16, color: cream }}>
        {t('payment_refundable_before_you_start_play')}
      </div>

      <MainButton onClick={onMain} busy={busy}>
        {t('payment_paid')}
      </MainButton>
      {/* status line, in the 38 px slot of the design's prototype-only "if payment fails" link (docs/11 A) */}
      <p
        role="status"
        style={{
          margin: 0,
          minHeight: 38,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          fontWeight: 800,
          fontSize: 16,
          lineHeight: 1.3,
          color: errorTone,
        }}
      >
        {msg ? t(msg.key, msg.vars ?? {}) : null}
      </p>
      <DemoSlot page="payment" api={{ orderId: pp?.order.id, kind, setMethod, setInvoice: setInv }} />
    </div>
  );
}

/** whole seconds left until `until` (ms), ticking each second; frozen in visual mode like the animations */
function useSecondsLeft(until: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until == null) return;
    setNow(Date.now());
    if (VISUAL_MODE) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [until]);
  return until == null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
}
