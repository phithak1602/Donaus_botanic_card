import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { createBrowserRouter } from 'react-router';
import { VISUAL_MODE } from './env';
import { dueForCheck, safeToReload } from './updatePolicy';

type AppRouter = Pick<ReturnType<typeof createBrowserRouter>, 'state' | 'subscribe'>;

export function UpdateBar({ router }: { router: AppRouter }) {
  const { t } = useTranslation();
  const [update, setUpdate] = useState<null | ((reload?: boolean) => Promise<void>)>(null);

  useEffect(() => {
    if (import.meta.env.DEV || VISUAL_MODE || !('serviceWorker' in navigator)) return;
    let cancelled = false;
    let lastCheck = Date.now();
    let reg: ServiceWorkerRegistration | undefined;
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !reg || !dueForCheck(Date.now(), lastCheck)) return;
      lastCheck = Date.now();
      reg.update().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', onVisible);
    import('virtual:pwa-register').then(({ registerSW }) => {
      const updateSW = registerSW({
        onRegisteredSW(_url, r) {
          reg = r;
        },
        onNeedRefresh() {
          if (cancelled) return;
          if (safeToReload(router.state.location.pathname)) void updateSW(true);
          else setUpdate(() => updateSW);
        },
      });
    });
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [router]);

  useEffect(() => {
    if (!update) return;
    return router.subscribe((state) => {
      if (safeToReload(state.location.pathname)) void update(true);
    });
  }, [update, router]);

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
