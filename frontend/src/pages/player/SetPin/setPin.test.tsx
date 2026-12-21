import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me } from '@bcq/shared';
import { ApiError } from '@/api/client';

const post = vi.fn(async (_path: string, _body?: unknown): Promise<unknown> => null);

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        if (path === '/me/run/current') return { run: null, gp_balance: 0 };
        throw new Error(`unexpected GET ${path}`);
      }),
      post: (path: string, body?: unknown) => post(path, body),
    },
  };
});

const { default: SetPin } = await import('./index');

const legacy: Me = {
  id: 7,
  nickname: 'ใบบัว',
  age_group: 'adult',
  locale: 'th',
  prefs: {},
  phone_masked: '08x-xxx-1234',
  gp_balance: 40,
  has_pin: false,
  rename_notice: false,
};

function renderSetPin(via: 'temp' | null, me: Me | null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(['me'], me);
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[{ pathname: '/set-pin', state: via ? { via } : null }]}>
        <Routes>
          <Route path="/set-pin" element={<SetPin />} />
          <Route path="/start/mode" element={<p>mode page</p>} />
          <Route path="/login" element={<p>login page</p>} />
          <Route path="/login/pick" element={<p>pick page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return qc;
}

function enter(pin: string, confirm: string) {
  fireEvent.change(screen.getByLabelText('pin_new_label'), { target: { value: pin } });
  fireEvent.change(screen.getByLabelText('pin_confirm_label'), { target: { value: confirm } });
  fireEvent.click(screen.getByRole('button', { name: 'setpin_save' }));
}

beforeEach(() => {
  post.mockReset();
  sessionStorage.clear();
});
afterEach(cleanup);

describe('SetPin after a temporary code', () => {
  it('posts the new PIN to /auth/pin/set and signs in', async () => {
    post.mockResolvedValueOnce({ kind: 'session', player: { ...legacy, has_pin: true } });
    renderSetPin('temp', null);
    enter('730591', '730591');
    await waitFor(() => expect(post).toHaveBeenCalledWith('/auth/pin/set', { pin: '730591' }));
    expect(await screen.findByText('mode page')).toBeTruthy();
  });

  it('two different PINs: no request, the mismatch message', async () => {
    renderSetPin('temp', null);
    enter('730591', '730592');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('pin_err_mismatch'));
    expect(post).not.toHaveBeenCalled();
  });

  it('a weak PIN from the server shows its message', async () => {
    post.mockRejectedValueOnce(new ApiError('PIN_WEAK', 400));
    renderSetPin('temp', null);
    enter('111111', '111111');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('login_err_pin_weak'));
  });
});

describe('SetPin for an old account that is signed in', () => {
  it('posts /me/pin without a current PIN, then the account counts as having one', async () => {
    post.mockResolvedValueOnce(null);
    const qc = renderSetPin(null, legacy);
    expect(screen.getByText('setpin_legacy_sub')).toBeTruthy();
    enter('730591', '730591');
    await waitFor(() => expect(post).toHaveBeenCalledWith('/me/pin', { pin: '730591' }));
    await waitFor(() => expect((qc.getQueryData(['me']) as Me).has_pin).toBe(true));
  });

  it('nobody signed in and no temp code: back to the login page', async () => {
    renderSetPin(null, null);
    expect(await screen.findByText('login page')).toBeTruthy();
  });
});
