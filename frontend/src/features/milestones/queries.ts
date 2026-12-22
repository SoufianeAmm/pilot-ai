import { useQuery } from '@tanstack/react-query'
import { milestoneApi } from './milestoneApi'

export const milestoneKeys = {
  all: (orgId: string, projectId: string) => ['orgs', orgId, 'projects', projectId, 'milestones'] as const,
}

export function useMilestones(orgId: string, projectId: string) {
  return useQuery({
    queryKey: milestoneKeys.all(orgId, projectId),
    queryFn: ({ signal }) => milestoneApi.list(orgId, projectId, signal),
  })
}
