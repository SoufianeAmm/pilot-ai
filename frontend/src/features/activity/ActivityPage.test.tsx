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
import type { Project } from '../projects/projectApi'
import type { ActivityItem } from './activityApi'
import { ACTIVITY_PAGE_LIMIT } from './activityApi'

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

function event(id: string, overrides: Partial<ActivityItem> = {}): ActivityItem {
  return {
    id, type: 'TASK_CREATED', actorId: ME.id, actorName: 'Ahmed', taskId: 't1',
    summary: `Ahmed created task ATL-1 "${overrides.summary ?? 'Write the charter'}"`,
    createdAt: '2026-11-05T10:00:00Z',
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

const PAGE_PATH = '/orgs/o1/projects/p1/activity'

describe('project activity page', () => {
  beforeEach(() => {
    tokenStore.set(null)
    localStorage.clear()
  })

  it('renders the feed with type labels, actor and summary', async () => {
    mockApi({
      ...SIGNED_IN,
      'GET /orgs': () => json([ORG]),
      'GET /orgs/o1': () => json(ORG),
      'GET /orgs/o1/projects/p1': () => json(PROJECT),
      'GET /orgs/o1/projects/p1/activity?limit=30': () => json([
        event('a1'),
        event('a2', { type: 'MILESTONE_COMPLETED', actorId: null, actorName: null, taskId: null, summary: 'Milestone "Beta release" was completed.' }),
        event('a3', { type: 'SOMETHING_FUTURE', summary: 'A future event type.' }),
      ]),
    })
    renderApp(PAGE_PATH)

    expect(await screen.findByText('Task created')).toBeInTheDocument()
    expect(screen.getByText('Milestone completed')).toBeInTheDocument()
    expect(screen.getByText('Milestone "Beta release" was completed.')).toBeInTheDocument()
    expect(screen.getByText('A future event type.')).toBeInTheDocument()
    // Events without an actor show no name prefix; events with one do.
    expect(screen.getAllByText(/Ahmed · .+/).length).toBeGreaterThan(0)
    expect(screen.queryByText(/null ·/)).not.toBeInTheDocument()
  })

  it('says so when nothing has happened yet', async () => {
    mockApi({
      ...SIGNED_IN,
      'GET /orgs': () => json([ORG]),
      'GET /orgs/o1': () => json(ORG),
      'GET /orgs/o1/projects/p1': () => json(PROJECT),
      'GET /orgs/o1/projects/p1/activity?limit=30': () => json([]),
    })
    renderApp(PAGE_PATH)

    expect(await screen.findByText(/nothing has happened yet/i)).toBeInTheDocument()
  })

  it('loads older events with the createdAt cursor of the oldest row', async () => {
    const fullPage: ActivityItem[] = Array.from({ length: ACTIVITY_PAGE_LIMIT }, (_, index) =>
      event(`a${index}`, { createdAt: `2026-11-04T10:00:${String(index).padStart(2, '0')}Z`, summary: `Event ${index}` }),
    )
    const olderPage: ActivityItem[] = [event('old', { createdAt: '2026-11-01T09:00:00Z', summary: 'The very first event' })]
    const api = mockApi({
      ...SIGNED_IN,
      'GET /orgs': () => json([ORG]),
      'GET /orgs/o1': () => json(ORG),
      'GET /orgs/o1/projects/p1': () => json(PROJECT),
      'GET /orgs/o1/projects/p1/activity?limit=30': () => json(fullPage),
      'GET /orgs/o1/projects/p1/activity?limit=30&before=2026-11-04T10%3A00%3A29Z': () => json(olderPage),
    })
    renderApp(PAGE_PATH)

    const user = userEvent.setup()
    expect(await screen.findByText('Event 0')).toBeInTheDocument()
    expect(screen.getByText('Load older events')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Load older events' }))

    expect(await screen.findByText('The very first event')).toBeInTheDocument()
    expect(api.calls('GET /orgs/o1/projects/p1/activity?limit=30&before=2026-11-04T10%3A00%3A29Z')).toHaveLength(1)
    expect(screen.queryByText('Load older events')).not.toBeInTheDocument()
  })
})
