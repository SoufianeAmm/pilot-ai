import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { tokenStore } from '../../api/tokenStore'
import { routes } from '../../app/router'
import { json, mockApi, problem } from '../../test/mockApi'
import { AuthProvider } from '../auth/AuthProvider'
import type { Organization } from '../orgs/orgApi'
import type { Project } from '../projects/projectApi'
import type { SnapshotPoint, Summary, Trend, Workload } from './analyticsApi'

const ORG: Organization = {
  id: 'o1', name: 'Acme', slug: 'acme', timeZone: 'UTC', role: 'MEMBER', createdAt: '2026-11-01T00:00:00Z', version: 0,
}

const PROJECT: Project = {
  id: 'p1', orgId: 'o1', key: 'ATL', name: 'Atlas', description: null, status: 'ACTIVE', startDate: null,
  targetDate: null, createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z', version: 0,
}

const SUMMARY: Summary = {
  source: 'CALCULATED', projectId: 'p1', asOf: '2026-12-21',
  tasks: { total: 10, done: 4, open: 6, overdue: 2, blocked: 1, completionRatio: 0.4 },
  milestones: { open: 1, overdue: 0, upcoming: [{ id: 'm1', name: 'Beta release', dueDate: '2027-01-15' }] },
  health: {
    score: 62, band: 'AMBER',
    factors: [
      { name: 'overdue', ratio: 0.33, weight: 35, penalty: 11.7 },
      { name: 'blocked', ratio: 0.17, weight: 25, penalty: 4.2 },
      { name: 'scheduleSlip', ratio: 0, weight: 25, penalty: 0 },
      { name: 'overload', ratio: 0.5, weight: 15, penalty: 7.5 },
    ],
  },
}

const WORKLOAD: Workload = {
  source: 'CALCULATED', projectId: 'p1', asOf: '2026-12-21', unassignedOpenTasks: 2,
  members: [
    { userId: 'u1', displayName: 'Nadia', openTasks: 4, openEstimatePoints: 24, overdueTasks: 2, weeklyCapacityPoints: 20, overloaded: true },
    { userId: 'u2', displayName: 'Omar', openTasks: 2, openEstimatePoints: 5, overdueTasks: 0, weeklyCapacityPoints: 20, overloaded: false },
  ],
}

function trend(points: SnapshotPoint[]): Trend {
  return { source: 'CALCULATED', projectId: 'p1', days: 30, points }
}

function point(date: string, healthScore: number): SnapshotPoint {
  return { date, totalTasks: 10, doneTasks: 4, overdueTasks: 2, blockedTasks: 1, healthScore }
}

const TREND = 'GET /orgs/o1/projects/p1/analytics/trend?days=30'
const SNAPSHOT = 'POST /orgs/o1/projects/p1/analytics/snapshots'

function backend(extra: Record<string, (init: RequestInit) => Response> = {}) {
  return mockApi({
    'POST /auth/refresh': () => json({ accessToken: 'token', expiresIn: 900, tokenType: 'Bearer' }),
    'GET /me': () => json({ id: 'u-me', email: 'me@example.com', displayName: 'Ahmed' }),
    'GET /meta': () => json({ name: 'flowpilot', version: '0.1.0', instance: 'test' }),
    'GET /orgs': () => json([ORG]),
    'GET /orgs/o1': () => json(ORG),
    'GET /orgs/o1/projects/p1': () => json(PROJECT),
    'GET /orgs/o1/projects/p1/analytics/summary': () => json(SUMMARY),
    'GET /orgs/o1/projects/p1/analytics/workload': () => json(WORKLOAD),
    [TREND]: () => json(trend([])),
    ...extra,
  })
}

function renderApp() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(routes, { initialEntries: ['/orgs/o1/projects/p1/analytics'] })
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  )
}

describe('project analytics', () => {
  beforeEach(() => {
    tokenStore.set(null)
    localStorage.clear()
  })

  it('explains the risks with the AI on request, with sources and a way to follow up', async () => {
    const asked: string[] = []
    backend({
      'POST /orgs/o1/projects/p1/ai/conversations': () => json({
        id: 'c9', projectId: 'p1', title: 'Risk explanation', createdAt: '2026-12-22T10:00:00Z', updatedAt: '2026-12-22T10:00:00Z',
      }, 201),
      'POST /orgs/o1/projects/p1/ai/conversations/c9/messages': (init) => {
        asked.push(JSON.parse(String(init.body)).question)
        return json({
          id: 'a9', role: 'ASSISTANT', content: 'ATL-3 is late and blocks the beta.', status: 'OK',
          model: 'qwen3:4b-instruct', createdAt: '2026-12-22T10:00:30Z',
          answer: {
            summary: 'ATL-3 is late and blocks the beta.',
            risks: [{ title: 'Beta slips', severity: 'HIGH', explanation: 'Its payment task is late.', evidenceRefs: ['ATL-3'] }],
            evidence: [{ ref: 'ATL-3', fact: 'Payment API is 4 days overdue.' }],
            suggestedActions: [], uncertainties: [],
          },
          citations: [{ ref: 'ATL-3', kind: 'TASK', documentId: null, filename: null, pageFrom: null, pageTo: null, label: 'Payment API', taskId: 't3' }],
          verification: { sourcesProvided: 2, citedRefs: ['ATL-3'], unverifiedReferences: [], hasEvidence: true, repaired: false },
        })
      },
    })
    renderApp()
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Explain the risks' }))

    expect(await screen.findByText('ATL-3 is late and blocks the beta.')).toBeInTheDocument()
    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatch(/main risks of this project/)
    expect(screen.getByRole('link', { name: 'ATL-3 · Payment API' })).toHaveAttribute('href', '/orgs/o1/projects/p1/tasks?task=t3')
    expect(screen.getByRole('link', { name: 'Ask a follow-up in the AI analyst' })).toHaveAttribute('href', '/orgs/o1/projects/p1/ai?c=c9')
    expect(screen.getByRole('button', { name: 'Explain again' })).toBeInTheDocument()
  })

  it('shows the analyst being busy in the risk panel', async () => {
    backend({
      'POST /orgs/o1/projects/p1/ai/conversations': () => json({
        id: 'c9', projectId: 'p1', title: 'Risk explanation', createdAt: '2026-12-22T10:00:00Z', updatedAt: '2026-12-22T10:00:00Z',
      }, 201),
      'POST /orgs/o1/projects/p1/ai/conversations/c9/messages': () => problem(503,
        'The AI analyst is answering other questions right now. Try again in a few seconds.', {}, { 'Retry-After': '5' }),
    })
    renderApp()
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Explain the risks' }))

    expect(await screen.findByText(/answering other questions right now.*try again in about 5 s/)).toBeInTheDocument()
  })

  it('shows the score, its band and what lowers it', async () => {
    backend()
    renderApp()

    expect(await screen.findByLabelText('Health score')).toHaveTextContent('62')
    expect(screen.getByText('At risk')).toBeInTheDocument()
    const factors = within(screen.getByRole('list', { name: 'What lowers the score' }))
    expect(factors.getByText('Overdue tasks (33%)')).toBeInTheDocument()
    expect(factors.getByText('−12 pts')).toBeInTheDocument()
    expect(factors.getByText('no impact')).toBeInTheDocument()
    expect(screen.getByText('Beta release')).toBeInTheDocument()
  })

  it('shows the workload and flags an overloaded member', async () => {
    backend()
    renderApp()

    expect(await screen.findByText('Nadia')).toBeInTheDocument()
    expect(screen.getByText(/24 pts of 20 \(120%\)/)).toBeInTheDocument()
    expect(screen.getAllByText('Overloaded')).toHaveLength(1)
    expect(screen.getByText('2 open tasks have no assignee.')).toBeInTheDocument()
  })

  it('explains that the trend starts with the first snapshot', async () => {
    backend()
    renderApp()

    expect(await screen.findByText(/no snapshot yet/i)).toBeInTheDocument()
  })

  it('draws the trend once there are snapshots', async () => {
    backend({ [TREND]: () => json(trend([point('2026-12-19', 70), point('2026-12-20', 66), point('2026-12-21', 62)])) })
    renderApp()

    expect(await screen.findByRole('img', { name: 'Health score from 19 Dec to 21 Dec' })).toBeInTheDocument()
  })

  it('saves a snapshot and reloads the trend', async () => {
    let points: SnapshotPoint[] = []
    const api = backend({
      [TREND]: () => json(trend(points)),
      [SNAPSHOT]: () => {
        points = [point('2026-12-21', 62)]
        return json(points[0], 201)
      },
    })
    renderApp()
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: "Save today's snapshot" }))

    expect(await screen.findByText("Today's snapshot was saved.")).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: /health score/i })).toBeInTheDocument()
    expect(api.calls(SNAPSHOT)).toHaveLength(1)
  })

  it('shows why a snapshot could not be saved', async () => {
    backend({ [SNAPSHOT]: () => problem(403, 'You do not have permission to perform this action.') })
    renderApp()
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: "Save today's snapshot" }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/do not have permission/i)
  })
})
