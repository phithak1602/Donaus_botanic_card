import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TRANSFER_PARAM } from '@bcq/shared';
import { requestTransfer } from '@/api/onboarding';
import { QrImage } from '@/components/QrImage';
import { Sheet } from '@/components/Sheet';

const INK = '#1B3B2B';
const FONT = "Prompt, 'Noto Sans SC', sans-serif";
const QR = 220;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

interface TransferDeviceProps {
  nickname: string;
  onClose: () => void;
}

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; url: string; until: number };

export function TransferDevice({ nickname, onClose }: TransferDeviceProps) {
  const { t } = useTranslation();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      const r = await requestTransfer();
      const url = `${location.origin}/?${TRANSFER_PARAM}=${encodeURIComponent(r.code)}`;
      const at = Date.now();
      setNow(at);
      setState({ kind: 'ready', url, until: at + r.expires_in * 1000 });
    } catch {
      setState({ kind: 'error' });
    }
  }, []);

  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void load();
  }, [load]);

  useEffect(() => {
    if (state.kind !== 'ready') return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [state.kind]);

  const left = state.kind === 'ready' ? Math.max(0, Math.ceil((state.until - now) / 1000)) : 0;
  const expired = state.kind === 'ready' && left === 0;
  const again = state.kind === 'error' || expired;

  return (
    <Sheet title={t('profile_transfer')} testId="transfer-device" onClose={onClose}>
      <p style={{ margin: 0, fontWeight: 700, fontSize: 16, lineHeight: 1.6 }}>
        {t('profile_transfer_steps', { name: nickname })}
      </p>
      <div
        style={{
          alignSelf: 'center',
          width: QR + 24,
          height: QR + 24,
          boxSizing: 'border-box',
          padding: 12,
          borderRadius: 16,
          background: '#FFFFFF',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
        }}
      >
        {state.kind === 'ready' ? (
          <QrImage
            value={state.url}
            size={QR}
            alt={t('profile_transfer_qr_alt')}
            style={{ opacity: expired ? 0.15 : 1, transition: 'opacity .2s' }}
          />
        ) : (
          <span
            aria-busy={state.kind === 'loading'}
            style={{ width: QR, height: QR, borderRadius: 12, background: '#ECE6D8' }}
          />
        )}
      </div>
      <p
        role={expired || state.kind === 'error' ? 'alert' : 'timer'}
        data-testid="transfer-status"
        style={{
          margin: 0,
          minHeight: 29,
          textAlign: 'center',
          fontWeight: 900,
          fontSize: 18,
          lineHeight: 1.6,
          fontVariantNumeric: 'tabular-nums',
          color: again ? '#C8553D' : INK,
        }}
      >
        {state.kind === 'error'
          ? t('profile_load_failed')
          : expired
            ? t('profile_transfer_expired')
            : state.kind === 'ready'
              ? t('profile_transfer_left', { time: mmss(left) })
              : ''}
      </p>
      <p style={{ margin: 0, fontWeight: 700, fontSize: 15, lineHeight: 1.6, color: '#55685C', textAlign: 'center' }}>
        {t('profile_transfer_warning')}
      </p>
      <button
        type="button"
        data-testid="transfer-new"
        onClick={() => void load()}
        disabled={!again}
        style={{
          minHeight: 52,
          borderRadius: 18,
          border: `3px solid ${INK}`,
          background: '#E8C95A',
          color: INK,
          boxShadow: `0 4px 0 ${INK}`,
          fontFamily: FONT,
          fontWeight: 900,
          fontSize: 18,
          visibility: again ? 'visible' : 'hidden',
        }}
      >
        {t('profile_transfer_new')}
      </button>
    </Sheet>
  );
}
