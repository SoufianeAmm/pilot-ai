import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { tokenStore } from '../../api/tokenStore'
import { routes } from '../../app/router'
import { json, mockApi, problem } from '../../test/mockApi'
import { AuthProvider } from '../auth/AuthProvider'
import type { Organization } from '../orgs/orgApi'
import type { Project } from '../projects/projectApi'
import type { Conversation, Message } from './aiApi'

const ORG: Organization = {
  id: 'o1', name: 'Acme', slug: 'acme', timeZone: 'UTC', role: 'MEMBER', createdAt: '2026-11-01T00:00:00Z', version: 0,
}
const PROJECT: Project = {
  id: 'p1', orgId: 'o1', key: 'ATL', name: 'Atlas', description: null, status: 'ACTIVE', startDate: null,
  targetDate: null, createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z', version: 0,
}
const BASE = '/orgs/o1/projects/p1/ai/conversations'
const CONVERSATION: Conversation = {
  id: 'c1', projectId: 'p1', title: 'What is the budget?', createdAt: '2026-12-21T10:00:00Z', updatedAt: '2026-12-21T10:00:00Z',
}

function question(content: string): Message {
  return { id: `q-${content}`, role: 'USER', content, status: 'OK', answer: null, citations: [], verification: null,
    model: null, createdAt: '2026-12-21T10:00:00Z' }
}

const ANSWER: Message = {
  id: 'a1', role: 'ASSISTANT', content: 'The revised budget is 515,000 EUR.', status: 'OK', model: 'qwen3:4b-instruct',
  createdAt: '2026-12-21T10:00:12Z',
  answer: {
    summary: 'The revised budget is 515,000 EUR.',
    risks: [{ title: 'Vendor delay', severity: 'HIGH', explanation: 'PayLink may deliver late.', evidenceRefs: ['DOC-2'] }],
    evidence: [{ ref: 'DOC-1', fact: 'The revised budget is 515,000 EUR.' }],
    suggestedActions: [{ action: 'Review the forecast', rationale: 'The budget grew.', relatedRefs: ['DOC-1'] }],
    uncertainties: ['How much of it is spent is not said.'],
  },
  citations: [
    { ref: 'DOC-1', kind: 'DOCUMENT', documentId: 'd-minutes', filename: 'steering-minutes.pdf', pageFrom: 1, pageTo: 1, label: null },
    { ref: 'DOC-2', kind: 'DOCUMENT', documentId: 'd-risks', filename: 'risk-register.pdf', pageFrom: 1, pageTo: 2, label: null },
  ],
  verification: { sourcesProvided: 3, citedRefs: ['DOC-1', 'DOC-2'], unverifiedReferences: [], hasEvidence: true, repaired: false },
}

function backend(extra: Record<string, (init: RequestInit) => Response> = {}) {
  return mockApi({
    'POST /auth/refresh': () => json({ accessToken: 'token', expiresIn: 900, tokenType: 'Bearer' }),
    'GET /me': () => json({ id: 'u-me', email: 'me@example.com', displayName: 'Soufiane' }),
    'GET /orgs': () => json([ORG]),
    'GET /orgs/o1': () => json(ORG),
    'GET /orgs/o1/projects/p1': () => json(PROJECT),
    ...extra,
  })
}

function renderPage(path = '/orgs/o1/projects/p1/ai') {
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

function body(init: RequestInit) {
  return JSON.parse(String(init.body))
}

describe('AI analyst page', () => {
  beforeEach(() => {
    tokenStore.set(null)
    localStorage.clear()
  })

  it('asks a first question in a new conversation and shows the answer with its sources', async () => {
    let conversations: Conversation[] = []
    let thread: Message[] = []
    const api = backend({
      [`GET ${BASE}`]: () => json(conversations),
      [`POST ${BASE}`]: () => {
        conversations = [{ ...CONVERSATION, title: 'What is the revised budget?' }]
        return json(conversations[0], 201)
      },
      [`GET ${BASE}/c1/messages`]: () => json(thread),
      [`POST ${BASE}/c1/messages`]: () => {
        thread = [question('What is the revised budget?'), ANSWER]
        return json(ANSWER)
      },
    })
    const router = renderPage()
    const user = userEvent.setup()

    expect(await screen.findByText('Ask about this project')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Your question'), 'What is the revised budget?')
    await user.click(screen.getByRole('button', { name: 'Ask' }))

    expect(await screen.findByText('The revised budget is 515,000 EUR.', { selector: 'p' })).toBeInTheDocument()
    expect(screen.getByText('Sources checked')).toBeInTheDocument()
    expect(screen.getByText('AI interpretation')).toBeInTheDocument()
    expect(screen.getByText('Vendor delay')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open steering-minutes.pdf p. 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open risk-register.pdf pp. 1–2' })).toBeInTheDocument()
    expect(screen.getByText(/never changes anything itself/)).toBeInTheDocument()

    expect(body(api.calls(`POST ${BASE}`)[0])).toEqual({ title: 'What is the revised budget?' })
    expect(body(api.calls(`POST ${BASE}/c1/messages`)[0])).toEqual({ question: 'What is the revised budget?' })
    expect(router.state.location.search).toBe('?c=c1')
    expect(screen.getByLabelText('Your question')).toHaveValue('')
  })

  it('opens an existing conversation, sends with Enter and keeps the conversation list', async () => {
    let thread: Message[] = [question('What is the budget?'), ANSWER]
    const api = backend({
      [`GET ${BASE}`]: () => json([CONVERSATION]),
      [`GET ${BASE}/c1/messages`]: () => json(thread),
      [`POST ${BASE}/c1/messages`]: () => {
        thread = [...thread, question('And the sponsor?'), { ...ANSWER, id: 'a2', content: 'Nadia Karim.',
          answer: { ...ANSWER.answer!, summary: 'Nadia Karim.' } }]
        return json(thread[3])
      },
    })
    renderPage('/orgs/o1/projects/p1/ai?c=c1')
    const user = userEvent.setup()

    expect(await screen.findByRole('button', { name: 'What is the budget?', current: true })).toBeInTheDocument()
    await user.type(await screen.findByLabelText('Your question'), 'And the sponsor?{Enter}')

    expect(await screen.findByText('Nadia Karim.', { selector: 'p' })).toBeInTheDocument()
    expect(api.calls(`POST ${BASE}`)).toHaveLength(0)
  })

  it('explains that the AI is busy and keeps the question to try again', async () => {
    backend({
      [`GET ${BASE}`]: () => json([CONVERSATION]),
      [`GET ${BASE}/c1/messages`]: () => json([]),
      [`POST ${BASE}/c1/messages`]: () => problem(503,
        'The AI analyst is answering other questions right now. Try again in a few seconds.', {}, { 'Retry-After': '5' }),
    })
    renderPage('/orgs/o1/projects/p1/ai?c=c1')
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Your question'), 'What is the budget?')
    await user.click(screen.getByRole('button', { name: 'Ask' }))

    expect(await screen.findByText(/answering other questions right now.*try again in about 5 s/)).toBeInTheDocument()
    expect(screen.getByLabelText('Your question')).toHaveValue('What is the budget?')
  })

  it('explains the per-minute question limit and keeps the question', async () => {
    backend({
      [`GET ${BASE}`]: () => json([CONVERSATION]),
      [`GET ${BASE}/c1/messages`]: () => json([]),
      [`POST ${BASE}/c1/messages`]: () => problem(429,
        'You can ask the AI analyst 10 questions per minute. Try again in 12 s.', {}, { 'Retry-After': '12' }),
    })
    renderPage('/orgs/o1/projects/p1/ai?c=c1')
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Your question'), 'And now?')
    await user.click(screen.getByRole('button', { name: 'Ask' }))

    expect(await screen.findByText('You can ask the AI analyst 10 questions per minute. Try again in 12 s.')).toBeInTheDocument()
    expect(screen.getByLabelText('Your question')).toHaveValue('And now?')
  })

  it('shows a stored timeout as such, and flags references the AI invented', async () => {
    const invented: Message = { ...ANSWER, id: 'a2',
      verification: { ...ANSWER.verification!, unverifiedReferences: ['DOC-9'] } }
    const timeout: Message = { ...ANSWER, id: 'a3', status: 'TIMEOUT', answer: null, citations: [], verification: null,
      content: 'The AI analyst took too long to answer this question.' }
    backend({
      [`GET ${BASE}`]: () => json([CONVERSATION]),
      [`GET ${BASE}/c1/messages`]: () => json([question('Q1'), invented, question('Q2'), timeout]),
    })
    renderPage('/orgs/o1/projects/p1/ai?c=c1')

    expect(await screen.findByText(/cited a source it was not given \(\s*DOC-9\)/)).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('took too long')
  })

  it('refuses a question that is too long before sending it', async () => {
    const api = backend({ [`GET ${BASE}`]: () => json([]) })
    renderPage()
    const user = userEvent.setup()

    const box = await screen.findByLabelText('Your question')
    await user.click(box)
    await user.paste('x'.repeat(2001))

    expect(screen.getByText(/2001 \/ 2000 characters/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled()
    expect(api.calls(`POST ${BASE}`)).toHaveLength(0)
  })

  it('deletes a conversation after a confirmation', async () => {
    let conversations = [CONVERSATION]
    const api = backend({
      [`GET ${BASE}`]: () => json(conversations),
      [`DELETE ${BASE}/c1`]: () => {
        conversations = []
        return new Response(null, { status: 204 })
      },
    })
    renderPage()
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Delete What is the budget?' }))
    await user.click(screen.getByRole('button', { name: 'Confirm deleting What is the budget?' }))

    expect(await screen.findByText('No conversation yet.')).toBeInTheDocument()
    expect(api.calls(`DELETE ${BASE}/c1`)).toHaveLength(1)
  })

  it('downloads the cited PDF when a source is clicked', async () => {
    const createUrl = vi.fn(() => 'blob:doc')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() }))
    const api = backend({
      [`GET ${BASE}`]: () => json([CONVERSATION]),
      [`GET ${BASE}/c1/messages`]: () => json([question('Q'), ANSWER]),
      'GET /orgs/o1/projects/p1/documents/d-minutes/content': () =>
        new Response(new Blob(['%PDF-1.4']), { status: 200, headers: { 'Content-Type': 'application/pdf' } }),
    })
    renderPage('/orgs/o1/projects/p1/ai?c=c1')
    const user = userEvent.setup()

    const sources = await screen.findByRole('button', { name: 'Open steering-minutes.pdf p. 1' })
    await user.click(sources)

    await waitFor(() => expect(createUrl).toHaveBeenCalledTimes(1))
    expect(api.calls('GET /orgs/o1/projects/p1/documents/d-minutes/content')).toHaveLength(1)
  })

  it('shows tasks, milestones and the team workload the analyst read, linked to their pages', async () => {
    const fromTools: Message = {
      ...ANSWER,
      id: 'a-tools',
      content: 'ATL-3 is overdue and Beta is at risk.',
      answer: {
        summary: 'ATL-3 is overdue and Beta is at risk.',
        risks: [{ title: 'Beta slips', severity: 'HIGH', explanation: 'Its payment task is late.', evidenceRefs: ['ATL-3', 'M-1'] }],
        evidence: [
          { ref: 'ATL-3', fact: 'Payment API is 4 days overdue.' },
          { ref: 'TEAM', fact: 'Nadia has 27 points for a capacity of 10.' },
          { ref: 'ACTIVITY', fact: 'Nothing was completed this week.' },
        ],
        suggestedActions: [],
        uncertainties: [],
      },
      citations: [
        { ref: 'ATL-3', kind: 'TASK', documentId: null, filename: null, pageFrom: null, pageTo: null, label: 'Payment API', taskId: 't-3' },
        { ref: 'M-1', kind: 'MILESTONE', documentId: null, filename: null, pageFrom: null, pageTo: null, label: 'Beta' },
        { ref: 'TEAM', kind: 'TEAM', documentId: null, filename: null, pageFrom: null, pageTo: null, label: 'Team workload' },
        { ref: 'ACTIVITY', kind: 'ACTIVITY', documentId: null, filename: null, pageFrom: null, pageTo: null, label: 'Recent activity' },
      ],
      verification: { sourcesProvided: 3, citedRefs: ['ATL-3', 'M-1', 'TEAM', 'ACTIVITY'], unverifiedReferences: [], hasEvidence: true, repaired: false },
    }
    backend({
      [`GET ${BASE}`]: () => json([CONVERSATION]),
      [`GET ${BASE}/c1/messages`]: () => json([question('What is at risk?'), fromTools]),
    })
    renderPage('/orgs/o1/projects/p1/ai?c=c1')

    expect(await screen.findByRole('link', { name: 'ATL-3 · Payment API' })).toHaveAttribute('href', '/orgs/o1/projects/p1/tasks?task=t-3')
    expect(screen.getByRole('link', { name: 'M-1 · Beta' })).toHaveAttribute('href', '/orgs/o1/projects/p1/milestones')
    expect(screen.getByRole('link', { name: 'TEAM · Team workload' })).toHaveAttribute('href', '/orgs/o1/projects/p1/analytics')
    expect(screen.getByRole('link', { name: 'ACTIVITY · Recent activity' })).toHaveAttribute('href', '/orgs/o1/projects/p1/activity')
    expect(screen.getByText('[ATL-3 Payment API] [M-1 Beta]')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Open ATL-3/ })).not.toBeInTheDocument()
  })
})
