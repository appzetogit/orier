import { useQuery } from '@tanstack/react-query';
import { api } from '@services/api';

/** App-wide pickers and limits from the admin panel (topics, cities, room limits, legal versions). */
export const useConfig = () => useQuery({ queryKey: ['config'], queryFn: api.config, staleTime: 5 * 60_000 });
