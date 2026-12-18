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
  return <p data-testid="where">{l.pathname}</p>;
}

function Scan({ chosen }: { chosen: number | null }) {
  const { submit, status, wrong } = useScanSubmit(chosen);
  return (
    <>
      <button type="button" onClick={() => submit(QR_STATION_2)}>
        scan
      </button>
      <p data-testid="status">{status + (wrong ? ` ${wrong.scanned}/${wrong.chosen}` : '')}</p>
    </>
  );
}

async function scanStation2(chosen: number | null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
  qc.setQueryData(['settings', 'public'], {
    play_zone: { enabled: false, south: 18.886315, west: 98.8611, north: 18.888385, east: 98.86285, margin_m: 30 },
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
}

beforeEach(() => post.mockClear());
afterEach(cleanup);

describe('scanning the QR of a different station than the one chosen on the map', () => {
  it('stays on the scanner, says it is the wrong station, and checks in nowhere', async () => {
    await scanStation2(1);
    expect(screen.getByTestId('status').textContent).toBe('wrong 2/1');
    expect(screen.queryByTestId('where')).toBeNull();
    expect(post).not.toHaveBeenCalled();
  });

  it('scanning the chosen station checks in and opens it', async () => {
    await scanStation2(2);
    expect(screen.getByTestId('where').textContent).toBe('/station/2');
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('scanning without a chosen station checks in and opens it', async () => {
    await scanStation2(null);
    expect(screen.getByTestId('where').textContent).toBe('/station/2');
    expect(post).toHaveBeenCalledTimes(1);
  });
});
