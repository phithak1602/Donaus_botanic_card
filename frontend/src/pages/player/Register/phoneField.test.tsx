import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
      post: vi.fn(async () => ({ ok: true })),
    },
  };
});

const { default: Register } = await import('./index');

function renderRegister() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(['me'], null);
  qc.setQueryData(['run', 'current'], { run: null, gp_balance: 0 });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/start/register']}>
        <Routes>
          <Route path="/start/register" element={<Register />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const phoneField = () => screen.getByLabelText('common_phone') as HTMLInputElement;

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem('bcq.flow', JSON.stringify({ kind: 'solo', mode: 'medium', seats: 1 }));
});
afterEach(cleanup);

describe('register phone field', () => {
  it('stops at 10 digits', () => {
    renderRegister();
    fireEvent.change(phoneField(), { target: { value: '09777777777' } });
    expect(phoneField().value).toBe('097-777-7777');
  });

  it('turns a pasted +66 number into the 0 form', () => {
    renderRegister();
    fireEvent.change(phoneField(), { target: { value: '+66812345678' } });
    expect(phoneField().value).toBe('081-234-5678');
  });
});
