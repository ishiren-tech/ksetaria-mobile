import { useState } from 'react';

import { tapHaptic } from '@/lib/haptics';

/**
 * A RefreshControl's props for a list. The spinner pushes the list down, so it
 * shows only while a pull is loading, not every time the list reloads (as it
 * does after each save).
 */
export function usePullToRefresh(refetch: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  return {
    refreshing,
    onRefresh: () => {
      tapHaptic();
      setRefreshing(true);
      void refetch().finally(() => setRefreshing(false));
    },
  };
}
