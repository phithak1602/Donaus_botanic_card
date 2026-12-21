import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const server = { role: 'admin', plays: 2, names: 1, problem: null as { code: string; status: number } | null };
let client: QueryClient;

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        if (path === '/admin/me' && server.problem) throw new real.ApiError(server.problem.code, server.problem.status);
        if (path === '/admin/me') return { id: 1, username: 'somying', display_name: 'สมหญิง ใจดี', role: server.role };
        if (path === '/admin/review/counts') return { plays: server.plays, names: server.names };
        throw new real.ApiError('NOT_FOUND', 404);
      }),
    },
  };
});

const { AdminShell, initials, useShellHead } = await import('./AdminShell');
const { tourSeen } = await import('@/components/GuideTour');
const { adminTourKey } = await import('./AdminTour');

const STEPS = [
  { target: 'here', title: 'จุดนี้', body: 'คำอธิบาย' },
  { target: 'help', title: 'ดูซ้ำได้ทุกเมื่อ', body: 'ทุกหน้ามีปุ่มนี้' },
];

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{loc.pathname + loc.search}</div>;
}

function view(element: ReactNode) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/admin" element={element} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const plain = (
  <AdminShell active="dashboard" title="ภาพรวมวันนี้">
    <p>เนื้อหา</p>
  </AdminShell>
);

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
beforeEach(() => {
  Object.assign(server, { role: 'admin', plays: 2, names: 1, problem: null });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('AdminShell menu', () => {
  it('has the same doors for staff and for the tester, without finance', async () => {
    for (const role of ['admin', 'staff']) {
      server.role = role;
      view(plain);
      const nav = await screen.findByRole('navigation', { name: 'เมนูหลังบ้าน' });
      const links = within(nav)
        .getAllByRole('link')
        .map((a) => a.getAttribute('href'));
      expect(links).toEqual([
        '/admin',
        '/admin/stats',
        '/admin/pins',
        '/admin/review',
        '/admin/feedback',
        '/admin/stations',
        '/admin/cards',
        '/admin/shops',
        '/admin/settings',
      ]);
      cleanup();
    }
  });

  it('groups the menu into daily work and game settings and marks the open page', async () => {
    view(plain);
    expect(await screen.findByText('งานประจำวัน')).toBeTruthy();
    expect(screen.getByText('ตั้งค่าเกม')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'ผู้เล่น' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'ร้านค้าและของรางวัล' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'ภาพรวม' }).getAttribute('aria-current')).toBe('page');
  });

  it('reads the number of things to review by itself and hides it at zero', async () => {
    view(plain);
    expect((await screen.findByLabelText('ค้าง 3 รายการ')).textContent).toBe('3');
    cleanup();
    Object.assign(server, { plays: 0, names: 0 });
    view(plain);
    await screen.findByText('เนื้อหา');
    await waitFor(() => expect(screen.queryByLabelText(/^ค้าง/)).toBeNull());
  });

  it('always shows the signed-in name next to a red sign-out button', async () => {
    view(plain);
    expect(await screen.findByRole('button', { name: 'ออกจากระบบ' })).toBeTruthy();
    expect(screen.getByText('สมหญิง ใจดี')).toBeTruthy();
  });

  it('no longer has a search box or a bell above every page', async () => {
    view(plain);
    await screen.findByText('เนื้อหา');
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('link', { name: /เรื่องที่ต้องตรวจ 3 รายการ/ })).toBeNull();
  });
});

describe('AdminShell session', () => {
  const form = (
    <AdminShell active="dashboard" title="ภาพรวมวันนี้">
      <input aria-label="ข้อความ" />
    </AdminShell>
  );
  const again = () =>
    act(async () => {
      await client.refetchQueries({ queryKey: ['staff', 'me'] });
      await new Promise((shown) => setTimeout(shown, 20));
    });

  it('keeps the page and the typed text when checking the account again fails', async () => {
    view(form);
    fireEvent.change(await screen.findByLabelText('ข้อความ'), { target: { value: 'พิมพ์ค้างไว้' } });
    server.problem = { code: 'OFFLINE', status: 0 };
    await again();
    expect((screen.getByLabelText('ข้อความ') as HTMLInputElement).value).toBe('พิมพ์ค้างไว้');
    expect(screen.queryByRole('button', { name: 'ลองโหลดอีกครั้ง' })).toBeNull();
  });

  it('shows the error with a retry when the account was never loaded', async () => {
    server.problem = { code: 'OFFLINE', status: 0 };
    view(form);
    expect(await screen.findByRole('button', { name: 'ลองโหลดอีกครั้ง' })).toBeTruthy();
  });

  it('sends staff to sign in when the account is signed out or closed', async () => {
    view(form);
    await screen.findByLabelText('ข้อความ');
    server.problem = { code: 'NO_SESSION', status: 401 };
    await again();
    expect((await screen.findByTestId('where')).textContent).toBe('/admin/login?next=%2Fadmin');
  });
});

describe('AdminShell header', () => {
  it('shows one page title, today and the time of the last update', async () => {
    view(
      <AdminShell active="dashboard" title="ภาพรวมวันนี้" updatedAt={Date.parse('2026-12-21T04:22:00Z')}>
        <p>เนื้อหา</p>
      </AdminShell>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'ภาพรวมวันนี้' })).toBeTruthy();
    expect(screen.getByText(/อัปเดต 11:22 น\./)).toBeTruthy();
    expect(document.title).toBe('ภาพรวมวันนี้ Botanic Card Quest');
  });

  it('goes back with a round button next to the title', async () => {
    view(
      <AdminShell active="stations" title="กล้วยไม้" back={{ to: '/admin/stations', label: 'กลับไปสถานีและเกม' }}>
        <p>เนื้อหา</p>
      </AdminShell>,
    );
    fireEvent.click(await screen.findByRole('link', { name: 'กลับไปสถานีและเกม' }));
    expect(screen.getByTestId('where').textContent).toBe('/admin/stations');
  });

  it('takes the title and the time from the page once its data is there', async () => {
    function Inner() {
      useShellHead({ title: 'สถานี 9 กล้วยไม้', updatedAt: Date.parse('2026-12-21T04:05:00Z') });
      return <p>เนื้อหา</p>;
    }
    view(
      <AdminShell active="stations" title="สถานีและเกม">
        <Inner />
      </AdminShell>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'สถานี 9 กล้วยไม้' })).toBeTruthy();
    expect(screen.getByText(/อัปเดต 11:05 น\./)).toBeTruthy();
    expect(document.title).toBe('สถานี 9 กล้วยไม้ Botanic Card Quest');
  });
});

describe('AdminShell guide', () => {
  const page = (body: ReactNode, autoTour = false) => (
    <AdminShell active="dashboard" title="ภาพรวมวันนี้" tour={STEPS} autoTour={autoTour}>
      {body}
    </AdminShell>
  );
  const help = () => screen.getByLabelText('พาดูวิธีใช้หน้านี้');

  it('offers help only when the page has something to point at, and keeps its place either way', async () => {
    view(page(<p>เนื้อหา</p>));
    await screen.findByText('เนื้อหา');
    expect(help().style.visibility).toBe('hidden');
    cleanup();
    view(page(<p data-tour="here">เนื้อหา</p>));
    await screen.findByText('เนื้อหา');
    await waitFor(() => expect(help().style.visibility).toBe('visible'));
    fireEvent.click(help());
    expect(await screen.findByRole('dialog', { name: 'จุดนี้' })).toBeTruthy();
    expect(screen.getByText('1 จาก 2')).toBeTruthy();
  });

  it('opens by itself the first time only, for each person', async () => {
    const { unmount } = view(page(<p data-tour="here">เนื้อหา</p>, true));
    expect(await screen.findByRole('dialog', { name: 'จุดนี้' })).toBeTruthy();
    expect(tourSeen(adminTourKey(1))).toBe(true);
    expect(tourSeen(adminTourKey(2))).toBe(false);
    unmount();
    view(page(<p data-tour="here">เนื้อหา</p>, true));
    await screen.findByText('เนื้อหา');
    await waitFor(() => expect(help().style.visibility).toBe('visible'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('waits for the page to finish loading before it opens by itself', async () => {
    const { container } = view(
      page(
        <p data-tour="here">
          <span className="bcq-skeleton" />
          เนื้อหา
        </p>,
        true,
      ),
    );
    await screen.findByText('เนื้อหา');
    await waitFor(() => expect(help().style.visibility).toBe('visible'));
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => container.querySelector('.bcq-skeleton')?.remove());
    expect(await screen.findByRole('dialog', { name: 'จุดนี้' })).toBeTruthy();
  });

  it('never opens by itself on a page that did not ask for it', async () => {
    view(page(<p data-tour="here">เนื้อหา</p>));
    await waitFor(() => expect(help().style.visibility).toBe('visible'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('initials', () => {
  it('takes the first consonant of each Thai word, skipping a leading vowel', () => {
    expect(initials('สมหญิง ใจดี')).toBe('สจ');
    expect(initials('ไพลิน')).toBe('พล');
    expect(initials('Gong')).toBe('Go');
  });
});
