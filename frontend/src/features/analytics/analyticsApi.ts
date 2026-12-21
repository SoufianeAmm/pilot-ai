import { apiGet, apiPost } from '../../api/client'

export type HealthBand = 'GREEN' | 'AMBER' | 'RED'
export type FactorName = 'overdue' | 'blocked' | 'scheduleSlip' | 'overload'

export interface HealthFactor {
  name: FactorName
  /** Share of the problem, from 0 to 1. */
  ratio: number
  weight: number
  /** Points removed from 100. */
  penalty: number
}

export interface Summary {
  source: string
  projectId: string
  asOf: string
  tasks: { total: number; done: number; open: number; overdue: number; blocked: number; completionRatio: number }
  milestones: { open: number; overdue: number; upcoming: { id: string; name: string; dueDate: string }[] }
  health: { score: number; band: HealthBand; factors: HealthFactor[] }
}

export interface MemberLoad {
  userId: string
  displayName: string
  openTasks: number
  openEstimatePoints: number
  overdueTasks: number
  weeklyCapacityPoints: number
  overloaded: boolean
}

export interface Workload {
  source: string
  projectId: string
  asOf: string
  members: MemberLoad[]
  unassignedOpenTasks: number
}

export interface SnapshotPoint {
  date: string
  totalTasks: number
  doneTasks: number
  overdueTasks: number
  blockedTasks: number
  healthScore: number
}

export interface Trend {
  source: string
  projectId: string
  days: number
  points: SnapshotPoint[]
}

export const TREND_DAYS = 30

function base(orgId: string, projectId: string): string {
  return `/orgs/${orgId}/projects/${projectId}/analytics`
}

export const analyticsApi = {
  summary: (orgId: string, projectId: string, signal?: AbortSignal) =>
    apiGet<Summary>(`${base(orgId, projectId)}/summary`, signal),
  workload: (orgId: string, projectId: string, signal?: AbortSignal) =>
    apiGet<Workload>(`${base(orgId, projectId)}/workload`, signal),
  trend: (orgId: string, projectId: string, signal?: AbortSignal) =>
    apiGet<Trend>(`${base(orgId, projectId)}/trend?days=${TREND_DAYS}`, signal),
  takeSnapshot: (orgId: string, projectId: string) =>
    apiPost<SnapshotPoint>(`${base(orgId, projectId)}/snapshots`),
}
