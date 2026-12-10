// PWA: a new version waits until the player taps the bar ("มีเวอร์ชันใหม่ แตะเพื่อโหลด").
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { VISUAL_MODE } from './env';

export function UpdateBar() {
  const { t } = useTranslation();
  const [update, setUpdate] = useState<null | ((reload?: boolean) => Promise<void>)>(null);

  useEffect(() => {
    if (import.meta.env.DEV || VISUAL_MODE || !('serviceWorker' in navigator)) return;
    let cancelled = false;
    import('virtual:pwa-register').then(({ registerSW }) => {
      const updateSW = registerSW({
        onNeedRefresh() {
          if (!cancelled) setUpdate(() => updateSW);
        },
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!update) return null;
  return (
    <button
      onClick={() => update(true)}
      style={{
        position: 'fixed',
        left: '50%',
        transform: 'translateX(-50%)',
        bottom: 'calc(96px + env(safe-area-inset-bottom))',
        zIndex: 1000,
        width: 'min(440px, calc(100% - 24px))',
        minHeight: 52,
        borderRadius: 16,
        border: '3px solid #0E2419',
        boxShadow: '0 5px 0 #0E2419',
        background: '#E8C95A',
        color: '#1B3B2B',
        fontWeight: 900,
        fontSize: 17,
      }}
    >
      {t('app_update_ready')}
    </button>
  );
}
