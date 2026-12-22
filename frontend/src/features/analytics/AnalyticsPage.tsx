import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { errorMessage, isNotFound } from '../../api/errors'
import { Button, FormAlert, SuccessNote } from '../../components/form'
import { useCurrentOrg } from '../orgs/orgContext'
import { useProject } from '../projects/queries'
import { RiskExplanationPanel } from '../ai/RiskExplanationPanel'
import { analyticsApi, type Summary, type Trend, type Workload } from './analyticsApi'
import {
  BAND_CLASSES, BAND_LABEL, FACTOR_LABEL, loadRatio, penaltyLabel, percent, shortDate,
} from './analyticsFormat'
import { analyticsKeys, useSummary, useTrend, useWorkload } from './queries'
import { TrendChart } from './TrendChart'

/** The calculated health of one project: score, tasks, workload per member and the trend. */
export function AnalyticsPage() {
  const org = useCurrentOrg()
  const { projectId = '' } = useParams()
  const project = useProject(org.id, projectId)

  if (project.isPending) {
    return <p role="status" className="py-8 text-center text-sm text-slate-500">Loading project…</p>
  }
  if (project.isError) {
    return (
      <div className="mx-auto max-w-md space-y-4 py-8 text-center">
        <h2 className="text-xl font-semibold">
          {isNotFound(project.error) ? 'Project not found' : 'Could not load the project'}
        </h2>
        {!isNotFound(project.error) && <FormAlert>{errorMessage(project.error)}</FormAlert>}
        <Link to={`/orgs/${org.id}/projects`} className="text-sm font-medium text-indigo-600 hover:underline">
          Back to the projects
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <Link to={`/orgs/${org.id}/projects`} className="text-sm font-medium text-indigo-600 hover:underline">
          All projects
        </Link>
        <h2 className="mt-1 text-xl font-semibold">{project.data.name} · Analytics</h2>
        <p className="text-sm text-slate-500">
          Every figure here is calculated from the project data. Only the AI risk explanation is written by the AI.
        </p>
      </div>
      <SummarySection orgId={org.id} projectId={projectId} />
      <RiskExplanationPanel orgId={org.id} projectId={projectId} />
      <WorkloadSection orgId={org.id} projectId={projectId} />
      <TrendSection orgId={org.id} projectId={projectId} />
    </div>
  )
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  const id = `panel-${title.toLowerCase().replace(/\s+/g, '-')}`
  return (
    <section aria-labelledby={id} className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 id={id} className="font-semibold">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  )
}

function SummarySection({ orgId, projectId }: { orgId: string; projectId: string }) {
  const summary = useSummary(orgId, projectId)
  return (
    <Panel title="Health">
      {summary.isPending && <p role="status" className="text-sm text-slate-500">Loading…</p>}
      {summary.isError && <FormAlert>{errorMessage(summary.error)}</FormAlert>}
      {summary.data && <SummaryBody summary={summary.data} />}
    </Panel>
  )
}

function SummaryBody({ summary }: { summary: Summary }) {
  const { health, tasks, milestones } = summary
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        <p className="text-4xl font-semibold" aria-label="Health score">{health.score}</p>
        <span className={`rounded-full px-3 py-1 text-sm font-medium ${BAND_CLASSES[health.band]}`}>
          {BAND_LABEL[health.band]}
        </span>
        <p className="text-sm text-slate-500">out of 100, on {shortDate(summary.asOf)}</p>
      </div>

      <ul aria-label="What lowers the score" className="space-y-1 text-sm">
        {health.factors.map((factor) => (
          <li key={factor.name} className="flex justify-between gap-3">
            <span>{FACTOR_LABEL[factor.name]} ({percent(factor.ratio)})</span>
            <span className="text-slate-500">{penaltyLabel(factor.penalty)}</span>
          </li>
        ))}
      </ul>

      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
        <Figure label="Tasks" value={tasks.total} />
        <Figure label="Done" value={`${tasks.done} (${percent(tasks.completionRatio)})`} />
        <Figure label="Open" value={tasks.open} />
        <Figure label="Overdue" value={tasks.overdue} />
        <Figure label="Blocked" value={tasks.blocked} />
      </dl>

      <div>
        <h3 className="text-sm font-medium">Upcoming milestones</h3>
        {milestones.upcoming.length === 0 ? (
          <p className="mt-1 text-sm text-slate-500">No open milestone.</p>
        ) : (
          <ul className="mt-1 text-sm">
            {milestones.upcoming.map((milestone) => (
              <li key={milestone.id} className="flex justify-between gap-3">
                <span>{milestone.name}</span>
                <span className="text-slate-500">{shortDate(milestone.dueDate)}</span>
              </li>
            ))}
          </ul>
        )}
        {milestones.overdue > 0 && (
          <p className="mt-1 text-sm text-red-700">{milestones.overdue} overdue</p>
        )}
      </div>
    </div>
  )
}

function Figure({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-md bg-slate-50 p-3">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 font-medium">{value}</dd>
    </div>
  )
}

function WorkloadSection({ orgId, projectId }: { orgId: string; projectId: string }) {
  const workload = useWorkload(orgId, projectId)
  return (
    <Panel title="Workload">
      {workload.isPending && <p role="status" className="text-sm text-slate-500">Loading…</p>}
      {workload.isError && <FormAlert>{errorMessage(workload.error)}</FormAlert>}
      {workload.data && <WorkloadBody workload={workload.data} />}
    </Panel>
  )
}

function WorkloadBody({ workload }: { workload: Workload }) {
  if (workload.members.length === 0) {
    return <p className="text-sm text-slate-500">No member on this project yet.</p>
  }
  return (
    <div className="space-y-3">
      <ul className="divide-y divide-slate-100">
        {workload.members.map((member) => {
          const ratio = loadRatio(member.openEstimatePoints, member.weeklyCapacityPoints)
          return (
            <li key={member.userId} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
              <span className="font-medium">{member.displayName}</span>
              <span className="text-slate-600">
                {member.openTasks} open · {member.overdueTasks} overdue · {member.openEstimatePoints} pts
                {ratio !== null && ` of ${member.weeklyCapacityPoints} (${percent(ratio)})`}
              </span>
              {member.overloaded && (
                <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-700">
                  Overloaded
                </span>
              )}
            </li>
          )
        })}
      </ul>
      {workload.unassignedOpenTasks > 0 && (
        <p className="text-sm text-slate-600">{workload.unassignedOpenTasks} open tasks have no assignee.</p>
      )}
    </div>
  )
}

function TrendSection({ orgId, projectId }: { orgId: string; projectId: string }) {
  const trend = useTrend(orgId, projectId)
  const queryClient = useQueryClient()
  const [saved, setSaved] = useState(false)
  const [problem, setProblem] = useState<string>()

  const snapshot = useMutation({
    mutationFn: () => analyticsApi.takeSnapshot(orgId, projectId),
    onMutate: () => {
      setSaved(false)
      setProblem(undefined)
    },
    onSuccess: () => {
      setSaved(true)
      return queryClient.invalidateQueries({ queryKey: analyticsKeys.trend(orgId, projectId) })
    },
    onError: (error) => setProblem(errorMessage(error)),
  })

  return (
    <Panel title="Trend">
      {trend.isPending && <p role="status" className="text-sm text-slate-500">Loading…</p>}
      {trend.isError && <FormAlert>{errorMessage(trend.error)}</FormAlert>}
      {trend.data && <TrendBody trend={trend.data} />}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={() => snapshot.mutate()} disabled={snapshot.isPending}>
          {snapshot.isPending ? 'Saving…' : "Save today's snapshot"}
        </Button>
        {saved && <SuccessNote>Today's snapshot was saved.</SuccessNote>}
      </div>
      {problem && <div className="mt-2"><FormAlert>{problem}</FormAlert></div>}
    </Panel>
  )
}

function TrendBody({ trend }: { trend: Trend }) {
  if (trend.points.length === 0) {
    return (
      <p className="text-sm text-slate-500">
        No snapshot yet. Save one today and the curve will build up day after day.
      </p>
    )
  }
  return (
    <div className="space-y-2">
      <TrendChart points={trend.points} />
      <p className="text-xs text-slate-500">
        Health score over the last {trend.days} days. The dotted line marks 75, the limit for "on track".
      </p>
    </div>
  )
}
