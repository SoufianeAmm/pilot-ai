import { useInfiniteQuery } from '@tanstack/react-query'
import { ACTIVITY_PAGE_LIMIT, activityApi } from './activityApi'

export const activityKeys = {
  all: (orgId: string, projectId: string) => ['orgs', orgId, 'projects', projectId, 'activity'] as const,
}

/** Cursor-paginated feed: every page keeps the previous ones, so "load older" just appends. */
export function useActivity(orgId: string, projectId: string) {
  return useInfiniteQuery({
    queryKey: activityKeys.all(orgId, projectId),
    queryFn: ({ signal, pageParam }) => activityApi.feed(orgId, projectId, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => {
      if (lastPage.length === 0 || lastPage.length < ACTIVITY_PAGE_LIMIT) {
        return undefined
      }
      // A full page: continue from the oldest row it contains.
      return lastPage[lastPage.length - 1].createdAt
    },
  })
}
