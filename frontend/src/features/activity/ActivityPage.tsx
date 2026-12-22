import { Link, useParams } from 'react-router'
import { errorMessage, isNotFound } from '../../api/errors'
import { Button, FormAlert } from '../../components/form'
import { useCurrentOrg } from '../orgs/orgContext'
import { useProject } from '../projects/queries'
import { activityTypeLabel, relativeTime } from '../tasks/taskFormat'
import { useActivity } from './queries'

const TYPE_CLASSES: Record<string, string> = {
  TASK_CREATED: 'bg-sky-100 text-sky-800',
  TASK_STATUS_CHANGED: 'bg-amber-100 text-amber-800',
  TASK_DELETED: 'bg-red-100 text-red-700',
  TASK_DEPENDENCY_ADDED: 'bg-violet-100 text-violet-800',
  MEMBER_ADDED: 'bg-emerald-100 text-emerald-800',
  MEMBER_REMOVED: 'bg-orange-100 text-orange-800',
  MILESTONE_COMPLETED: 'bg-emerald-100 text-emerald-800',
}

/** The project activity feed, built by the backend from domain events. Newest first. */
export function ActivityPage() {
  const org = useCurrentOrg()
  const { projectId = '' } = useParams()
  const project = useProject(org.id, projectId)
  const feed = useActivity(org.id, projectId)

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

  const rows = feed.data?.pages.flat() ?? []

  return (
    <div className="space-y-6">
      <div>
        <Link to={`/orgs/${org.id}/projects`} className="text-sm font-medium text-indigo-600 hover:underline">
          All projects
        </Link>
        <h2 className="mt-1 text-xl font-semibold">{project.data.name} · Activity</h2>
        <p className="mt-1 text-sm text-slate-500">
          Every task, membership and milestone change of this project, newest first.
        </p>
      </div>

      <section aria-labelledby="activity-heading" className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 id="activity-heading" className="font-semibold">Activity feed</h2>
        </div>
        {feed.isPending && <p role="status" className="px-5 py-6 text-sm text-slate-500">Loading activity…</p>}
        {feed.isError && <div className="p-5"><FormAlert>{errorMessage(feed.error)}</FormAlert></div>}
        {rows.length === 0 && !feed.isPending && !feed.isError && (
          <p className="px-5 py-6 text-sm text-slate-500">
            Nothing has happened yet. Events appear as soon as tasks, members or milestones change.
          </p>
        )}
        {rows.length > 0 && (
          <ol className="divide-y divide-slate-100">
            {rows.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${TYPE_CLASSES[item.type] ?? 'bg-slate-100 text-slate-700'}`}
                >
                  {activityTypeLabel(item.type)}
                </span>
                <p className="min-w-0 flex-1 text-sm text-slate-700">{item.summary}</p>
                <p className="text-xs text-slate-500">
                  {item.actorName ? `${item.actorName} · ` : ''}
                  {relativeTime(item.createdAt)}
                </p>
              </li>
            ))}
          </ol>
        )}
        {feed.hasNextPage && (
          <div className="border-t border-slate-100 px-5 py-3">
            <Button
              variant="secondary"
              onClick={() => feed.fetchNextPage()}
              disabled={feed.isFetchingNextPage}
            >
              {feed.isFetchingNextPage ? 'Loading…' : 'Load older events'}
            </Button>
          </div>
        )}
      </section>
    </div>
  )
}
