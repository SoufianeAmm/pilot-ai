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
import type { Milestone } from './milestoneApi'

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

function membersOf(role: ProjectMember['role']): ProjectMember[] {
  return [
    { userId: ME.id, displayName: 'Ahmed', email: ME.email, role, weeklyCapacityPoints: 0, joinedAt: '2026-11-01T00:00:00Z', version: 0 },
  ]
}

function milestone(overrides: Partial<Milestone> = {}): Milestone {
  return {
    id: 'm1', projectId: 'p1', number: 1, name: 'Beta release', dueDate: '2026-12-01', status: 'OPEN',
    createdAt: '2026-11-01T00:00:00Z', version: 0,
    ...overrides,
  }
}

function backend(role: ProjectMember['role'], extra: Record<string, (init: RequestInit) => Response>) {
  return mockApi({
    ...SIGNED_IN,
    'GET /orgs': () => json([ORG]),
    'GET /orgs/o1': () => json(ORG),
    'GET /orgs/o1/projects/p1': () => json(PROJECT),
    'GET /orgs/o1/projects/p1/members': () => json(membersOf(role)),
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

const PAGE_PATH = '/orgs/o1/projects/p1/milestones'

describe('project milestones page', () => {
  beforeEach(() => {
    tokenStore.set(null)
    localStorage.clear()
  })

  it('lists milestones with their number, due date and status', async () => {
    backend('MANAGER', { 'GET /orgs/o1/projects/p1/milestones': () => json([milestone(), milestone({ id: 'm2', number: 2, name: 'Go live', dueDate: null, status: 'COMPLETED' })]) })
    renderApp(PAGE_PATH)

    const first = await screen.findByText('M-1')
    expect(first).toBeInTheDocument()
    expect(screen.getByText('Beta release')).toBeInTheDocument()
    expect(screen.getByText('Due 2026-12-01')).toBeInTheDocument()
    expect(screen.getByText('Go live')).toBeInTheDocument()
    expect(screen.getByText('No due date')).toBeInTheDocument()
    expect(screen.getAllByText('Open')).toHaveLength(1)
    expect(screen.getByText('Completed')).toBeInTheDocument()
  })

  it('lets a manager create a milestone', async () => {
    const created: object[] = []
    const api = backend('MANAGER', {
      'GET /orgs/o1/projects/p1/milestones': () => json(created),
      'POST /orgs/o1/projects/p1/milestones': (init) => {
        const body = JSON.parse(String(init.body))
        const row = milestone({ id: 'm9', number: 1, name: body.name, dueDate: body.dueDate ?? null })
        created.push(row)
        return json(row, 201)
      },
    })
    renderApp(PAGE_PATH)

    const user = userEvent.setup()
    await screen.findByText(/no milestone yet/i)

    await user.type(screen.getByLabelText('Name'), 'Beta release')
    await user.click(screen.getByRole('button', { name: 'Create milestone' }))

    expect(await screen.findByText('Beta release')).toBeInTheDocument()
    const calls = api.calls('POST /orgs/o1/projects/p1/milestones')
    expect(calls).toHaveLength(1)
    expect(JSON.parse(String(calls[0].body))).toEqual({ name: 'Beta release' })
  })

  it('completes and reopens a milestone with the current version', async () => {
    let current = milestone({ version: 5 })
    const api = backend('MANAGER', {
      'GET /orgs/o1/projects/p1/milestones': () => json([current]),
      'POST /orgs/o1/projects/p1/milestones/m1/complete': () => {
        current = milestone({ status: 'COMPLETED', version: 6 })
        return json(current)
      },
      'POST /orgs/o1/projects/p1/milestones/m1/reopen': () => {
        current = milestone({ version: 7 })
        return json(current)
      },
    })
    renderApp(PAGE_PATH)

    const user = userEvent.setup()
    const row = await screen.findByRole('button', { name: 'Complete milestone M-1' })
    await user.click(row)

    await screen.findByRole('button', { name: 'Reopen milestone M-1' })
    let calls = api.calls('POST /orgs/o1/projects/p1/milestones/m1/complete')
    expect(calls).toHaveLength(1)
    expect(JSON.parse(String(calls[0].body))).toEqual({ version: 5 })

    await user.click(screen.getByRole('button', { name: 'Reopen milestone M-1' }))
    await screen.findByRole('button', { name: 'Complete milestone M-1' })
    calls = api.calls('POST /orgs/o1/projects/p1/milestones/m1/reopen')
    expect(JSON.parse(String(calls[0].body))).toEqual({ version: 6 })
  })

  it('hides management actions for a viewer and explains why', async () => {
    backend('VIEWER', { 'GET /orgs/o1/projects/p1/milestones': () => json([milestone()]) })
    renderApp(PAGE_PATH)

    expect(await screen.findByText(/only project managers can create or change milestones/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Complete milestone M-1' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()
  })
})
