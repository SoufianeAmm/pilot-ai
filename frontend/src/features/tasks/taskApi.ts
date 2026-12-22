import { apiDelete, apiGet, apiPatch, apiPost } from '../../api/client'
import type { Page } from '../orgs/orgApi'
import type { ProjectMember } from '../projects/projectApi'

export type { ProjectMember }

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE' | 'CANCELLED'
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'

export interface Task {
  id: string
  projectId: string
  number: number
  key: string
  title: string
  description: string | null
  status: TaskStatus
  priority: TaskPriority
  assigneeId: string | null
  reporterId: string
  milestoneId: string | null
  dueDate: string | null
  estimatePoints: number | null
  startedAt: string | null
  completedAt: string | null
  blocked: boolean
  overdue: boolean
  createdAt: string
  updatedAt: string
  version: number
}

export interface TaskComment {
  id: string
  taskId: string
  authorId: string
  authorName: string
  body: string
  editedAt: string | null
  createdAt: string
  updatedAt: string
  version: number
}

export interface TaskFilters {
  status?: TaskStatus
  assigneeId?: string
  milestoneId?: string
}

export const TASKS_PAGE_SIZE = 50
export const MAX_COMMENT_LENGTH = 5000
export const MAX_TASK_TITLE_LENGTH = 200

function base(orgId: string, projectId: string): string {
  return `/orgs/${orgId}/projects/${projectId}`
}

function listQuery(filters: TaskFilters, page: number): string {
  const params = new URLSearchParams({ page: String(page), size: String(TASKS_PAGE_SIZE) })
  if (filters.status) {
    params.set('status', filters.status)
  }
  if (filters.assigneeId) {
    params.set('assignee', filters.assigneeId)
  }
  if (filters.milestoneId) {
    params.set('milestone', filters.milestoneId)
  }
  return `?${params.toString()}`
}

export const taskApi = {
  list: (orgId: string, projectId: string, filters: TaskFilters, page: number, signal?: AbortSignal) =>
    apiGet<Page<Task>>(`${base(orgId, projectId)}/tasks${listQuery(filters, page)}`, signal),

  get: (orgId: string, projectId: string, taskId: string, signal?: AbortSignal) =>
    apiGet<Task>(`${base(orgId, projectId)}/tasks/${taskId}`, signal),

  create: (
    orgId: string,
    projectId: string,
    input: {
      title: string
      description?: string
      priority?: TaskPriority
      assigneeId?: string
      milestoneId?: string
      dueDate?: string
      estimatePoints?: number
    },
  ) => apiPost<Task>(`${base(orgId, projectId)}/tasks`, input),

  update: (
    orgId: string,
    projectId: string,
    taskId: string,
    changes: {
      title?: string
      description?: string
      priority?: TaskPriority
      assigneeId?: string
      milestoneId?: string
      dueDate?: string
      estimatePoints?: number
      clearAssignee?: boolean
      clearMilestone?: boolean
      clearDueDate?: boolean
      version: number
    },
  ) => apiPatch<Task>(`${base(orgId, projectId)}/tasks/${taskId}`, changes),

  changeStatus: (orgId: string, projectId: string, taskId: string, status: TaskStatus, version: number) =>
    apiPost<Task>(`${base(orgId, projectId)}/tasks/${taskId}/status`, { status, version }),

  remove: (orgId: string, projectId: string, taskId: string) =>
    apiDelete(`${base(orgId, projectId)}/tasks/${taskId}`),

  comments: (orgId: string, projectId: string, taskId: string, signal?: AbortSignal) =>
    apiGet<TaskComment[]>(`${base(orgId, projectId)}/tasks/${taskId}/comments`, signal),

  addComment: (orgId: string, projectId: string, taskId: string, body: string) =>
    apiPost<TaskComment>(`${base(orgId, projectId)}/tasks/${taskId}/comments`, { body }),

  editComment: (orgId: string, projectId: string, taskId: string, commentId: string, body: string, version: number) =>
    apiPatch<TaskComment>(`${base(orgId, projectId)}/tasks/${taskId}/comments/${commentId}`, { body, version }),

  deleteComment: (orgId: string, projectId: string, taskId: string, commentId: string) =>
    apiDelete(`${base(orgId, projectId)}/tasks/${taskId}/comments/${commentId}`),
}
