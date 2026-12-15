import { useEffect, useMemo } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { buildRoutes } from './routes';
import { UpdateBar } from './UpdateBar';
import { DemoRoot } from '@/demo';
import { OfflineSync } from '@/offline/OfflineSync';
import { useFixtures } from '@/api/client';
import { queryClient } from './queryClient';
import { HomeScreenHandoff } from './handoff';
import { installUiSounds } from './uiSound';
import { installNoLongPress } from './noLongPress';

export function App() {
  const router = useMemo(() => createBrowserRouter(buildRoutes()), []);
  useEffect(installUiSounds, []);
  useEffect(installNoLongPress, []);
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      {!useFixtures() && <OfflineSync />}
      <UpdateBar router={router} />
      <DemoRoot router={router} />
      <HomeScreenHandoff router={router} />
    </QueryClientProvider>
  );
}
