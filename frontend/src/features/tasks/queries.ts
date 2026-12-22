import { useQuery } from '@tanstack/react-query'
import { projectApi } from '../projects/projectApi'
import { taskApi, type TaskFilters } from './taskApi'

export const taskKeys = {
  all: (orgId: string, projectId: string) => ['orgs', orgId, 'projects', projectId, 'tasks'] as const,
  list: (orgId: string, projectId: string, filters: TaskFilters, page: number) =>
    [...taskKeys.all(orgId, projectId), 'list', filters, page] as const,
  detail: (orgId: string, projectId: string, taskId: string) =>
    [...taskKeys.all(orgId, projectId), taskId, 'detail'] as const,
  comments: (orgId: string, projectId: string, taskId: string) =>
    [...taskKeys.all(orgId, projectId), taskId, 'comments'] as const,
  members: (orgId: string, projectId: string) =>
    ['orgs', orgId, 'projects', projectId, 'members'] as const,
}

export function useTasks(orgId: string, projectId: string, filters: TaskFilters, page: number) {
  return useQuery({
    queryKey: taskKeys.list(orgId, projectId, filters, page),
    queryFn: ({ signal }) => taskApi.list(orgId, projectId, filters, page, signal),
    placeholderData: (previous) => previous,
  })
}

/** The project members: assignee choices and the signed-in user's project role. */
export function useProjectMembers(orgId: string, projectId: string) {
  return useQuery({
    queryKey: taskKeys.members(orgId, projectId),
    queryFn: ({ signal }) => projectApi.members(orgId, projectId, signal),
  })
}

/** The comments of one task, loaded only while a task is open. */
export function useComments(orgId: string, projectId: string, taskId: string | null) {
  return useQuery({
    queryKey: taskKeys.comments(orgId, projectId, taskId ?? 'none'),
    queryFn: ({ signal }) => taskApi.comments(orgId, projectId, taskId ?? '', signal),
    enabled: taskId !== null,
  })
}

/** One task by id, for links that open it directly (e.g. an AI analyst source). */
export function useTask(orgId: string, projectId: string, taskId: string | null) {
  return useQuery({
    queryKey: taskKeys.detail(orgId, projectId, taskId ?? ''),
    queryFn: ({ signal }) => taskApi.get(orgId, projectId, taskId ?? '', signal),
    enabled: Boolean(taskId),
    retry: false,
  })
}
