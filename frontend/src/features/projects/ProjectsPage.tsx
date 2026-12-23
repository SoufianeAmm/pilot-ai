import { useState } from 'react'
import { Link } from 'react-router'
import { errorMessage } from '../../api/errors'
import { Button, FormAlert } from '../../components/form'
import { useCurrentOrg } from '../orgs/orgContext'
import type { ProjectStatus } from './projectApi'
import { NewProjectForm } from './NewProjectForm'
import { useProjects } from './queries'

const STATUS_LABELS: Record<ProjectStatus, string> = {
  PLANNED: 'Planned',
  ACTIVE: 'Active',
  ON_HOLD: 'On hold',
  COMPLETED: 'Completed',
  ARCHIVED: 'Archived',
}

/** Organization roles allowed to create projects (the backend's PROJECT_CREATE permission). */
const CAN_CREATE = new Set(['OWNER', 'ADMIN', 'PROJECT_MANAGER'])

/** The projects of the organization, each with links to its pages, and a form to add one. */
export function ProjectsPage() {
  const org = useCurrentOrg()
  const projects = useProjects(org.id)
  const [creating, setCreating] = useState(false)
  const canCreate = CAN_CREATE.has(org.role)

  return (
    <section aria-labelledby="projects-heading" className="rounded-lg border border-slate-200 bg-white">
      <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <h2 id="projects-heading" className="font-semibold">Projects</h2>
        <div className="flex items-center gap-4">
          {projects.data && <p className="text-sm text-slate-500">{projects.data.totalElements} in total</p>}
          {canCreate && !creating && <Button onClick={() => setCreating(true)}>New project</Button>}
        </div>
      </div>
      {creating && <NewProjectForm orgId={org.id} onCancel={() => setCreating(false)} />}
      {projects.isPending && <p role="status" className="px-5 py-6 text-sm text-slate-500">Loading projects…</p>}
      {projects.isError && <div className="p-5"><FormAlert>{errorMessage(projects.error)}</FormAlert></div>}
      {projects.data && projects.data.items.length === 0 && (
        <p className="px-5 py-6 text-sm text-slate-500">
          There are no projects in this organization yet.
          {canCreate ? ' Click New project to add the first one.' : ' Ask an owner, an admin or a project manager to create one.'}
        </p>
      )}
      {projects.data && projects.data.items.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {projects.data.items.map((project) => (
            <li key={project.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div className="min-w-0">
                <p className="truncate font-medium">
                  <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-600">{project.key}</span>
                  {project.name}
                </p>
                <p className="text-xs text-slate-500">{STATUS_LABELS[project.status]}</p>
              </div>
              <div className="flex flex-wrap gap-4">
                <Link
                  to={`${project.id}/tasks`}
                  className="text-sm font-medium text-indigo-600 hover:underline"
                  aria-label={`Tasks of ${project.name}`}
                >
                  Tasks
                </Link>
                <Link
                  to={`${project.id}/milestones`}
                  className="text-sm font-medium text-indigo-600 hover:underline"
                  aria-label={`Milestones of ${project.name}`}
                >
                  Milestones
                </Link>
                <Link
                  to={`${project.id}/activity`}
                  className="text-sm font-medium text-indigo-600 hover:underline"
                  aria-label={`Activity of ${project.name}`}
                >
                  Activity
                </Link>
                <Link
                  to={`${project.id}/analytics`}
                  className="text-sm font-medium text-indigo-600 hover:underline"
                  aria-label={`Analytics of ${project.name}`}
                >
                  Analytics
                </Link>
                <Link
                  to={`${project.id}/documents`}
                  className="text-sm font-medium text-indigo-600 hover:underline"
                  aria-label={`Documents of ${project.name}`}
                >
                  Documents
                </Link>
                <Link
                  to={`${project.id}/ai`}
                  className="text-sm font-medium text-indigo-600 hover:underline"
                  aria-label={`AI analyst of ${project.name}`}
                >
                  AI analyst
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
