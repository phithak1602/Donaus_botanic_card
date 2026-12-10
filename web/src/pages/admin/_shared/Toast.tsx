// Result of an action on a back-office page (saved / failed), fixed bottom-right so the page layout never jumps.
import { useCallback, useEffect, useState } from 'react';
import { C, HEAD, SANS } from './ui';

export interface ToastMsg {
  kind: 'ok' | 'err';
  text: string;
}

/** [current message, show] · ok messages clear after 3 s, errors stay until closed or replaced. */
export function useToast(): [ToastMsg | null, (kind: ToastMsg['kind'], text: string) => void, () => void] {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  useEffect(() => {
    if (msg?.kind !== 'ok') return;
    const t = setTimeout(() => setMsg(null), 3000);
    return () => clearTimeout(t);
  }, [msg]);
  const show = useCallback((kind: ToastMsg['kind'], text: string) => setMsg({ kind, text }), []);
  const clear = useCallback(() => setMsg(null), []);
  return [msg, show, clear];
}

export function Toast({ msg, onClose }: { msg: ToastMsg | null; onClose: () => void }) {
  return (
    <div
      aria-live="polite"
      style={{ position: 'fixed', right: 24, bottom: 24, zIndex: 50, maxWidth: 'min(420px, calc(100vw - 48px))' }}
    >
      {msg ? (
        <div
          role={msg.kind === 'err' ? 'alert' : 'status'}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '12px 14px 12px 16px',
            borderRadius: 12,
            background: msg.kind === 'err' ? C.danger : C.ink,
            color: '#FFFFFF',
            fontFamily: SANS,
            fontSize: 15,
            boxShadow: '0 10px 30px rgba(27, 59, 43, 0.2)',
          }}
        >
          <span style={{ flex: 1 }}>{msg.text}</span>
          <button
            type="button"
            aria-label="ปิดข้อความ"
            onClick={onClose}
            style={{
              border: 0,
              background: 'none',
              color: '#FFFFFF',
              fontFamily: HEAD,
              fontSize: 18,
              padding: '0 4px',
              minWidth: 28,
              minHeight: 28,
            }}
          >
            ×
          </button>
        </div>
      ) : null}
    </div>
  );
}
