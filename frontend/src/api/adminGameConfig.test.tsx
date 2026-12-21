import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { defaultGameBlock } from '@bcq/shared';
import type { GameConfig } from '@bcq/shared';

const calls: { method: string; path: string; body?: unknown }[] = [];

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  const record = (method: string) => async (path: string, body?: unknown) => {
    calls.push({ method, path, body });
    return {};
  };
  return {
    ...real,
    api: { ...real.api, get: record('GET'), post: record('POST'), put: record('PUT'), del: record('DELETE') },
  };
});

const { ADMIN_GAME_CONFIG_KEY, usePublish, useSaveDraft, useGameConfigVersions } = await import('./adminGameConfig');

const block = defaultGameBlock('pitcher');
const config: GameConfig = {
  game: 'pitcher',
  fallback_game: null,
  difficulty: { pitcher: block.difficulty },
  step_rules: { pitcher: block.step_rule },
};

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const spy = vi.spyOn(qc, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { spy, wrapper };
}

describe('admin game config hooks', () => {
  it('publish refreshes the page of the station and the station table, which names the spare game', async () => {
    const { spy, wrapper } = setup();
    const { result } = renderHook(() => usePublish(), { wrapper });
    result.current.mutate({ target: 'station-3', body: { base_version_no: 2, revision: 3, effective: 'midnight' } });
    await waitFor(() => expect(spy).toHaveBeenCalled());
    const keys = spy.mock.calls.map((c) => c[0]?.queryKey);
    expect(keys).toContainEqual(['admin', 'stations']);
    expect(keys).toContainEqual([...ADMIN_GAME_CONFIG_KEY, 'station-3']);
    expect(calls.at(-1)).toMatchObject({
      method: 'POST',
      path: '/admin/game-config/station-3/publish',
      body: { base_version_no: 2, revision: 3, effective: 'midnight' },
    });
  });

  it('save draft sends revision', async () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => useSaveDraft(), { wrapper });
    result.current.mutate({ target: 'explorer', body: { config, revision: 4 } });
    await waitFor(() => expect(calls.at(-1)?.method).toBe('PUT'));
    expect(calls.at(-1)).toMatchObject({ path: '/admin/game-config/explorer/draft', body: { config, revision: 4 } });
  });

  it('versions query passes before', async () => {
    const { wrapper } = setup();
    renderHook(() => useGameConfigVersions('station-1', 7), { wrapper });
    await waitFor(() => expect(calls.at(-1)?.path).toBe('/admin/game-config/station-1/versions?before=7'));
  });
});
