import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError } from './apiClient';
import { infoDialog } from '../components/DialogHost';

// Maintenance mode / forced update: tell the person once instead of every screen showing its own error
let shown = false;
const onError = (err: unknown) => {
  if (shown || !(err instanceof ApiError) || (err.code !== 'maintenance' && err.code !== 'update_required')) return;
  shown = true;
  infoDialog({
    icon: err.code === 'maintenance' ? 'wrench-outline' : 'update',
    title: err.code === 'maintenance' ? 'Back soon' : 'Update Orier',
    message: err.message,
  }).finally(() => setTimeout(() => (shown = false), 30_000));
};

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: {
    queries: {
      // 4xx won't fix itself by retrying (404 profile, 403 blocked…); network blips and 5xx will
      retry: (count, err) => count < 2 && !(err instanceof ApiError && err.status && err.status < 500),
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
});
