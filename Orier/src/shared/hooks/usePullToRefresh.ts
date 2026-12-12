import { useCallback, useState } from 'react';

/**
 * Spinner only while the person's own pull is loading. (`isRefetching` also flips on for
 * background refetches — tab focus, polling, socket events — which flashed the spinner.)
 */
export function usePullToRefresh(refetch: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    refetch().finally(() => setRefreshing(false));
  }, [refetch]);
  return { refreshing, onRefresh };
}
