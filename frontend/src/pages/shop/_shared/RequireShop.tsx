// Session guard of the shop app (mirrors admin RequireStaff): no shop session → /shop/login?next=<here>.
// A page query that fails with 401 later (cookie expired, account or shop disabled) also lands on the login.
import { useEffect, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { ShopMe } from '@bcq/shared';
import { isApiError } from '@/api/client';
import { useShopMe } from '@/api/shop';
import { C, HEAD, SANS, errorText } from './ui';

/** Only shop paths are accepted as ?next= (no open redirect). */
export function safeShopNext(next: string | null): string {
  if (next && /^\/shop(\/|$|\?)/.test(next) && !next.startsWith('/shop/login') && !next.startsWith('//')) return next;
  return '/shop/scan';
}

/** A query of a shop page failed with NO_SESSION → forget the session (the guard sends the page to the login). */
export function useShopSessionExpired(error: unknown) {
  const qc = useQueryClient();
  useEffect(() => {
    if (isApiError(error) && (error.code === 'NO_SESSION' || error.status === 401))
      qc.setQueryData(['shop', 'me'], null);
  }, [error, qc]);
}

function Blank({ children }: { children?: ReactNode }) {
  return (
    <div
      aria-busy={!children}
      style={{
        minHeight: '100dvh',
        background: '#FFFFFF',
        fontFamily: SANS,
        color: C.ink,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        boxSizing: 'border-box',
      }}
    >
      {children}
    </div>
  );
}

export function RequireShop({ children }: { children: (me: ShopMe) => ReactNode }) {
  const me = useShopMe();
  const loc = useLocation();
  if (me.isPending) return <Blank />;
  if (me.isError)
    return (
      <Blank>
        <div
          role="alert"
          style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}
        >
          <div style={{ fontSize: 16 }}>{errorText(me.error)}</div>
          <button
            type="button"
            onClick={() => me.refetch()}
            style={{
              height: 48,
              padding: '0 20px',
              borderRadius: 14,
              border: 'none',
              background: C.green,
              color: '#FFFFFF',
              fontFamily: HEAD,
              fontWeight: 600,
              fontSize: 16,
            }}
          >
            ลองใหม่
          </button>
        </div>
      </Blank>
    );
  if (!me.data) {
    if (window.location.pathname !== loc.pathname) return <Blank />;
    return <Navigate to={`/shop/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  }
  return <>{children(me.data)}</>;
}
