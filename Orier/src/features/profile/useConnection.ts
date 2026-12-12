import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, type Connection } from '@services/api';
import { useSocketEvent } from '@services/socket';
import { showError } from '@components/DialogHost';

/** Connect / withdraw / accept / decline with someone; stays in sync when they answer (socket). */
export function useConnection(userId: string, initial: Connection) {
  const qc = useQueryClient();
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => setState(initial), [initial]);
  // Counts, suggestions and the notification row all depend on it
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['profile', userId] });
    qc.invalidateQueries({ queryKey: ['notifications'] });
    qc.invalidateQueries({ queryKey: ['me'] });
  };
  useSocketEvent<{ userId: string; connection: Connection }>('connection.updated', d => {
    if (d.userId !== userId) return;
    setState(d.connection);
    refresh();
  });

  const run = async (fn: () => Promise<{ connection: Connection }>) => {
    setBusy(true);
    try {
      setState((await fn()).connection);
      refresh();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };

  return {
    state,
    busy,
    connect: () => run(() => api.connect(userId)),
    withdraw: () => run(() => api.disconnect(userId)),
    accept: () => run(() => api.acceptConnection(userId)),
    decline: () => run(() => api.declineConnection(userId)),
  };
}
