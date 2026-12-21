import { useQuery } from '@tanstack/react-query'
import { documentApi } from './documentApi'

export const documentKeys = {
  all: (orgId: string, projectId: string) => ['orgs', orgId, 'projects', projectId, 'documents'] as const,
  page: (orgId: string, projectId: string, page: number) => [...documentKeys.all(orgId, projectId), page] as const,
}

const POLL_MS = 3000

/** The documents of a project. It refreshes by itself while any document is still being processed. */
export function useDocuments(orgId: string, projectId: string, page: number) {
  return useQuery({
    queryKey: documentKeys.page(orgId, projectId, page),
    queryFn: ({ signal }) => documentApi.list(orgId, projectId, page, signal),
    placeholderData: (previous) => previous,
    refetchInterval: (query) =>
      query.state.data?.items.some((item) => item.status === 'PENDING' || item.status === 'PROCESSING')
        ? POLL_MS
        : false,
  })
}
