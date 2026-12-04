import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../features/auth/auth-context';
import { subjectKey } from '../features/auth/access-policy';
import { assistantApi } from './assistant.api';
import { config } from '../lib/config';

function useScope() {
  const { user } = useAuth();
  return user ? subjectKey(user) : 'anonymous';
}
export function useAssistantHistory(conversationId?: string, enabled = true) {
  const scope = useScope();
  return useQuery({
    queryKey: ['assistant', scope, 'history', conversationId ?? 'all'],
    queryFn: () => assistantApi.history(conversationId),
    enabled,
    staleTime: 0,
  });
}
export function useAssistantAnswer(id: string) {
  const scope = useScope();
  return useQuery({
    queryKey: ['assistant', scope, 'answer', id],
    queryFn: () => assistantApi.answer(id),
    staleTime: 0,
  });
}
export function useAskAssistant() {
  const scope = useScope();
  const client = useQueryClient();
  return useMutation({
    mutationFn: assistantApi.ask,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['assistant', scope] });
    },
  });
}
export function useAssistantConversations() {
  const scope = useScope();
  const client = useQueryClient();
  const list = useQuery({
    queryKey: ['assistant', scope, 'conversations'],
    queryFn: assistantApi.conversations,
    enabled: !config.demo,
  });
  const create = useMutation({
    mutationFn: assistantApi.createConversation,
    onSuccess: () => client.invalidateQueries({ queryKey: ['assistant', scope] }),
  });
  return { list, create };
}
