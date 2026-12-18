import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RunReviewState } from '@bcq/shared';

let answer: () => Promise<RunReviewState> = () => new Promise(() => undefined);

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async () => answer()),
    },
  };
});

const { default: ReviewInvite } = await import('./ReviewInvite');

const base: RunReviewState = { can_review: true, reviewed: false, gp: 20, stations: [{ id: 1, game: 'pitcher' }] };

function view() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ReviewInvite runId={101} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const slot = (c: HTMLElement) => c.querySelector('[data-review-slot]') as HTMLElement | null;

afterEach(cleanup);

describe('ReviewInvite', () => {
  it('holds its space while the review state loads so the buttons below do not jump', () => {
    answer = () => new Promise(() => undefined);
    const { container } = view();
    expect(slot(container)?.style.minHeight).toBe('52px');
  });

  it('links to the review form when the run can be reviewed', async () => {
    answer = async () => base;
    const { container } = view();
    const link = await screen.findByRole('link', { name: 'runreview_invite' });
    expect(link.getAttribute('href')).toBe('/run/review?run=101');
    expect(slot(container)?.style.minHeight).toBe('52px');
  });

  it('keeps the space with a thank-you line once the run was reviewed', async () => {
    answer = async () => ({ ...base, can_review: false, reviewed: true });
    const { container } = view();
    expect(await screen.findByText('runreview_invite_done')).toBeTruthy();
    expect(slot(container)?.style.minHeight).toBe('52px');
  });
});
