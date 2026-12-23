import { apiGet, apiPost } from '../../api/client'
import type { Page } from '../orgs/orgApi'

export type ProjectStatus = 'PLANNED' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'ARCHIVED'
export type ProjectMemberRole = 'MANAGER' | 'CONTRIBUTOR' | 'VIEWER'

export interface ProjectMember {
  userId: string
  displayName: string
  email: string
  role: ProjectMemberRole
  weeklyCapacityPoints: number
  joinedAt: string
  version: number
}

export interface Project {
  id: string
  orgId: string
  key: string
  name: string
  description: string | null
  status: ProjectStatus
  startDate: string | null
  targetDate: string | null
  createdAt: string
  updatedAt: string
  version: number
}

export interface CreateProjectInput {
  key: string
  name: string
  description?: string
  startDate?: string
  targetDate?: string
}

export const PROJECTS_PAGE_SIZE = 50

export const projectApi = {
  list: (orgId: string, signal?: AbortSignal) =>
    apiGet<Page<Project>>(`/orgs/${orgId}/projects?page=0&size=${PROJECTS_PAGE_SIZE}`, signal),

  create: (orgId: string, input: CreateProjectInput) => apiPost<Project>(`/orgs/${orgId}/projects`, input),

  get: (orgId: string, projectId: string, signal?: AbortSignal) =>
    apiGet<Project>(`/orgs/${orgId}/projects/${projectId}`, signal),

  members: (orgId: string, projectId: string, signal?: AbortSignal) =>
    apiGet<ProjectMember[]>(`/orgs/${orgId}/projects/${projectId}/members`, signal),
}
