import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { zonedDate } from '@bcq/shared';
import { isRange, presetRange, type DateRange } from './dates';

export interface DateRangeState {
  range: DateRange;
  setRange: (range: DateRange) => void;
  today: string;
}

export function useDateRange(): DateRangeState {
  const [params, setParams] = useSearchParams();
  const today = zonedDate(new Date());
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const range = useMemo(() => {
    const asked = { from, to };
    return isRange(asked, today) ? asked : presetRange('last7', today);
  }, [from, to, today]);
  const setRange = useCallback(
    (next: DateRange) =>
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          p.set('from', next.from);
          p.set('to', next.to);
          p.delete('page');
          return p;
        },
        { replace: true, preventScrollReset: true },
      ),
    [setParams],
  );
  return { range, setRange, today };
}
