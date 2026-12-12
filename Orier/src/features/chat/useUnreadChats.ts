import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@services/api';
import { useSocketEvent } from '@services/socket';

/** Unread chats for the tab badge; any DM activity refreshes it and the chat lists. */
export function useUnreadChats() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['unreadChats'], queryFn: api.unreadChats, staleTime: 60_000 });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['unreadChats'] });
    qc.invalidateQueries({ queryKey: ['conversations'] });
  };
  useSocketEvent('dm.message', refresh);
  useSocketEvent('dm.accepted', refresh);
  return data?.count ?? 0;
}
