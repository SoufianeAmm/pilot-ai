import { useQuery } from '@tanstack/react-query'
import { projectApi } from './projectApi'

export const projectKeys = {
  all: (orgId: string) => ['orgs', orgId, 'projects'] as const,
  detail: (orgId: string, projectId: string) => [...projectKeys.all(orgId), projectId] as const,
}

export function useProjects(orgId: string) {
  return useQuery({ queryKey: projectKeys.all(orgId), queryFn: ({ signal }) => projectApi.list(orgId, signal) })
}

export function useProject(orgId: string, projectId: string) {
  return useQuery({
    queryKey: projectKeys.detail(orgId, projectId),
    queryFn: ({ signal }) => projectApi.get(orgId, projectId, signal),
  })
}
