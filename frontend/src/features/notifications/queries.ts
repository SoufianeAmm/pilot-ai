import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { UNREAD_POLL_MS, notificationApi } from './notificationApi'

export const notificationKeys = {
  all: () => ['notifications'] as const,
  list: (page: number, unreadOnly: boolean) => ['notifications', 'list', page, unreadOnly] as const,
  unreadCount: () => ['notifications', 'unread-count'] as const,
}

export function useNotifications(page: number, unreadOnly: boolean) {
  return useQuery({
    queryKey: notificationKeys.list(page, unreadOnly),
    queryFn: ({ signal }) => notificationApi.list(page, unreadOnly, signal),
  })
}

/** Polled while the bell is closed, refetched after every mark-read action. */
export function useUnreadCount() {
  return useQuery({
    queryKey: notificationKeys.unreadCount(),
    queryFn: ({ signal }) => notificationApi.unreadCount(signal),
    refetchInterval: UNREAD_POLL_MS,
  })
}

function useInvalidateNotifications() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: notificationKeys.all() })
  }
}

export function useMarkNotificationRead() {
  const invalidate = useInvalidateNotifications()
  return useMutation({
    mutationFn: (id: string) => notificationApi.markRead(id),
    onSettled: invalidate,
  })
}

export function useMarkAllNotificationsRead() {
  const invalidate = useInvalidateNotifications()
  return useMutation({
    mutationFn: () => notificationApi.markAllRead(),
    onSettled: invalidate,
  })
}
