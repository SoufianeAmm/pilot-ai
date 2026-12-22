import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { tokenStore } from '../../api/tokenStore'
import { routes } from '../../app/router'
import { json, mockApi, problem } from '../../test/mockApi'
import { AuthProvider } from '../auth/AuthProvider'
import type { Organization } from '../orgs/orgApi'
import type { Project, ProjectMember } from '../projects/projectApi'
import type { Milestone } from '../milestones/milestoneApi'
import type { Task } from './taskApi'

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

function task(id: string, key: string, title: string, overrides: Partial<Task> = {}): Task {
  return {
    id, projectId: 'p1', number: 1, key, title, description: null, status: 'TODO', priority: 'MEDIUM',
    assigneeId: null, reporterId: ME.id, milestoneId: null, dueDate: null, estimatePoints: null,
    startedAt: null, completedAt: null, blocked: false, overdue: false,
    createdAt: '2026-11-02T10:00:00Z', updatedAt: '2026-11-02T10:00:00Z', version: 0,
    ...overrides,
  }
}

function page<T>(items: T[]) {
  return { items, page: 0, size: 50, totalElements: items.length, totalPages: 1 }
}

function backend(extra: Record<string, (init: RequestInit) => Response>) {
  return mockApi({
    ...SIGNED_IN,
    'GET /orgs': () => json([ORG]),
    'GET /orgs/o1': () => json(ORG),
    'GET /orgs/o1/projects/p1': () => json(PROJECT),
    'GET /orgs/o1/projects/p1/members': () => json(MEMBERS),
    'GET /orgs/o1/projects/p1/milestones': () => json(MILESTONES),
    ...extra,
  })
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

const PAGE_PATH = '/orgs/o1/projects/p1/tasks'
const TASKS_LIST = 'GET /orgs/o1/projects/p1/tasks?page=0&size=50'
const CREATE_TASK = 'POST /orgs/o1/projects/p1/tasks'

describe('project tasks page', () => {
  beforeEach(() => {
    tokenStore.set(null)
    localStorage.clear()
  })

  it('lists tasks with their status, priority, assignee, milestone and flags', async () => {
    backend({
      [TASKS_LIST]: () => json(page([
        task('t1', 'ATL-1', 'Write the charter', {
          status: 'IN_PROGRESS', priority: 'HIGH', assigneeId: 'u2', milestoneId: 'm1',
          dueDate: '2026-01-01', overdue: true,
        }),
        task('t2', 'ATL-2', 'Set up the repository', {
          status: 'DONE', priority: 'LOW', blocked: true,
        }),
      ])),
    })
    renderApp(PAGE_PATH)

    const row = await screen.findByRole('button', { name: /open task ATL-1/i })
    const rowContent = within(row)
    expect(rowContent.getByText('Write the charter')).toBeInTheDocument()
    expect(rowContent.getByText('In progress')).toBeInTheDocument()
    expect(rowContent.getByText('High')).toBeInTheDocument()
    expect(rowContent.getByText('Sara')).toBeInTheDocument()
    expect(rowContent.getByText('M-1 · Beta release')).toBeInTheDocument()
    expect(rowContent.getByText('Overdue')).toBeInTheDocument()
    expect(rowContent.getByText('Due 2026-01-01')).toBeInTheDocument()

    const secondRow = screen.getByRole('button', { name: /open task ATL-2/i })
    expect(within(secondRow).getByText('Blocked')).toBeInTheDocument()
    expect(within(secondRow).getByText('Done')).toBeInTheDocument()
    expect(screen.getByText('2 in total')).toBeInTheDocument()
  })

  it('creates a task with the fields filled in the form', async () => {
    const api = backend({
      [TASKS_LIST]: () => json(page([])),
      [CREATE_TASK]: (init) => {
        const body = JSON.parse(String(init.body))
        return json(task('t9', 'ATL-9', body.title, { priority: body.priority }), 201)
      },
    })
    renderApp(PAGE_PATH)

    const user = userEvent.setup()
    await screen.findByText(/no task matches/i)
    await user.click(screen.getByRole('button', { name: 'New task' }))

    await user.type(screen.getByLabelText('Title'), 'Write the charter')
    await user.selectOptions(screen.getByLabelText('Priority'), 'HIGH')
    await user.click(screen.getByRole('button', { name: 'Create task' }))

    expect(await screen.findByText(/ATL-9 was created/)).toBeInTheDocument()
    const calls = api.calls(CREATE_TASK)
    expect(calls).toHaveLength(1)
    const body = JSON.parse(String(calls[0].body))
    expect(body.title).toBe('Write the charter')
    expect(body.priority).toBe('HIGH')
  })

  it('refuses to send a task without a title', async () => {
    const api = backend({ [TASKS_LIST]: () => json(page([])) })
    renderApp(PAGE_PATH)

    const user = userEvent.setup()
    await screen.findByText(/no task matches/i)
    await user.click(screen.getByRole('button', { name: 'New task' }))
    await user.click(screen.getByRole('button', { name: 'Create task' }))

    expect(screen.getByText(/give the task a title/i)).toBeInTheDocument()
    expect(api.calls(CREATE_TASK)).toHaveLength(0)
  })

  it('shows the task details with comments and posts a new comment', async () => {
    const comments: object[] = []
    backend({
      [TASKS_LIST]: () => json(page([task('t1', 'ATL-1', 'Write the charter')])),
      'GET /orgs/o1/projects/p1/tasks/t1/comments': () => json(comments),
      'POST /orgs/o1/projects/p1/tasks/t1/comments': (init) => {
        const body = JSON.parse(String(init.body))
        const comment = {
          id: 'c1', taskId: 't1', authorId: ME.id, authorName: 'Ahmed', body: body.body,
          editedAt: null, createdAt: '2026-11-05T10:00:00Z', updatedAt: '2026-11-05T10:00:00Z', version: 0,
        }
        comments.push(comment)
        return json(comment, 201)
      },
    })
    renderApp(PAGE_PATH)

    const user = userEvent.setup()
    await screen.findByText('ATL-1')
    await user.click(screen.getByRole('button', { name: /open task ATL-1/i }))

    expect(await screen.findByRole('heading', { name: 'Comments' })).toBeInTheDocument()
    expect(screen.getByText(/no comments yet/i)).toBeInTheDocument()

    await user.type(screen.getByLabelText('Add a comment'), 'Please add the risks section.')
    await user.click(screen.getByRole('button', { name: 'Comment' }))

    await waitFor(() => expect(screen.getByText('Please add the risks section.')).toBeInTheDocument())
    const commentRow = screen.getByText('Please add the risks section.').closest('li')
    expect(commentRow).not.toBeNull()
    expect(within(commentRow as HTMLElement).getByText('Ahmed')).toBeInTheDocument()
  })

  it('opens the task named in ?task= directly (a link from an AI analyst source)', async () => {
    backend({
      [TASKS_LIST]: () => json(page([])),
      'GET /orgs/o1/projects/p1/tasks/t9': () => json(task('t9', 'ATL-9', 'Payment API')),
      'GET /orgs/o1/projects/p1/tasks/t9/comments': () => json([]),
    })
    renderApp(`${PAGE_PATH}?task=t9`)

    expect(await screen.findByRole('heading', { name: 'Comments' })).toBeInTheDocument()
    expect(screen.getAllByText('Payment API').length).toBeGreaterThan(0)
  })

  it('says so when the linked task cannot be found', async () => {
    backend({
      [TASKS_LIST]: () => json(page([])),
      'GET /orgs/o1/projects/p1/tasks/gone': () => problem(404, 'Task not found'),
    })
    renderApp(`${PAGE_PATH}?task=gone`)

    expect(await screen.findByText(/linked task no longer exists/i)).toBeInTheDocument()
  })

  it('changes a status from the board and sends the current version', async () => {
    const api = backend({
      [TASKS_LIST]: () => json(page([task('t1', 'ATL-1', 'Write the charter', { version: 3 })])),
      'POST /orgs/o1/projects/p1/tasks/t1/status': (init) => {
        const body = JSON.parse(String(init.body))
        return json(task('t1', 'ATL-1', 'Write the charter', { status: body.status, version: 4 }))
      },
    })
    renderApp(PAGE_PATH)

    const user = userEvent.setup()
    await screen.findByText('ATL-1')
    await user.click(screen.getByRole('button', { name: 'Board' }))

    const select = screen.getByLabelText('Change status of ATL-1')
    await user.selectOptions(select, 'IN_PROGRESS')

    const calls = api.calls('POST /orgs/o1/projects/p1/tasks/t1/status')
    expect(calls).toHaveLength(1)
    expect(JSON.parse(String(calls[0].body))).toEqual({ status: 'IN_PROGRESS', version: 3 })
  })

  it('shows the conflict message when the version is stale', async () => {
    backend({
      [TASKS_LIST]: () => json(page([task('t1', 'ATL-1', 'Write the charter')])),
      'POST /orgs/o1/projects/p1/tasks/t1/status': () => problem(409, 'The task was changed by someone else.'),
    })
    renderApp(PAGE_PATH)

    const user = userEvent.setup()
    await screen.findByText('ATL-1')
    await user.click(screen.getByRole('button', { name: 'Board' }))
    await user.selectOptions(screen.getByLabelText('Change status of ATL-1'), 'IN_PROGRESS')

    expect(await screen.findByRole('alert')).toHaveTextContent(/someone changed this task/i)
  })
})
