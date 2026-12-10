import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: (n, e: any) => n < 2 && e?.status !== 401 && e?.status !== 404 && e?.code !== 'OFFLINE', staleTime: 15_000, refetchOnWindowFocus: false },
  },
});
