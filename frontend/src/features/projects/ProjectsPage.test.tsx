import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { tokenStore } from '../../api/tokenStore'
import { routes } from '../../app/router'
import { json, mockApi, problem } from '../../test/mockApi'
import { AuthProvider } from '../auth/AuthProvider'
import type { Organization, OrgRole } from '../orgs/orgApi'
import type { Project } from './projectApi'

const ORG: Organization = {
  id: 'o1', name: 'Acme', slug: 'acme', timeZone: 'UTC', role: 'MEMBER', createdAt: '2026-11-01T00:00:00Z', version: 0,
}

function project(id: string, key: string, name: string): Project {
  return {
    id, orgId: 'o1', key, name, description: null, status: 'ACTIVE', startDate: null, targetDate: null,
    createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z', version: 0,
  }
}

function renderApp(items: Project[], role: OrgRole = 'MEMBER', extra: Parameters<typeof mockApi>[0] = {}) {
  const org = { ...ORG, role }
  const api = mockApi({
    'POST /auth/refresh': () => json({ accessToken: 'token', expiresIn: 900, tokenType: 'Bearer' }),
    'GET /me': () => json({ id: 'u-me', email: 'me@example.com', displayName: 'Ahmed' }),
    'GET /meta': () => json({ name: 'flowpilot', version: '0.1.0', instance: 'test' }),
    'GET /orgs': () => json([org]),
    'GET /orgs/o1': () => json(org),
    'GET /orgs/o1/projects?page=0&size=50': () =>
      json({ items, page: 0, size: 50, totalElements: items.length, totalPages: 1 }),
    ...extra,
  })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(routes, { initialEntries: ['/orgs/o1/projects'] })
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  )
  return { api, router }
}

describe('projects', () => {
  beforeEach(() => {
    tokenStore.set(null)
    localStorage.clear()
  })

  it('lists the projects, each with a link to its documents', async () => {
    renderApp([project('p1', 'ATL', 'Atlas'), project('p2', 'ORN', 'Orion')])

    expect(await screen.findByText('Atlas')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Documents of Atlas' })).toHaveAttribute('href', '/orgs/o1/projects/p1/documents')
    expect(screen.getByRole('link', { name: 'Documents of Orion' })).toHaveAttribute('href', '/orgs/o1/projects/p2/documents')
  })

  it('says so when the organization has no project', async () => {
    renderApp([])

    expect(await screen.findByText(/no projects in this organization yet/i)).toBeInTheDocument()
  })

  it('hides New project from plain members', async () => {
    renderApp([], 'MEMBER')

    expect(await screen.findByText(/Ask an owner, an admin or a project manager/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New project' })).not.toBeInTheDocument()
  })

  it('creates a project with a suggested key and opens its tasks', async () => {
    const created = project('p9', 'AMA', 'Atlas Mobile App')
    const { api, router } = renderApp([], 'PROJECT_MANAGER', {
      'POST /orgs/o1/projects': () => json(created, 201),
      'GET /orgs/o1/projects/p9': () => json(created),
    })
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'New project' }))
    await user.type(screen.getByLabelText('Name'), 'Atlas Mobile App')
    expect(screen.getByLabelText('Key')).toHaveValue('AMA')
    await user.type(screen.getByLabelText('Start date (optional)'), '2027-01-04')
    await user.click(screen.getByRole('button', { name: 'Create project' }))

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/orgs/o1/projects/p9/tasks'))
    expect(JSON.parse(api.calls('POST /orgs/o1/projects')[0].body as string)).toEqual({
      name: 'Atlas Mobile App', key: 'AMA', startDate: '2027-01-04',
    })
  })

  it('checks the key and the dates before calling the backend', async () => {
    const { api } = renderApp([], 'OWNER')
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'New project' }))
    await user.type(screen.getByLabelText('Name'), 'Orion')
    await user.clear(screen.getByLabelText('Key'))
    await user.type(screen.getByLabelText('Key'), '1X')
    await user.type(screen.getByLabelText('Start date (optional)'), '2027-02-01')
    await user.type(screen.getByLabelText('Target date (optional)'), '2027-01-01')
    await user.click(screen.getByRole('button', { name: 'Create project' }))

    expect(screen.getByLabelText('Key')).toHaveAccessibleDescription(/Start with a letter/)
    expect(screen.getByLabelText('Target date (optional)')).toHaveAccessibleDescription(/cannot be before the start date/)
    expect(api.calls('POST /orgs/o1/projects')).toHaveLength(0)
  })

  it('shows a key that is already taken next to the key field', async () => {
    renderApp([project('p1', 'ATL', 'Atlas')], 'ADMIN', {
      'POST /orgs/o1/projects': () => problem(409, 'A project with this key already exists in the organization.'),
    })
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'New project' }))
    await user.type(screen.getByLabelText('Name'), 'Atlas Two')
    await user.clear(screen.getByLabelText('Key'))
    await user.type(screen.getByLabelText('Key'), 'atl')
    await user.click(screen.getByRole('button', { name: 'Create project' }))

    expect(await screen.findByText('A project with this key already exists in the organization.')).toBeInTheDocument()
    expect(screen.getByLabelText('Key')).toHaveAttribute('aria-invalid', 'true')
  })
})
