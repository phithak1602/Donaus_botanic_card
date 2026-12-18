import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        if (path === '/admin/me') return { id: 1, username: 'somying', display_name: 'สมหญิง ใจดี', role: 'admin' };
        throw new real.ApiError('NOT_FOUND', 404);
      }),
    },
  };
});

const { AdminShell, initials } = await import('./AdminShell');
const { markTourSeen } = await import('@/components/GuideTour');
const { adminTourKey } = await import('./AdminTour');

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{loc.pathname + loc.search}</div>;
}

function view() {
  markTourSeen(adminTourKey(1));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route
            path="/admin"
            element={
              <AdminShell active="dashboard" title="ภาพรวม" reviewCount={3}>
                <p>เนื้อหา</p>
              </AdminShell>
            }
          />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(cleanup);

describe('AdminShell', () => {
  it('groups the menu into daily work and game settings', async () => {
    view();
    expect(await screen.findByText('งานประจำวัน')).toBeTruthy();
    expect(screen.getByText('ตั้งค่าเกม')).toBeTruthy();
    expect(screen.getByRole('link', { name: /ความเห็นผู้เล่น/ }).getAttribute('href')).toBe('/admin/feedback');
    expect(screen.getByRole('link', { name: /ภาพรวม/ }).getAttribute('aria-current')).toBe('page');
  });

  it('always shows the sign-out button and the signed-in name', async () => {
    view();
    expect(await screen.findByRole('button', { name: 'ออกจากระบบ' })).toBeTruthy();
    expect(screen.getByText('สมหญิง ใจดี')).toBeTruthy();
  });

  it('searches a phone number from the top bar on the players page', async () => {
    view();
    const box = await screen.findByRole('searchbox', { name: 'ค้นหาผู้เล่นด้วยเบอร์โทร' });
    fireEvent.change(box, { target: { value: '081-234-4521' } });
    fireEvent.submit(box.closest('form') as HTMLFormElement);
    expect((await screen.findByTestId('where')).textContent).toBe('/admin/pins?phone=0812344521');
  });

  it('links the bell to the review queue with its count', async () => {
    view();
    const bell = await screen.findByRole('link', { name: 'เรื่องที่ต้องตรวจ 3 รายการ' });
    expect(bell.getAttribute('href')).toBe('/admin/review');
  });
});

describe('initials', () => {
  it('takes the first consonant of each Thai word, skipping a leading vowel', () => {
    expect(initials('สมหญิง ใจดี')).toBe('สจ');
    expect(initials('ไพลิน')).toBe('พล');
    expect(initials('Gong')).toBe('Go');
  });
});
