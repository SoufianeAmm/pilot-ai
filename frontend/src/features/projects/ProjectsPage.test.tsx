import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { tokenStore } from '../../api/tokenStore'
import { routes } from '../../app/router'
import { json, mockApi } from '../../test/mockApi'
import { AuthProvider } from '../auth/AuthProvider'
import type { Organization } from '../orgs/orgApi'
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

function renderApp(items: Project[]) {
  mockApi({
    'POST /auth/refresh': () => json({ accessToken: 'token', expiresIn: 900, tokenType: 'Bearer' }),
    'GET /me': () => json({ id: 'u-me', email: 'me@example.com', displayName: 'Ahmed' }),
    'GET /meta': () => json({ name: 'flowpilot', version: '0.1.0', instance: 'test' }),
    'GET /orgs': () => json([ORG]),
    'GET /orgs/o1': () => json(ORG),
    'GET /orgs/o1/projects?page=0&size=50': () =>
      json({ items, page: 0, size: 50, totalElements: items.length, totalPages: 1 }),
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
})
