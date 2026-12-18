import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const post = vi.fn(async (_path: string, _body?: unknown): Promise<unknown> => ({ kind: 'new', existing: 0 }));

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

const { default: Login } = await import('./index');

function renderLogin() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/start/mode" element={<p>mode page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const phoneField = () => screen.getByLabelText('common_phone') as HTMLInputElement;

beforeEach(() => {
  post.mockReset();
  sessionStorage.clear();
});
afterEach(cleanup);

describe('login phone field', () => {
  it('stops at 10 digits', () => {
    renderLogin();
    fireEvent.change(phoneField(), { target: { value: '09777777777' } });
    expect(phoneField().value).toBe('0977777777');
  });

  it('turns a pasted +66 number into 10 digits', () => {
    renderLogin();
    fireEvent.change(phoneField(), { target: { value: '+66 81 234 5678' } });
    expect(phoneField().value).toBe('0812345678');
  });

  it('says the number is wrong and sends nothing for 9 digits', () => {
    renderLogin();
    fireEvent.change(phoneField(), { target: { value: '081234567' } });
    fireEvent.change(screen.getByLabelText('pin_enter_label'), { target: { value: '482913' } });
    fireEvent.click(screen.getByRole('button', { name: 'login_signin' }));
    expect(screen.getByText('login_err_phone_invalid')).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
  });
});
