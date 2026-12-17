import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  const { resolveFixture } = await import('@/api/fixtures/index');
  return { ...real, api: { ...real.api, get: (path: string) => resolveFixture('GET', path) } };
});

const { default: Rewards } = await import('./index');

afterEach(cleanup);

const NAME = 'วอลเปเปอร์/สติกเกอร์การ์ด (ดิจิทัล)';

function boxesOf(el: Element) {
  return [...el.querySelectorAll('span')].filter((s) => s.style.display === 'inline-block').map((s) => s.textContent);
}

describe('reward names', () => {
  it('break between phrases, never inside สติกเกอร์, in the list and in the sheet', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/rewards']}>
          <Routes>
            <Route path="/rewards" element={<Rewards />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const tiles = await screen.findAllByTestId('reward-tile');
    const tile = tiles.find((t) => t.getAttribute('title') === NAME);
    expect(tile).toBeTruthy();
    expect(boxesOf(tile!)).toEqual(['วอลเปเปอร์/', 'สติกเกอร์การ์ด', '(ดิจิทัล)']);

    fireEvent.click(tile!);
    const heading = await waitFor(() => {
      const h = document.getElementById('reward-sheet-name');
      if (!h) throw new Error('sheet not open');
      return h;
    });
    expect(heading.textContent).toBe(NAME);
    expect(boxesOf(heading)).toEqual(['วอลเปเปอร์/', 'สติกเกอร์การ์ด', '(ดิจิทัล)']);
  });
});
