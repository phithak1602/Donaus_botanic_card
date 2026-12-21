import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CurrentRunResponse, Me } from '@bcq/shared';
import { ApiError } from '@/api/client';
import texts from '@/i18n/extra/rename.json';

let me: Me;
let run: CurrentRunResponse['run'];
const post = vi.fn(async (_path: string, _body?: unknown): Promise<unknown> => ({ ok: true }));
const patch = vi.fn(async (_path: string, _body?: unknown): Promise<unknown> => null);

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  const get = async (path: string): Promise<unknown> => {
    if (path === '/me') return me;
    if (path === '/me/run/current') return { run, gp_balance: 0 };
    throw new real.ApiError('NOT_FOUND', 404);
  };
  return {
    ...real,
    api: {
      ...real.api,
      get,
      post: (path: string, body?: unknown) => post(path, body),
      patch: (path: string, body?: unknown) => patch(path, body),
    },
  };
});
vi.mock('@/pages/player/MapScreen/MapTour', () => ({
  default: ({ ready }: { ready: boolean }) => <p>{ready ? 'tour may start' : 'tour waits'}</p>,
}));
vi.mock('@/pages/player/MapScreen/PreloadPopup', () => ({
  PreloadPopup: ({ onClose }: { onClose: () => void }) => <button onClick={onClose}>download finished</button>,
}));
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  },
);

const { default: RenameNotice } = await import('./RenameNotice');
const { default: Main } = await import('@/pages/player/Main');
const { default: MapScreen } = await import('@/pages/player/MapScreen');

const account = (over: Partial<Me> = {}): Me => ({
  id: 7,
  nickname: 'พิกุลเริงลม 38',
  age_group: 'adult',
  locale: 'th',
  prefs: {},
  phone_masked: '08x-xxx-1234',
  gp_balance: 0,
  has_pin: true,
  rename_notice: true,
  ...over,
});

function show(page: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{page}</MemoryRouter>
    </QueryClientProvider>,
  );
  return qc;
}

const button = (name: string) => screen.getByRole('button', { name });
const notice = () => screen.findByRole('dialog', { name: 'rename_title' });
const gone = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

async function chooseOwn(name: string) {
  await notice();
  fireEvent.click(button('rename_choose'));
  fireEvent.change(screen.getByLabelText('profile_game_name'), { target: { value: name } });
  fireEvent.click(button('rename_save'));
}

beforeEach(() => {
  me = account();
  run = null;
  localStorage.clear();
  post.mockReset().mockResolvedValue({ ok: true });
  patch.mockReset();
});
afterEach(cleanup);

describe('Notice that staff changed the nickname', () => {
  it('shows the new name', async () => {
    show(<RenameNotice />);
    expect((await notice()).textContent).toContain('พิกุลเริงลม 38');
  });

  it('is not shown to a player whose name was not changed, or to a visitor', async () => {
    me = account({ rename_notice: false });
    const qc = show(<RenameNotice />);
    await waitFor(() => expect(qc.getQueryData(['me'])).toBeTruthy());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeping the name closes it at once and tells the server', async () => {
    show(<RenameNotice />);
    await notice();
    fireEvent.click(button('rename_keep'));
    await gone();
    expect(post).toHaveBeenCalledWith('/me/rename-notice/ack', undefined);
    expect(patch).not.toHaveBeenCalled();
  });

  it('keeping the name works without a connection', async () => {
    post.mockRejectedValue(new ApiError('NETWORK', 0));
    show(<RenameNotice />);
    await notice();
    fireEvent.click(button('rename_keep'));
    await gone();
  });

  it('a name of their own is saved and closes the notice', async () => {
    patch.mockResolvedValue(account({ nickname: 'มะลิวัลย์', rename_notice: false }));
    const qc = show(<RenameNotice />);
    await chooseOwn('  มะลิวัลย์ ');
    await gone();
    expect(patch).toHaveBeenCalledWith('/me', { nickname: 'มะลิวัลย์' });
    expect(post).not.toHaveBeenCalled();
    expect(qc.getQueryData<Me>(['me'])?.nickname).toBe('มะลิวัลย์');
  });

  it('an empty name is explained under the field and nothing is sent', async () => {
    show(<RenameNotice />);
    await chooseOwn('   ');
    expect(screen.getByRole('alert').textContent).toBe('purchase_err_nickname_empty');
    expect(patch).not.toHaveBeenCalled();
  });

  it('a refused name is explained and the typed name stays', async () => {
    patch.mockRejectedValue(new ApiError('NICKNAME_NOT_ALLOWED', 400));
    show(<RenameNotice />);
    await chooseOwn('ชื่อที่ไม่ผ่าน');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('purchase_err_nickname_bad'));
    expect(screen.getByLabelText<HTMLInputElement>('profile_game_name').value).toBe('ชื่อที่ไม่ผ่าน');
  });

  it('a lost connection while saving is explained, and the player can still go on with the given name', async () => {
    patch.mockRejectedValue(new ApiError('NETWORK', 0));
    show(<RenameNotice />);
    await chooseOwn('มะลิวัลย์');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('profile_name_failed'));
    fireEvent.click(button('common_close'));
    await gone();
    expect(post).toHaveBeenCalledWith('/me/rename-notice/ack', undefined);
  });

  it('saving the given name unchanged keeps it, even when it is longer than a typed name may be', async () => {
    const long = 'ลีลาวดีใบใหญ่กลางสายฝน 38';
    me = account({ nickname: long });
    show(<RenameNotice />);
    await chooseOwn(long);
    await gone();
    expect(post).toHaveBeenCalledWith('/me/rename-notice/ack', undefined);
    expect(patch).not.toHaveBeenCalled();
  });

  it('is written in Thai, English and Chinese', () => {
    for (const row of Object.values(texts)) {
      expect(row).toHaveLength(3);
      expect(row.every((text) => text.trim() !== '')).toBe(true);
    }
  });
});

describe('Where the notice appears', () => {
  it('on the first page of the game', async () => {
    show(<Main />);
    await notice();
  });

  it('on the map only after the download popup, and the map tour waits for it', async () => {
    run = {
      id: 5,
      mode: 'medium',
      status: 'active',
      play_date: '2026-12-21',
      valid_until: '2026-12-21T10:30:00Z',
      run_score: 0,
      group_id: null,
      stations_done: 0,
      stations_total: 10,
      stations: [],
    };
    show(<MapScreen />);
    await screen.findByText('tour waits');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(await screen.findByText('download finished'));
    await notice();
    expect(screen.getByText('tour waits')).toBeTruthy();
    fireEvent.click(button('rename_keep'));
    await gone();
    expect(screen.getByText('tour may start')).toBeTruthy();
  });
});
