import { apiGet } from '../../api/client'

export interface ActivityItem {
  id: string
  type: string
  actorId: string | null
  actorName: string | null
  taskId: string | null
  summary: string
  createdAt: string
}

export const ACTIVITY_PAGE_LIMIT = 30

export const activityApi = {
  /**
   * The project feed, newest first. `before` is the createdAt of the oldest row already
   * shown; pass it to fetch the next older page.
   */
  feed: (orgId: string, projectId: string, before: string | null, signal?: AbortSignal) => {
    const params = new URLSearchParams({ limit: String(ACTIVITY_PAGE_LIMIT) })
    if (before) {
      params.set('before', before)
    }
    return apiGet<ActivityItem[]>(`/orgs/${orgId}/projects/${projectId}/activity?${params.toString()}`, signal)
  },
}
