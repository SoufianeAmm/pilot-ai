import { apiGet, apiPatch, apiPost } from '../../api/client'

export type MilestoneStatus = 'OPEN' | 'COMPLETED'

export interface Milestone {
  id: string
  projectId: string
  number: number
  name: string
  dueDate: string | null
  status: MilestoneStatus
  createdAt: string
  version: number
}

const base = (orgId: string, projectId: string) => `/orgs/${orgId}/projects/${projectId}`

export const milestoneApi = {
  list: (orgId: string, projectId: string, signal?: AbortSignal) =>
    apiGet<Milestone[]>(`${base(orgId, projectId)}/milestones`, signal),

  create: (orgId: string, projectId: string, input: { name: string; dueDate?: string }) =>
    apiPost<Milestone>(`${base(orgId, projectId)}/milestones`, input),

  update: (
    orgId: string,
    projectId: string,
    milestoneId: string,
    changes: { name?: string; dueDate?: string; version: number },
  ) => apiPatch<Milestone>(`${base(orgId, projectId)}/milestones/${milestoneId}`, changes),

  complete: (orgId: string, projectId: string, milestoneId: string, version: number) =>
    apiPost<Milestone>(`${base(orgId, projectId)}/milestones/${milestoneId}/complete`, { version }),

  reopen: (orgId: string, projectId: string, milestoneId: string, version: number) =>
    apiPost<Milestone>(`${base(orgId, projectId)}/milestones/${milestoneId}/reopen`, { version }),
}
