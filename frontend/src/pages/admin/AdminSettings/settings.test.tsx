import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  const { resolveFixture } = await import('@/api/fixtures');
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        const answer = await resolveFixture('GET', path);
        if (!staffView) return answer;
        if (path === '/admin/me') return { ...(answer as object), role: 'staff' };
        if (path === '/admin/settings') {
          const all = answer as { values: Record<string, unknown>; meta: { key: string }[] };
          return {
            values: Object.fromEntries(Object.entries(all.values).filter(([k]) => STAFF_KEYS.includes(k))),
            meta: all.meta.filter((m) => STAFF_KEYS.includes(m.key)),
          };
        }
        return answer;
      }),
    },
  };
});

let staffView = false;
const STAFF_KEYS = ['languages', 'legal_docs', 'receipt', 'rank_prizes', 'admin'];

const { default: AdminSettings } = await import('./index');
const { NumField } = await import('./fields');

afterEach(() => {
  cleanup();
  staffView = false;
});

function openPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/admin/settings']}>
        <AdminSettings />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('settings page header', () => {
  it('says changes apply right after publishing, with no ticket-buying wording', async () => {
    openPage();
    const subtitle = await screen.findByText(/^แก้แล้วกดเผยแพร่/);
    expect(subtitle.textContent).toBe('แก้แล้วกดเผยแพร่ มีผลทันที ผลเล่นและแต้มที่ได้ไปแล้วไม่เปลี่ยน');
    expect(subtitle.textContent).not.toContain('ซื้อ');
  });
});

describe('settings page for staff', () => {
  it('opens and shows only what staff may change', async () => {
    staffView = true;
    openPage();
    expect(await screen.findByLabelText('เตือนกล้องมีปัญหา เมื่อใช้เกมสำรองเกิน (%)')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'ภาษา' })).toBeTruthy();
    for (const hidden of ['ราคาต่อคน (บาท)', 'แต้ม GP และส่วนลด', 'ที่มาของ GP', 'ตาราง ATK ตามโหมดและขั้น'])
      expect(screen.queryByRole('region', { name: hidden })).toBeNull();
    for (const hidden of ['ปรับ GP ด้วยมือได้ครั้งละไม่เกิน (GP)', 'แลกส่วนลดทีละ (GP)', 'QR PromptPay หมดอายุ (นาที)'])
      expect(screen.queryByLabelText(hidden)).toBeNull();
  });

  it('still shows every card to the tester', async () => {
    openPage();
    await screen.findByLabelText('ปรับ GP ด้วยมือได้ครั้งละไม่เกิน (GP)');
    for (const shown of ['ราคาต่อคน (บาท)', 'แต้ม GP และส่วนลด', 'ที่มาของ GP', 'ตาราง ATK ตามโหมดและขั้น'])
      expect(screen.getByRole('region', { name: shown })).toBeTruthy();
  });
});

describe('number field', () => {
  it('stays neutral until the person leaves it, then marks an empty required value', () => {
    render(<NumField label="GP" value={NaN} onChange={() => undefined} />);
    const input = screen.getByLabelText('GP');
    expect(input.getAttribute('aria-invalid')).toBeNull();
    fireEvent.blur(input);
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });
});
