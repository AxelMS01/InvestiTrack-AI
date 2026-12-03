import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi } from './auth.api';
import { config } from '../lib/config';
import { subjectKey } from '../features/auth/access-policy';
import type { User } from '../types/user';

export const sessionKey = ['session'] as const;
export function useSession() {
  const client = useQueryClient();
  return useQuery({
    queryKey: sessionKey,
    queryFn: async () => {
      const user = await authApi.me();
      const previous = client.getQueryData<User | null>(sessionKey);
      if (!config.demo && previous && (!user || subjectKey(previous) !== subjectKey(user))) {
        const filters = {
          predicate: (query: { queryKey: readonly unknown[] }) => query.queryKey[0] !== 'session',
        };
        await client.cancelQueries(filters);
        client.removeQueries(filters);
        client.getMutationCache().clear();
      }
      return user;
    },
    retry: false,
    staleTime: 30_000,
    refetchInterval: config.demo ? false : 30_000,
  });
}
export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: authApi.logout,
    onSuccess: async () => {
      await client.cancelQueries();
      client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'session' });
      client.getMutationCache().clear();
      client.setQueryData(sessionKey, null);
    },
  });
}
