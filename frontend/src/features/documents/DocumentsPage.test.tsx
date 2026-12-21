import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { tokenStore } from '../../api/tokenStore'
import { routes } from '../../app/router'
import { json, mockApi, problem } from '../../test/mockApi'
import { AuthProvider } from '../auth/AuthProvider'
import type { Organization } from '../orgs/orgApi'
import type { Project } from '../projects/projectApi'
import type { DocumentItem } from './documentApi'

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

const LIST = 'GET /orgs/o1/projects/p1/documents?page=0&size=20'
const UPLOAD = 'POST /orgs/o1/projects/p1/documents'

function doc(id: string, filename: string, overrides: Partial<DocumentItem> = {}): DocumentItem {
  return {
    id, projectId: 'p1', filename, sizeBytes: 2048, status: 'READY', errorMessage: null, pageCount: 3,
    uploadedBy: ME.id, createdAt: '2026-11-02T10:00:00Z', ...overrides,
  }
}

function page<T>(items: T[]) {
  return { items, page: 0, size: 20, totalElements: items.length, totalPages: 1 }
}

function backend(extra: Record<string, (init: RequestInit) => Response>) {
  return mockApi({
    ...SIGNED_IN,
    'GET /orgs': () => json([ORG]),
    'GET /orgs/o1': () => json(ORG),
    'GET /orgs/o1/projects/p1': () => json(PROJECT),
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
  return router
}

const PAGE_PATH = '/orgs/o1/projects/p1/documents'

describe('project documents', () => {
  beforeEach(() => {
    tokenStore.set(null)
    localStorage.clear()
  })

  it('lists the documents with their size, pages and status', async () => {
    backend({
      [LIST]: () => json(page([
        doc('d1', 'charter.pdf'),
        doc('d2', 'scan.pdf', { status: 'FAILED', errorMessage: 'No extractable text.', pageCount: null }),
      ])),
    })
    renderApp(PAGE_PATH)

    expect(await screen.findByText('charter.pdf')).toBeInTheDocument()
    expect(screen.getByText('2 KB · 3 pages')).toBeInTheDocument()
    expect(screen.getByText('Ready')).toBeInTheDocument()
    expect(screen.getByText('Failed')).toBeInTheDocument()
    expect(screen.getByText('No extractable text.')).toBeInTheDocument()
  })

  it('says so when there is no document yet', async () => {
    backend({ [LIST]: () => json(page([])) })
    renderApp(PAGE_PATH)

    expect(await screen.findByText(/no document yet/i)).toBeInTheDocument()
  })

  it('refuses a file that is not a PDF without sending it', async () => {
    const api = backend({ [LIST]: () => json(page([])) })
    renderApp(PAGE_PATH)
    await screen.findByText(/no document yet/i)

    const user = userEvent.setup({ applyAccept: false })
    await user.upload(screen.getByLabelText('PDF file'), new File(['hello'], 'notes.txt', { type: 'text/plain' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/only pdf files/i)
    expect(screen.getByRole('button', { name: 'Upload' })).toBeDisabled()
    expect(api.calls(UPLOAD)).toHaveLength(0)
  })

  it('uploads a PDF and shows it in the list', async () => {
    let documents: DocumentItem[] = []
    const api = backend({
      [LIST]: () => json(page(documents)),
      [UPLOAD]: () => {
        const created = doc('d9', 'plan.pdf', { status: 'PENDING', pageCount: null })
        documents = [created]
        return json(created, 201)
      },
    })
    renderApp(PAGE_PATH)
    await screen.findByText(/no document yet/i)

    const user = userEvent.setup()
    await user.upload(screen.getByLabelText('PDF file'), new File(['%PDF-1.7'], 'plan.pdf', { type: 'application/pdf' }))
    await user.click(screen.getByRole('button', { name: 'Upload' }))

    expect(await screen.findByText('plan.pdf was uploaded. It will be ready to search in a moment.')).toBeInTheDocument()
    expect(await screen.findByText('Waiting')).toBeInTheDocument()
    const sent = api.calls(UPLOAD)[0].body
    expect(sent).toBeInstanceOf(FormData)
    expect((sent as FormData).get('file')).toBeInstanceOf(File)
  })

  it('shows the reason when the backend refuses the upload', async () => {
    backend({
      [LIST]: () => json(page([])),
      [UPLOAD]: () => problem(403, 'You do not have permission to perform this action.'),
    })
    renderApp(PAGE_PATH)
    await screen.findByText(/no document yet/i)

    const user = userEvent.setup()
    await user.upload(screen.getByLabelText('PDF file'), new File(['%PDF-1.7'], 'plan.pdf', { type: 'application/pdf' }))
    await user.click(screen.getByRole('button', { name: 'Upload' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/do not have permission/i)
  })

  it('asks for a confirmation before deleting a document', async () => {
    let documents = [doc('d1', 'charter.pdf')]
    const api = backend({
      [LIST]: () => json(page(documents)),
      'DELETE /orgs/o1/projects/p1/documents/d1': () => {
        documents = []
        return new Response(null, { status: 204 })
      },
    })
    renderApp(PAGE_PATH)
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Delete charter.pdf' }))
    expect(api.calls('DELETE /orgs/o1/projects/p1/documents/d1')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Confirm deleting charter.pdf' }))

    await waitFor(() => expect(api.calls('DELETE /orgs/o1/projects/p1/documents/d1')).toHaveLength(1))
    expect(await screen.findByText(/no document yet/i)).toBeInTheDocument()
  })

  it('shows the passages found with their document and pages', async () => {
    const api = backend({
      [LIST]: () => json(page([doc('d1', 'project-charter.pdf')])),
      'POST /orgs/o1/projects/p1/knowledge/query': () => json({
        question: 'Who is the sponsor?',
        results: [{
          chunkId: 'c1',
          citation: { documentId: 'd1', filename: 'project-charter.pdf', pageFrom: 1, pageTo: 2 },
          content: 'The project sponsor is Nadia Karim.',
          score: 0.83,
        }],
      }),
    })
    renderApp(PAGE_PATH)
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Your question'), 'Who is the sponsor?')
    await user.click(screen.getByRole('button', { name: 'Search' }))

    expect(await screen.findByText('The project sponsor is Nadia Karim.')).toBeInTheDocument()
    expect(screen.getByText('project-charter.pdf · pp. 1–2 · 83% match')).toBeInTheDocument()
    expect(JSON.parse(api.calls('POST /orgs/o1/projects/p1/knowledge/query')[0].body as string))
      .toEqual({ question: 'Who is the sponsor?', limit: 5 })
  })

  it('says so when the search finds nothing', async () => {
    backend({
      [LIST]: () => json(page([])),
      'POST /orgs/o1/projects/p1/knowledge/query': () => json({ question: 'x', results: [] }),
    })
    renderApp(PAGE_PATH)
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Your question'), 'Anything?')
    await user.click(screen.getByRole('button', { name: 'Search' }))

    expect(await screen.findByText(/no matching passage/i)).toBeInTheDocument()
  })

  it('treats a project the user cannot see as not found', async () => {
    backend({ 'GET /orgs/o1/projects/p1': () => problem(404, 'Project not found.') })
    renderApp(PAGE_PATH)

    expect(await screen.findByRole('heading', { name: 'Project not found' })).toBeInTheDocument()
  })
})
