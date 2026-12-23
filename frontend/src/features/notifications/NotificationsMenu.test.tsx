import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { tokenStore } from '../../api/tokenStore'
import { routes } from '../../app/router'
import { json, mockApi } from '../../test/mockApi'
import { AuthProvider } from '../auth/AuthProvider'
import type { Organization } from '../orgs/orgApi'
import type { Project, ProjectMember } from '../projects/projectApi'
import type { Milestone } from '../milestones/milestoneApi'
import type { Task } from '../tasks/taskApi'
import type { NotificationItem } from './notificationApi'

const ME = { id: 'u-me', email: 'me@example.com', displayName: 'Ahmed' }
const SIGNED_IN = {
  'POST /auth/refresh': () => json({ accessToken: 'token', expiresIn: 900, tokenType: 'Bearer' }),
  'GET /me': () => json(ME),
  'GET /meta': () => json({ name: 'flowpilot', version: '0.1.0', instance: 'test' }),
}

const ORG: Organization = {
  id: 'o1', name: 'Acme', slug: 'acme', timeZone: 'UTC', role: 'MEMBER', createdAt: '2026-11-01T00:00:00Z', version: 0,
}

const PROJECT: Project = {
  id: 'p1', orgId: 'o1', key: 'ATL', name: 'Atlas', description: null, status: 'ACTIVE', startDate: null,
  targetDate: null, createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z', version: 0,
}

const MEMBERS: ProjectMember[] = [
  { userId: ME.id, displayName: 'Ahmed', email: ME.email, role: 'MANAGER', weeklyCapacityPoints: 20, joinedAt: '2026-11-01T00:00:00Z', version: 0 },
  { userId: 'u2', displayName: 'Sara', email: 'sara@example.com', role: 'CONTRIBUTOR', weeklyCapacityPoints: 10, joinedAt: '2026-11-01T00:00:00Z', version: 0 },
]

const MILESTONES: Milestone[] = [
  { id: 'm1', projectId: 'p1', number: 1, name: 'Beta release', dueDate: '2026-12-01', status: 'OPEN', createdAt: '2026-11-01T00:00:00Z', version: 0 },
]

function task(id: string, key: string, title: string): Task {
  return {
    id, projectId: 'p1', number: 1, key, title, description: null, status: 'TODO', priority: 'MEDIUM',
    assigneeId: null, reporterId: ME.id, milestoneId: null, dueDate: null, estimatePoints: null,
    startedAt: null, completedAt: null, blocked: false, overdue: false,
    createdAt: '2026-11-02T10:00:00Z', updatedAt: '2026-11-02T10:00:00Z', version: 0,
  }
}

function page<T>(items: T[]) {
  return { items, page: 0, size: 20, totalElements: items.length, totalPages: 1 }
}

function notification(id: string, overrides: Partial<NotificationItem> = {}): NotificationItem {
  return {
    id, type: 'TASK_ASSIGNED', orgId: 'o1', projectId: 'p1', taskId: 't1', actorId: 'u2',
    summary: `Sara assigned you ATL-1 (${overrides.summary ?? 'Write the charter'})`,
    readAt: null, createdAt: '2026-11-05T10:00:00Z',
    ...overrides,
  }
}

function renderApp(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  )
}

// The bell lives in the app header, so the test renders a real page with it mounted.
const PAGE_PATH = '/orgs/o1/projects/p1/activity'
const UNREAD_COUNT = 'GET /notifications/unread-count'
const FIRST_PAGE = 'GET /notifications?page=0&size=20'
const TASKS_LIST = 'GET /orgs/o1/projects/p1/tasks?page=0&size=50'

describe('notifications bell', () => {
  beforeEach(() => {
    tokenStore.set(null)
    localStorage.clear()
  })

  it('shows the unread count on the badge without opening the menu', async () => {
    mockApi({
      ...SIGNED_IN,
      'GET /orgs': () => json([ORG]),
      'GET /orgs/o1': () => json(ORG),
      'GET /orgs/o1/projects/p1': () => json(PROJECT),
      'GET /orgs/o1/projects/p1/activity?limit=30': () => json([]),
      [UNREAD_COUNT]: () => json({ count: 2 }),
    })
    renderApp(PAGE_PATH)

    const bell = await screen.findByRole('button', { name: 'Notifications, 2 unread' })
    expect(bell).toHaveTextContent('2')
    expect(screen.queryByRole('dialog', { name: 'Notifications' })).not.toBeInTheDocument()
  })

  it('lists notifications with type labels, summaries and read state', async () => {
    mockApi({
      ...SIGNED_IN,
      'GET /orgs': () => json([ORG]),
      'GET /orgs/o1': () => json(ORG),
      'GET /orgs/o1/projects/p1': () => json(PROJECT),
      'GET /orgs/o1/projects/p1/activity?limit=30': () => json([]),
      [UNREAD_COUNT]: () => json({ count: 1 }),
      [FIRST_PAGE]: () => json(page([
        notification('n1', { summary: 'Sara assigned you ATL-1 (Write the charter)' }),
        notification('n2', {
          type: 'TASK_COMMENT', taskId: 't2', readAt: '2026-11-05T11:00:00Z',
          summary: 'Dan commented on ATL-2 (Set up the repository)',
        }),
        notification('n3', { type: 'MEMBER_JOINED', projectId: null, taskId: null, summary: 'Mia joined the organization as MEMBER' }),
        notification('n4', { type: 'SOMETHING_FUTURE', summary: 'A future notification type.' }),
      ])),
    })
    renderApp(PAGE_PATH)

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }))

    const dialog = await screen.findByRole('dialog', { name: 'Notifications' })
    expect(dialog).toHaveTextContent('Assignment')
    expect(dialog).toHaveTextContent('Sara assigned you ATL-1 (Write the charter)')
    expect(dialog).toHaveTextContent('Comment')
    expect(dialog).toHaveTextContent('Dan commented on ATL-2 (Set up the repository)')
    expect(dialog).toHaveTextContent('Member')
    expect(dialog).toHaveTextContent('Mia joined the organization as MEMBER')
    // unknown future types still render with their raw name
    expect(dialog).toHaveTextContent('SOMETHING_FUTURE')
    expect(dialog).toHaveTextContent('Mark all read')
  })

  it('marks a notification read and opens the project tasks page when clicked', async () => {
    let unread = 1
    const api = mockApi({
      ...SIGNED_IN,
      'GET /orgs': () => json([ORG]),
      'GET /orgs/o1': () => json(ORG),
      'GET /orgs/o1/projects/p1': () => json(PROJECT),
      'GET /orgs/o1/projects/p1/activity?limit=30': () => json([]),
      [UNREAD_COUNT]: () => json({ count: unread }),
      [FIRST_PAGE]: () => json(page([notification('n1')])),
      'POST /notifications/n1/read': () => {
        unread = 0
        return new Response(null, { status: 204 })
      },
      // the navigation target after the click
      'GET /orgs/o1/projects/p1/members': () => json(MEMBERS),
      'GET /orgs/o1/projects/p1/milestones': () => json(MILESTONES),
      [TASKS_LIST]: () => json({ items: [task('t1', 'ATL-1', 'Write the charter')], page: 0, size: 50, totalElements: 1, totalPages: 1 }),
    })
    renderApp(PAGE_PATH)

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }))
    await user.click(await screen.findByRole('button', { name: /Sara assigned you ATL-1/ }))

    expect(api.calls('POST /notifications/n1/read')).toHaveLength(1)
    // the click navigated to the project's tasks page
    expect(await screen.findByRole('button', { name: /open task ATL-1/i })).toBeInTheDocument()
  })

  it('marks everything read and the badge disappears', async () => {
    let unread = 2
    const api = mockApi({
      ...SIGNED_IN,
      'GET /orgs': () => json([ORG]),
      'GET /orgs/o1': () => json(ORG),
      'GET /orgs/o1/projects/p1': () => json(PROJECT),
      'GET /orgs/o1/projects/p1/activity?limit=30': () => json([]),
      [UNREAD_COUNT]: () => json({ count: unread }),
      [FIRST_PAGE]: () => json(page([notification('n1'), notification('n2', { taskId: 't2', summary: 'Sara assigned you ATL-2 (Review the plan)' })])),
      'POST /notifications/read-all': () => {
        unread = 0
        return new Response(null, { status: 204 })
      },
    })
    renderApp(PAGE_PATH)

    const user = userEvent.setup()
    const bell = await screen.findByRole('button', { name: 'Notifications, 2 unread' })
    await user.click(bell)
    await user.click(screen.getByRole('button', { name: 'Mark all read' }))

    expect(api.calls('POST /notifications/read-all')).toHaveLength(1)
    expect(await screen.findByRole('button', { name: 'Notifications' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark all read' })).not.toBeInTheDocument()
  })

  it('says so when there is nothing yet', async () => {
    mockApi({
      ...SIGNED_IN,
      'GET /orgs': () => json([ORG]),
      'GET /orgs/o1': () => json(ORG),
      'GET /orgs/o1/projects/p1': () => json(PROJECT),
      'GET /orgs/o1/projects/p1/activity?limit=30': () => json([]),
      [UNREAD_COUNT]: () => json({ count: 0 }),
      [FIRST_PAGE]: () => json(page([])),
    })
    renderApp(PAGE_PATH)

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Notifications' }))

    expect(await screen.findByText(/Nothing yet/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark all read' })).not.toBeInTheDocument()
  })
})
