// Player's own area: runs + receipts (RunHistory), profile numbers (Profile), legal documents (Legal), account
// deletion and the offline-first sync of comfort settings + language (Settings / Profile). Contract: shared/src/api-me.ts.
import { useCallback, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Lang, LegalDoc, LegalDocId, Me, MyRunsResponse, MyStats, PlayerPrefs } from '@bcq/shared';
import { getPrefs, savePrefs, type Prefs } from '@/app/prefs';
import { setLang } from '@/i18n';
import { api, apiUrl, isApiError, useFixtures } from './client';

export const useMyRuns = () =>
  useQuery({ queryKey: ['me', 'runs'], queryFn: () => api.get<MyRunsResponse>('/me/runs') });
export const useMyStats = () => useQuery({ queryKey: ['me', 'stats'], queryFn: () => api.get<MyStats>('/me/stats') });

export const useLegalDoc = (doc: LegalDocId, lang: Lang, enabled = true) =>
  useQuery({
    queryKey: ['legal', doc, lang],
    queryFn: () => api.get<LegalDoc>(`/legal/${doc}?lang=${lang}`),
    enabled,
    staleTime: 10 * 60_000,
  });

/** Absolute URL of a receipt PDF (receipt_path from GET /me/runs is relative to /api). */
export const receiptUrl = (path: string) => apiUrl(path);

export function useDeleteMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.del<{ ok: true }>('/me'),
    onSuccess: () => {
      localStorage.removeItem(PENDING_KEY);
      qc.removeQueries(); // every cached answer belonged to the deleted player
      qc.setQueryData(['me'], null);
    },
  });
}

// ── comfort settings + language: apply at once on this device, sync to users.prefs / users.locale ──────────

const PENDING_KEY = 'bcq.prefs.pending';
const SIZE_TO_SERVER = { md: 'normal', lg: 'large', xl: 'xlarge' } as const;
const SIZE_FROM_SERVER = { normal: 'md', large: 'lg', xlarge: 'xl' } as const;

export function toServerPrefs(p: Partial<Prefs>): PlayerPrefs {
  const { text_size, ...rest } = p;
  return { ...rest, ...(text_size ? { text_size: SIZE_TO_SERVER[text_size] } : {}) };
}
export function fromServerPrefs(p: PlayerPrefs): Partial<Prefs> {
  const { text_size, ...rest } = p;
  const out: Partial<Prefs> = {};
  for (const [k, v] of Object.entries(rest)) if (typeof v === 'boolean') (out as Record<string, boolean>)[k] = v;
  if (text_size && SIZE_FROM_SERVER[text_size]) out.text_size = SIZE_FROM_SERVER[text_size];
  return out;
}

interface Pending {
  prefs?: PlayerPrefs;
  locale?: Lang;
}
const readPending = (): Pending | null => {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) || 'null');
  } catch {
    return null;
  }
};
const writePending = (p: Pending | null) =>
  p ? localStorage.setItem(PENDING_KEY, JSON.stringify(p)) : localStorage.removeItem(PENDING_KEY);

/** Changes not on the server yet (offline / failed): sent with the next change, when back online or on the next visit. */
export const hasPendingPrefs = () => readPending() != null;

/**
 * Settings/Profile: `change(prefs)` and `changeLang(lang)` apply locally first (document classes, i18n, cookie),
 * then PATCH /me. Offline → kept in localStorage and retried when the browser is back online.
 * When the server has prefs and nothing is pending, the account's prefs are applied on this device.
 */
export function usePrefsSync(me: Me | null | undefined) {
  const qc = useQueryClient();
  const fixtures = useFixtures();

  const flush = useCallback(async () => {
    const p = readPending();
    if (!p || fixtures) return true;
    try {
      const next = await api.patch<Me>('/me', p);
      // newer changes may have been queued while the request ran
      const now = readPending();
      if (JSON.stringify(now) === JSON.stringify(p)) writePending(null);
      qc.setQueryData(['me'], next);
      return true;
    } catch (e) {
      if (isApiError(e, 'NO_SESSION')) writePending(null); // signed out: the device keeps its settings
      return false;
    }
  }, [qc, fixtures]);

  // adopt the account's prefs once (another device may have changed them), unless local changes wait
  useEffect(() => {
    if (!me || fixtures || readPending()) return;
    const server = fromServerPrefs(me.prefs ?? {});
    const local = getPrefs();
    if (Object.entries(server).some(([k, v]) => local[k as keyof Prefs] !== v)) savePrefs(server);
  }, [me, fixtures]);

  useEffect(() => {
    if (fixtures) return;
    void flush();
    const on = () => void flush();
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [flush, fixtures]);

  const queue = useCallback(
    (p: Pending) => {
      if (!me) return Promise.resolve(true); // not signed in: this device only
      const cur = readPending() ?? {};
      writePending({ ...cur, ...p, ...(p.prefs || cur.prefs ? { prefs: { ...cur.prefs, ...p.prefs } } : {}) });
      return flush();
    },
    [flush, me],
  );

  /** Saves on this device at once; resolves false when the server copy has to wait (offline). */
  const change = useCallback(
    (p: Partial<Prefs>) => {
      if (fixtures) return Promise.resolve(true);
      savePrefs(p);
      return queue({ prefs: toServerPrefs(p) });
    },
    [queue, fixtures],
  );

  const changeLang = useCallback(
    async (lang: Lang) => {
      await setLang(lang);
      if (fixtures) return true;
      return queue({ locale: lang });
    },
    [queue, fixtures],
  );

  return { change, changeLang };
}
