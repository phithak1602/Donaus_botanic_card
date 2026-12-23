import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import type { TreeClaimView } from '@bcq/shared';
import { VISUAL_MODE } from '@/app/env';
import { isApiError } from '@/api/client';
import { useTreeClaim, useTreeClaimConfirm } from '@/api/treeClaim';
import KeepWords from '@/components/KeepWords';
import { C, HEAD, bkkTime, btnGreen, errorText, pageStyle, useShopPage } from '../_shared/ui';

const TITLE = 'ส่งต้นไม้ให้ผู้เล่น';
const BUTTON = 'ส่งต้นไม้ให้ผู้เล่นแล้ว';
const FAILED = 'ยืนยันไม่สำเร็จ ลองกดอีกครั้ง ถ้ายังไม่ได้ ห้ามส่งต้นไม้';
const CLOCK_SKEW_MS = 2 * 60_000;

const REFUSALS: Record<string, string> = {
  TREE_SOLD_OUT_TODAY: 'ต้นไม้ของวันนี้หมดแล้ว ห้ามส่งต้นไม้',
  TREE_ALL_GIVEN: 'ต้นไม้ของวันนี้หมดแล้ว ห้ามส่งต้นไม้',
  GP_NOT_ENOUGH: 'ผู้เล่นมี GP ไม่พอแล้ว ห้ามส่งต้นไม้',
};

const tabular: CSSProperties = { fontVariantNumeric: 'tabular-nums' };
const line: CSSProperties = { fontSize: 16, lineHeight: '26px', ...tabular };
const frame: CSSProperties = { border: `1px solid ${C.line}`, borderRadius: 16, padding: '16px 18px' };

export default function TreeClaimPage() {
  useShopPage(TITLE);
  const { token } = useParams();
  const q = useTreeClaim(token);
  const [pressedAt, setPressedAt] = useState<number | null>(null);
  const [error, setError] = useState('');
  const press = () => setPressedAt((p) => p ?? Date.now());

  let body: ReactNode;
  if (q.isPending) body = <Issued v={null} token={token} loadedAt={0} error="" onError={setError} onPress={press} />;
  else if (q.isError) body = <QueryFailed error={q.error} onRetry={() => q.refetch()} />;
  else if (q.data.status === 'redeemed' && handedHere(q.data, pressedAt)) body = <Handed at={q.data.redeemed_at} />;
  else if (q.data.status === 'redeemed')
    body = (
      <Notice
        title="QR นี้ใช้ไปแล้ว"
        text={`ส่งต้นไม้ไปเมื่อ ${q.data.redeemed_at ? bkkTime(q.data.redeemed_at) : '–'} น. ห้ามส่งซ้ำ`}
        tone="danger"
      />
    );
  else if (q.data.status !== 'issued') body = <Expired />;
  else
    body = (
      <Issued
        key={q.dataUpdatedAt}
        v={q.data}
        token={token}
        loadedAt={q.dataUpdatedAt}
        error={error}
        onError={setError}
        onPress={press}
      />
    );

  return (
    <div style={pageStyle} aria-busy={q.isPending ? 'true' : undefined}>
      <h1 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 22, lineHeight: 1.6 }}>{TITLE}</h1>
      {body}
    </div>
  );
}

function QueryFailed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (isApiError(error, 'REDEEM_NOT_FOUND'))
    return <Notice title="ไม่พบ QR ต้นไม้นี้" text="ให้ผู้เล่นเปิด QR จากหน้ารางวัลอีกครั้ง" tone="danger" />;
  if (isApiError(error, 'TREE_CLAIM_CLOSED'))
    return (
      <Notice
        title="จุดนี้ต้องสแกนด้วยเครื่องของร้าน"
        text="เข้าสู่ระบบร้านค้า แล้วสแกนจากหน้าสแกน"
        tone="danger"
        action={
          <Link to="/shop/login" style={{ ...btnGreen, height: 52, width: '100%' }}>
            เข้าสู่ระบบร้านค้า
          </Link>
        }
      />
    );
  if (isApiError(error, 'REDEEM_EXPIRED')) return <Expired />;
  return (
    <Notice
      title="เปิด QR ไม่สำเร็จ"
      text={errorText(error)}
      tone="danger"
      action={
        <button type="button" onClick={onRetry} style={{ ...btnGreen, height: 52, width: '100%', cursor: 'pointer' }}>
          ลองใหม่
        </button>
      }
    />
  );
}

function handedHere(v: TreeClaimView, pressedAt: number | null) {
  if (pressedAt == null || !v.redeemed_at) return false;
  return Date.parse(v.redeemed_at) >= pressedAt - CLOCK_SKEW_MS;
}

function Handed({ at }: { at: string | null }) {
  return <Notice title="ส่งต้นไม้แล้ว" text={[`เมื่อ ${at ? bkkTime(at) : '–'} น.`, 'ให้ต้นไม้ผู้เล่นได้เลย']} tone="ok" />;
}

function Expired() {
  return <Notice title="QR หมดอายุแล้ว" text="ให้ผู้เล่นกดแลกต้นไม้ใหม่ในหน้ารางวัล" tone="danger" />;
}

function Notice({
  title,
  text,
  tone,
  action,
}: {
  title: string;
  text: string | string[];
  tone: 'ok' | 'danger';
  action?: ReactNode;
}) {
  return (
    <>
      <div
        role="status"
        style={{
          background: tone === 'ok' ? C.okBg : C.offBg,
          borderRadius: 16,
          padding: '18px 18px',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 20, lineHeight: 1.6 }}>
          <KeepWords text={title} />
        </div>
        {[text].flat().map((t) => (
          <div key={t} style={{ fontSize: 16, lineHeight: 1.6, ...tabular }}>
            <KeepWords text={t} />
          </div>
        ))}
      </div>
      {action}
    </>
  );
}

function useSecondsLeft(seconds: number, loadedAt: number, stop: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (VISUAL_MODE || stop) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [stop]);
  if (VISUAL_MODE) return seconds;
  return Math.max(0, seconds - Math.floor((now - loadedAt) / 1000));
}

function Bar({ width }: { width: number }) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-block',
        width,
        height: 18,
        borderRadius: 6,
        background: C.rowLine,
        verticalAlign: 'middle',
      }}
    />
  );
}

function Spinner() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#FFFFFF"
      strokeWidth="3"
      strokeLinecap="round"
      aria-hidden="true"
      style={{ position: 'absolute', left: 18, top: 17 }}
    >
      <path d="M12 3a9 9 0 0 1 9 9" />
      <animateTransform
        attributeName="transform"
        type="rotate"
        from="0 12 12"
        to="360 12 12"
        dur="0.9s"
        repeatCount="indefinite"
      />
    </svg>
  );
}

function Issued({
  v,
  token,
  loadedAt,
  error,
  onError,
  onPress,
}: {
  v: TreeClaimView | null;
  token: string | undefined;
  loadedAt: number;
  error: string;
  onError: (message: string) => void;
  onPress: () => void;
}) {
  const confirm = useTreeClaimConfirm(token);
  const [done, setDone] = useState<TreeClaimView | null>(null);
  const [expired, setExpired] = useState(false);
  const sending = useRef(false);
  const left = useSecondsLeft(v?.seconds_left ?? 0, loadedAt, !v || !!done);

  if (done) return <Handed at={done.redeemed_at} />;
  if (expired || (v && left <= 0 && !confirm.isPending)) return <Expired />;

  function send() {
    if (!v || sending.current) return;
    sending.current = true;
    onPress();
    onError('');
    confirm.mutate(undefined, {
      onSuccess: (r) => setDone(r),
      onError: (e) => {
        if (isApiError(e, 'REDEEM_USED')) return;
        if (isApiError(e, 'REDEEM_EXPIRED')) {
          setExpired(true);
          return;
        }
        onError((isApiError(e) && REFUSALS[e.code]) || FAILED);
        sending.current = false;
      },
    });
  }

  const locked = !v || confirm.isPending;

  return (
    <>
      <div style={{ ...frame, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 22, lineHeight: '36px' }}>
          {v ? v.nickname : <Bar width={160} />}
        </div>
        <div style={line}>{v ? `เบอร์ลงท้าย ${v.phone_last4}` : <Bar width={120} />}</div>
        <div style={line}>{v ? `สร้าง QR เมื่อ ${bkkTime(v.created_at)} น.` : <Bar width={180} />}</div>
        <div style={{ ...line, fontWeight: 600 }}>
          {v ? `เหลือเวลา ${Math.ceil(left / 60)} นาที` : <Bar width={110} />}
        </div>
      </div>
      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div
          aria-live="polite"
          style={{ minHeight: 52, color: C.danger, fontSize: 16, fontWeight: 600, lineHeight: '26px' }}
        >
          <KeepWords text={error} />
        </div>
        <button
          type="button"
          onClick={send}
          disabled={locked}
          aria-hidden={v ? undefined : true}
          tabIndex={v ? undefined : -1}
          style={{
            ...btnGreen,
            position: 'relative',
            width: '100%',
            height: 56,
            borderRadius: 16,
            fontSize: 17,
            opacity: !v ? 0.5 : 1,
            cursor: locked ? 'default' : 'pointer',
          }}
        >
          {confirm.isPending ? <Spinner /> : null}
          {BUTTON}
        </button>
      </div>
    </>
  );
}
