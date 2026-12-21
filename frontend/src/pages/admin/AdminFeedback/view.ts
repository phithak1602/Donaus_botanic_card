import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import type { FeedbackSort } from '@bcq/shared';

export const SHOWS = ['all', 'text', '5', '4', '3', '2', '1'] as const;
export type Show = (typeof SHOWS)[number];

export interface FeedbackView {
  show: Show;
  sort: FeedbackSort;
  page: number;
}

const START: FeedbackView = { show: 'text', sort: 'new', page: 1 };

export function readView(params: URLSearchParams): FeedbackView {
  const page = Number(params.get('page'));
  return {
    show: SHOWS.find((s) => s === params.get('show')) ?? START.show,
    sort: params.get('sort') === 'low' ? 'low' : START.sort,
    page: Number.isInteger(page) && page > 0 && page <= 100_000 ? page : START.page,
  };
}

export function useFeedbackView(): [FeedbackView, (patch: Partial<FeedbackView>) => void] {
  const [params, setParams] = useSearchParams();
  const change = useCallback(
    (patch: Partial<FeedbackView>) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          const view = { ...readView(prev), ...patch };
          for (const key of ['show', 'sort', 'page'] as const)
            if (view[key] === START[key]) next.delete(key);
            else next.set(key, String(view[key]));
          return next;
        },
        { replace: true, preventScrollReset: true },
      ),
    [setParams],
  );
  return [readView(params), change];
}

const LEADING_VOWELS = 'เแโใไ';

export function firstLetter(name: string): string {
  return Array.from(name.trim()).find((ch) => !LEADING_VOWELS.includes(ch)) ?? '';
}
