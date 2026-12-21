import { useQuery } from '@tanstack/react-query'
import { analyticsApi } from './analyticsApi'

export const analyticsKeys = {
  all: (orgId: string, projectId: string) => ['orgs', orgId, 'projects', projectId, 'analytics'] as const,
  summary: (orgId: string, projectId: string) => [...analyticsKeys.all(orgId, projectId), 'summary'] as const,
  workload: (orgId: string, projectId: string) => [...analyticsKeys.all(orgId, projectId), 'workload'] as const,
  trend: (orgId: string, projectId: string) => [...analyticsKeys.all(orgId, projectId), 'trend'] as const,
}

export function useSummary(orgId: string, projectId: string) {
  return useQuery({
    queryKey: analyticsKeys.summary(orgId, projectId),
    queryFn: ({ signal }) => analyticsApi.summary(orgId, projectId, signal),
  })
}

export function useWorkload(orgId: string, projectId: string) {
  return useQuery({
    queryKey: analyticsKeys.workload(orgId, projectId),
    queryFn: ({ signal }) => analyticsApi.workload(orgId, projectId, signal),
  })
}

export function useTrend(orgId: string, projectId: string) {
  return useQuery({
    queryKey: analyticsKeys.trend(orgId, projectId),
    queryFn: ({ signal }) => analyticsApi.trend(orgId, projectId, signal),
  })
}
