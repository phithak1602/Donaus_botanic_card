import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunReviewRequest, RunReviewState } from '@bcq/shared';

let state: RunReviewState;
let getError: Error | null = null;
let post: (path: string, body: RunReviewRequest) => Promise<unknown>;
const posts: { path: string; body: RunReviewRequest }[] = [];

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        if (getError) throw getError;
        if (path === '/me/runs/101/review') return state;
        throw new real.ApiError('NOT_FOUND', 404);
      }),
      post: vi.fn(async (path: string, body: RunReviewRequest) => {
        posts.push({ path, body });
        return post(path, body);
      }),
    },
  };
});

const { ApiError } = await import('@/api/client');
const { default: RunReview } = await import('./index');

function view() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/run/complete?run=101', '/run/review?run=101']} initialIndex={1}>
        <Routes>
          <Route path="/run/review" element={<RunReview />} />
          <Route path="/run/complete" element={<p>complete page</p>} />
          <Route path="/map" element={<p>map page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  posts.length = 0;
  getError = null;
  state = {
    can_review: true,
    reviewed: false,
    gp: 20,
    stations: [
      { id: 8, game: 'pollinator' },
      { id: 10, game: 'butterfly_ar' },
    ],
  };
  post = async () => ({ gp_added: 20, balance: 1960 });
});
afterEach(cleanup);

const submit = () => screen.getByRole('button', { name: 'runreview_send' });

describe('RunReview', () => {
  it('keeps the send button off until a star is chosen', async () => {
    view();
    await screen.findByText('runreview_stars_q');
    expect((submit() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: '4 runreview_star_unit' }));
    expect((submit() as HTMLButtonElement).disabled).toBe(false);
  });

  it('sends stars, favourite game and comment, then shows the GP earned', async () => {
    view();
    await screen.findByText('runreview_stars_q');
    fireEvent.click(screen.getByRole('radio', { name: '5 runreview_star_unit' }));
    fireEvent.click(screen.getAllByRole('radio', { name: /gameintro_/ })[1]);
    fireEvent.change(screen.getByLabelText('runreview_comment_q'), { target: { value: '  สนุกมาก  ' } });
    fireEvent.click(submit());
    expect(await screen.findByText('+20 GP')).toBeTruthy();
    expect(posts).toEqual([{ path: '/me/runs/101/review', body: { stars: 5, fav_station_id: 10, comment: 'สนุกมาก' } }]);
  });

  it('locks the send button while sending so it cannot be pressed twice', async () => {
    let release: (v: unknown) => void = () => {};
    post = () => new Promise((r) => (release = r));
    view();
    await screen.findByText('runreview_stars_q');
    fireEvent.click(screen.getByRole('radio', { name: '3 runreview_star_unit' }));
    fireEvent.click(submit());
    fireEvent.click(submit());
    expect((submit() as HTMLButtonElement).disabled).toBe(true);
    await waitFor(() => expect(posts).toHaveLength(1));
    release({ gp_added: 20, balance: 100 });
    expect(await screen.findByText('+20 GP')).toBeTruthy();
    expect(posts).toHaveLength(1);
  });

  it('shows the thank-you screen when this run was already reviewed', async () => {
    post = async () => {
      throw new ApiError('ALREADY_REVIEWED', 409);
    };
    view();
    await screen.findByText('runreview_stars_q');
    fireEvent.click(screen.getByRole('radio', { name: '2 runreview_star_unit' }));
    fireEvent.click(submit());
    expect(await screen.findByText('runreview_thanks')).toBeTruthy();
    expect(screen.queryByText('+20 GP')).toBeNull();
  });

  it('keeps the send button locked and says the run is closed when the server will never take it', async () => {
    post = async () => {
      throw new ApiError('RUN_NOT_PLAYED', 409);
    };
    view();
    await screen.findByText('runreview_stars_q');
    fireEvent.click(screen.getByRole('radio', { name: '4 runreview_star_unit' }));
    fireEvent.click(submit());
    expect(await screen.findByText('runreview_error_closed')).toBeTruthy();
    expect(screen.queryByText('runreview_error')).toBeNull();
    expect((submit() as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'runreview_skip' })).toBeTruthy();
  });

  it('clears the favourite game and asks to pick again when the server rejects it', async () => {
    post = async () => {
      throw new ApiError('FAV_STATION_NOT_PLAYED', 400);
    };
    view();
    await screen.findByText('runreview_stars_q');
    fireEvent.click(screen.getByRole('radio', { name: '5 runreview_star_unit' }));
    fireEvent.click(screen.getAllByRole('radio', { name: /gameintro_/ })[0]);
    fireEvent.click(submit());
    expect(await screen.findByText('runreview_error_fav')).toBeTruthy();
    expect(screen.queryByText('runreview_error')).toBeNull();
    for (const r of screen.getAllByRole('radio', { name: /gameintro_/ })) {
      expect(r.getAttribute('aria-checked')).toBe('false');
    }
    expect((submit() as HTMLButtonElement).disabled).toBe(false);
  });

  it('asks to send again after a network failure', async () => {
    post = async () => {
      throw new ApiError('OFFLINE', 0);
    };
    view();
    await screen.findByText('runreview_stars_q');
    fireEvent.click(screen.getByRole('radio', { name: '3 runreview_star_unit' }));
    fireEvent.click(submit());
    expect(await screen.findByText('runreview_error')).toBeTruthy();
    expect((submit() as HTMLButtonElement).disabled).toBe(false);
  });

  it('offers the map instead of try again when the run cannot be found', async () => {
    getError = new ApiError('RUN_NOT_FOUND', 404);
    view();
    expect(await screen.findByText('runreview_not_ready')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'common_back_to_map' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'common_try_again' })).toBeNull();
  });

  it('offers try again when loading fails for a reason a retry can fix', async () => {
    getError = new ApiError('OFFLINE', 0);
    view();
    expect(await screen.findByRole('button', { name: 'common_try_again' })).toBeTruthy();
  });

  it('goes back when the player skips', async () => {
    view();
    await screen.findByText('runreview_stars_q');
    fireEvent.click(screen.getByRole('button', { name: 'runreview_skip' }));
    expect(await screen.findByText('complete page')).toBeTruthy();
    expect(posts).toHaveLength(0);
  });

  it('shows the thank-you screen straight away for a run already reviewed', async () => {
    state = { ...state, can_review: false, reviewed: true };
    view();
    expect(await screen.findByText('runreview_thanks')).toBeTruthy();
  });
});
