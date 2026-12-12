import { QueryClient, onlineManager } from '@tanstack/react-query';
import { ApiError } from './api.js';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Academic content changes rarely; keeping it for a few minutes saves mobile data.
      staleTime: 5 * 60 * 1000,
      gcTime: 30 * 60 * 1000,
      refetchOnWindowFocus: false,
      // Asks even when the device is offline: the copy saved on it may answer.
      networkMode: 'offlineFirst',
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
        // Offline and nothing saved: say so now, instead of waiting for the connection to come back.
        if (error instanceof ApiError && error.status === 0 && !onlineManager.isOnline()) return false;
        return failureCount < 2;
      },
    },
    // Sending a form offline fails at once with a message, rather than waiting without saying why.
    mutations: { networkMode: 'always' },
  },
});
