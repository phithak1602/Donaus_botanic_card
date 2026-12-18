import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const post = vi.fn(async (_path: string, _body?: unknown): Promise<unknown> => ({
  kind: 'station',
  station_id: 2,
  token: 't',
  expires_at: '',
  plays_left: 3,
  gp_awarded: 20,
}));

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        throw new Error(`unexpected GET ${path}`);
      }),
      post: (path: string, body?: unknown) => post(path, body),
    },
  };
});

const { useScanSubmit } = await import('./useScanSubmit');

const QR_STATION_2 = 'BCQ:S:2:abcdefghijklmnop';

function Where() {
  const l = useLocation();
  return (
    <p data-testid="where">
      {l.pathname + ' ' + JSON.stringify((l.state as { chosen_station?: number } | null)?.chosen_station ?? null)}
    </p>
  );
}

function Scan({ chosen }: { chosen: number | null }) {
  const { submit } = useScanSubmit(chosen);
  return (
    <button type="button" onClick={() => submit(QR_STATION_2)}>
      scan
    </button>
  );
}

async function scanStation2(chosen: number | null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
  qc.setQueryData(['settings', 'public'], {
    play_zone: { enabled: false, south: 18.886315, west: 98.8611, north: 18.888385, east: 98.86285, margin_m: 50 },
    checkin_token_minutes: 30,
  });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/scan']}>
        <Routes>
          <Route path="/scan" element={<Scan chosen={chosen} />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'scan' }));
  });
  return screen.getByTestId('where').textContent;
}

beforeEach(() => post.mockClear());
afterEach(cleanup);

describe('scanning the sign of a different station than the one chosen on the map', () => {
  it('opens the scanned station and tells it which station had been chosen', async () => {
    expect(await scanStation2(1)).toBe('/station/2 1');
  });

  it('scanning the chosen station passes no other station', async () => {
    expect(await scanStation2(2)).toBe('/station/2 null');
  });

  it('scanning without a chosen station passes no other station', async () => {
    expect(await scanStation2(null)).toBe('/station/2 null');
  });
});
