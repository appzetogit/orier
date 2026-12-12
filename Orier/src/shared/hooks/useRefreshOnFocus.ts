import { useCallback, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';

/** Tab screens stay mounted, so refetch when the user comes back to one (not on the first focus). */
export function useRefreshOnFocus(refetch: () => unknown) {
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) first.current = false;
      else refetch();
    }, [refetch]),
  );
}
