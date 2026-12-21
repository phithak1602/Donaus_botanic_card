import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { R } from '@/app/paths';

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        if (path === '/admin/me') return { id: 3, username: 'mali', display_name: 'มะลิ', role: 'staff' };
        if (path === '/admin/review/counts') return { plays: 0, names: 0 };
        throw new real.ApiError('NOT_FOUND', 404);
      }),
    },
  };
});

const { default: AdminStats } = await import('./index');

afterEach(cleanup);

describe('AdminStats', () => {
  it('opens for staff from its own address and menu entry', async () => {
    expect(R.AdminStats).toBe('/admin/stats');
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/admin/stats']}>
          <AdminStats />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'สถิติ' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'สถิติ' }).getAttribute('aria-current')).toBe('page');
  });
});
