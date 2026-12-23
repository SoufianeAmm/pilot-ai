import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { errorMessage } from '../../api/errors'
import { NOTIFICATIONS_PAGE_SIZE, type NotificationItem } from './notificationApi'
import { useMarkAllNotificationsRead, useMarkNotificationRead, useNotifications, useUnreadCount } from './queries'
import { relativeTime } from '../tasks/taskFormat'

const TYPE_LABELS: Record<string, string> = {
  TASK_ASSIGNED: 'Assignment',
  TASK_COMMENT: 'Comment',
  MEMBER_JOINED: 'Member',
}

/** The app-header bell: an unread badge, the newest notifications, one click to the project. */
export function NotificationsMenu() {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const unread = useUnreadCount()
  const firstPage = useNotifications(0, false)
  const markRead = useMarkNotificationRead()
  const markAll = useMarkAllNotificationsRead()

  useEffect(() => {
    if (!open) {
      return
    }
    function onClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [open])

  const unreadTotal = unread.data?.count ?? 0
  const items = firstPage.data?.items ?? []

  function openNotification(item: NotificationItem) {
    if (item.readAt === null) {
      markRead.mutate(item.id)
    }
    setOpen(false)
    if (item.projectId !== null) {
      navigate(`/orgs/${item.orgId}/projects/${item.projectId}/tasks`)
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={`Notifications${unreadTotal > 0 ? `, ${unreadTotal} unread` : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-5"
          aria-hidden="true"
        >
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unreadTotal > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-indigo-600 px-1 text-[11px] font-semibold leading-none text-white">
            {unreadTotal > 99 ? '99+' : unreadTotal}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 top-full z-20 mt-2 w-80 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
            <p className="text-sm font-semibold">Notifications</p>
            {unreadTotal > 0 && (
              <button
                type="button"
                onClick={() => markAll.mutate()}
                disabled={markAll.isPending}
                className="text-xs font-medium text-indigo-600 hover:underline disabled:text-slate-400"
              >
                Mark all read
              </button>
            )}
          </div>

          {firstPage.isPending && <p role="status" className="px-4 py-6 text-sm text-slate-500">Loading notifications…</p>}
          {firstPage.isError && (
            <p role="alert" className="px-4 py-6 text-sm text-red-700">{errorMessage(firstPage.error)}</p>
          )}
          {!firstPage.isPending && !firstPage.isError && items.length === 0 && (
            <p className="px-4 py-6 text-sm text-slate-500">
              Nothing yet. You will hear about assignments, comments on your tasks and new members here.
            </p>
          )}

          {items.length > 0 && (
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => openNotification(item)}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 focus:outline-none focus-visible:bg-slate-50"
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.readAt === null ? 'bg-indigo-600' : 'bg-transparent'}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        {TYPE_LABELS[item.type] ?? item.type}
                      </span>
                      <span className={`block text-sm ${item.readAt === null ? 'text-slate-900' : 'text-slate-500'}`}>
                        {item.summary}
                      </span>
                      <span className="block text-xs text-slate-400">{relativeTime(item.createdAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {items.length >= NOTIFICATIONS_PAGE_SIZE && (
            <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
              Only the {NOTIFICATIONS_PAGE_SIZE} most recent notifications are shown here.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
