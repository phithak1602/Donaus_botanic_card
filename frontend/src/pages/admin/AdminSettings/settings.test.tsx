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
      get: vi.fn(async (path: string) => resolveFixture('GET', path)),
    },
  };
});

const { default: AdminSettings } = await import('./index');
const { NumField } = await import('./fields');
const { markTourSeen } = await import('@/components/GuideTour');
const { adminTourKey } = await import('../_shared/AdminTour');

afterEach(cleanup);

describe('settings page header', () => {
  it('says changes apply right after publishing, with no ticket-buying wording', async () => {
    markTourSeen(adminTourKey(1));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/admin/settings']}>
          <AdminSettings />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const subtitle = await screen.findByText(/^แก้แล้วกดเผยแพร่/);
    expect(subtitle.textContent).toBe('แก้แล้วกดเผยแพร่ มีผลทันที ผลเล่นและแต้มที่ได้ไปแล้วไม่เปลี่ยน');
    expect(subtitle.textContent).not.toContain('ซื้อ');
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
