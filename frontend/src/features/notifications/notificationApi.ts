import { apiGet, apiPost } from '../../api/client'
import type { Page } from '../orgs/orgApi'

/** The three event types the backend writes today (constrained by V30). New types fall back to their raw name. */
export type NotificationType = 'TASK_ASSIGNED' | 'TASK_COMMENT' | 'MEMBER_JOINED'

export interface NotificationItem {
  id: string
  type: string
  orgId: string
  projectId: string | null
  taskId: string | null
  actorId: string | null
  summary: string
  readAt: string | null
  createdAt: string
}

export const NOTIFICATIONS_PAGE_SIZE = 20

/**
 * The closed bell polls the unread count, so an event that happens anywhere shows up on the
 * badge within half a minute without any WebSocket yet (G4 comes later).
 */
export const UNREAD_POLL_MS = 30_000

function listQuery(page: number, unreadOnly: boolean): string {
  const params = new URLSearchParams({ page: String(page), size: String(NOTIFICATIONS_PAGE_SIZE) })
  if (unreadOnly) {
    params.set('unreadOnly', 'true')
  }
  return `?${params.toString()}`
}

export const notificationApi = {
  /** The signed-in user's own notifications, newest first. */
  list: (page: number, unreadOnly: boolean, signal?: AbortSignal) =>
    apiGet<Page<NotificationItem>>(`/notifications${listQuery(page, unreadOnly)}`, signal),

  unreadCount: (signal?: AbortSignal) => apiGet<{ count: number }>('/notifications/unread-count', signal),

  markRead: (id: string) => apiPost<void>(`/notifications/${id}/read`),

  markAllRead: () => apiPost<void>('/notifications/read-all'),
}
