import { useCallback } from 'react';
import { useSearchParams } from 'react-router';

export function useTab<K extends string>(keys: readonly K[], fallback: K): [K, (key: K) => void] {
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab');
  const tab = keys.find((k) => k === asked) ?? fallback;
  const setTab = useCallback(
    (key: K) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (key === fallback) next.delete('tab');
          else next.set('tab', key);
          next.delete('page');
          return next;
        },
        { replace: true, preventScrollReset: true },
      ),
    [setParams, fallback],
  );
  return [tab, setTab];
}
