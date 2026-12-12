import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@services/api';
import { useSocketEvent } from '@services/socket';

/** Unread notification count for the bell; a new notification over the socket refreshes it (and the list). */
export function useUnreadNotifications() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['notifications', 'unread'], queryFn: api.unreadNotifications, staleTime: 60_000 });
  useSocketEvent('notification', () => qc.invalidateQueries({ queryKey: ['notifications'] }));
  return data?.count ?? 0;
}
