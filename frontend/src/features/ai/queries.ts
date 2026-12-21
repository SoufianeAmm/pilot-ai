import { useQuery } from '@tanstack/react-query'
import { aiApi } from './aiApi'

export const aiKeys = {
  conversations: (orgId: string, projectId: string) => ['orgs', orgId, 'projects', projectId, 'ai'] as const,
  messages: (orgId: string, projectId: string, conversationId: string) =>
    [...aiKeys.conversations(orgId, projectId), conversationId, 'messages'] as const,
}

export function useConversations(orgId: string, projectId: string) {
  return useQuery({
    queryKey: aiKeys.conversations(orgId, projectId),
    queryFn: ({ signal }) => aiApi.conversations(orgId, projectId, signal),
  })
}

export function useMessages(orgId: string, projectId: string, conversationId: string | null) {
  return useQuery({
    queryKey: aiKeys.messages(orgId, projectId, conversationId ?? 'none'),
    queryFn: ({ signal }) => aiApi.messages(orgId, projectId, conversationId!, signal),
    enabled: conversationId !== null,
  })
}
