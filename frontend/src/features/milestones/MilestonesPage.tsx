import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { errorMessage, isConflict, isNotFound } from '../../api/errors'
import { Badge } from '../../components/Badge'
import { Button, FormAlert, TextField } from '../../components/form'
import { useCurrentOrg } from '../orgs/orgContext'
import { useProject } from '../projects/queries'
import { milestoneApi, type Milestone } from './milestoneApi'
import { milestoneKeys, useMilestones } from './queries'
import { useProjectPermissions } from '../tasks/useProjectRole'

/** The milestones of one project: create, rename, set a due date, complete and reopen. */
export function MilestonesPage() {
  const org = useCurrentOrg()
  const { projectId = '' } = useParams()
  const project = useProject(org.id, projectId)
  const permissions = useProjectPermissions(projectId)
  const milestones = useMilestones(org.id, projectId)
  const [actionError, setActionError] = useState<string | undefined>()
  const queryClient = useQueryClient()

  const refresh = () => {
    setActionError(undefined)
    return queryClient.invalidateQueries({ queryKey: milestoneKeys.all(org.id, projectId) })
  }

  const complete = useMutation({
    mutationFn: (milestone: Milestone) => milestoneApi.complete(org.id, projectId, milestone.id, milestone.version),
    onSuccess: refresh,
    onError: (error) => {
      setActionError(
        isConflict(error)
          ? 'Someone changed this milestone just now. The list was refreshed; try again.'
          : errorMessage(error),
      )
      return refresh()
    },
  })

  const reopen = useMutation({
    mutationFn: (milestone: Milestone) => milestoneApi.reopen(org.id, projectId, milestone.id, milestone.version),
    onSuccess: refresh,
    onError: (error) => {
      setActionError(
        isConflict(error)
          ? 'Someone changed this milestone just now. The list was refreshed; try again.'
          : errorMessage(error),
      )
      return refresh()
    },
  })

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

  const canManage = permissions.canManageMilestones

  return (
    <div className="space-y-6">
      <div>
        <Link to={`/orgs/${org.id}/projects`} className="text-sm font-medium text-indigo-600 hover:underline">
          All projects
        </Link>
        <h2 className="mt-1 text-xl font-semibold">{project.data.name} · Milestones</h2>
      </div>

      {!canManage && (
        <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
          Only project managers can create or change milestones. You can read them here.
        </p>
      )}

      {actionError && <FormAlert>{actionError}</FormAlert>}

      {canManage && (
        <NewMilestoneForm
          orgId={org.id}
          projectId={projectId}
          onCreated={refresh}
        />
      )}

      <section aria-labelledby="milestones-heading" className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 id="milestones-heading" className="font-semibold">Milestones</h2>
        </div>
        {milestones.isPending && <p role="status" className="px-5 py-6 text-sm text-slate-500">Loading milestones…</p>}
        {milestones.isError && <div className="p-5"><FormAlert>{errorMessage(milestones.error)}</FormAlert></div>}
        {milestones.data && milestones.data.length === 0 && (
          <p className="px-5 py-6 text-sm text-slate-500">
            No milestone yet.{canManage ? ' Create the first one above.' : ''}
          </p>
        )}
        {milestones.data && milestones.data.length > 0 && (
          <ul className="divide-y divide-slate-100">
            {milestones.data.map((milestone) => (
              <MilestoneRow
                key={milestone.id}
                milestone={milestone}
                orgId={org.id}
                projectId={projectId}
                canManage={canManage}
                onComplete={() => complete.mutate(milestone)}
                onReopen={() => reopen.mutate(milestone)}
                statePending={complete.isPending || reopen.isPending}
                onChanged={refresh}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

interface NewMilestoneFormProps {
  orgId: string
  projectId: string
  onCreated: () => void
}

function NewMilestoneForm({ orgId, projectId, onCreated }: NewMilestoneFormProps) {
  const [name, setName] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [problem, setProblem] = useState<string | undefined>()
  const queryClient = useQueryClient()

  const create = useMutation({
    mutationFn: () => milestoneApi.create(orgId, projectId, { name: name.trim(), dueDate: dueDate || undefined }),
    onSuccess: () => {
      setName('')
      setDueDate('')
      setProblem(undefined)
      queryClient.invalidateQueries({ queryKey: milestoneKeys.all(orgId, projectId) })
      onCreated()
    },
    onError: (error) => setProblem(errorMessage(error)),
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setProblem('Give the milestone a name.')
      return
    }
    create.mutate()
  }

  return (
    <section aria-labelledby="new-milestone-heading" className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 id="new-milestone-heading" className="font-semibold">New milestone</h2>
      <form onSubmit={submit} className="mt-3 flex flex-wrap items-end gap-3">
        <TextField
          label="Name"
          value={name}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
          error={problem}
          className="w-64"
        />
        <TextField
          label="Due date"
          type="date"
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
          className="w-48"
        />
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? 'Creating…' : 'Create milestone'}
        </Button>
      </form>
    </section>
  )
}

interface MilestoneRowProps {
  milestone: Milestone
  orgId: string
  projectId: string
  canManage: boolean
  onComplete: () => void
  onReopen: () => void
  statePending: boolean
  onChanged: () => void
}

function MilestoneRow({ milestone, orgId, projectId, canManage, onComplete, onReopen, statePending, onChanged }: MilestoneRowProps) {
  const [editing, setEditing] = useState(false)

  if (editing) {
    return (
      <EditMilestoneForm
        milestone={milestone}
        orgId={orgId}
        projectId={projectId}
        onCancel={() => setEditing(false)}
        onSaved={() => {
          setEditing(false)
          onChanged()
        }}
      />
    )
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
      <div className="min-w-0">
        <p className="font-medium">
          <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-600">
            M-{milestone.number}
          </span>
          {milestone.name}
        </p>
        <p className="text-xs text-slate-500">{milestone.dueDate ? `Due ${milestone.dueDate}` : 'No due date'}</p>
      </div>
      <div className="flex items-center gap-3">
        {milestone.status === 'OPEN' ? (
          <Badge classes="bg-amber-100 text-amber-800">Open</Badge>
        ) : (
          <Badge classes="bg-emerald-100 text-emerald-800">Completed</Badge>
        )}
        {canManage && (
          <>
            <Button variant="secondary" onClick={() => setEditing(true)} aria-label={`Edit milestone M-${milestone.number}`}>
              Edit
            </Button>
            {milestone.status === 'OPEN' ? (
              <Button variant="secondary" onClick={onComplete} disabled={statePending} aria-label={`Complete milestone M-${milestone.number}`}>
                Complete
              </Button>
            ) : (
              <Button variant="secondary" onClick={onReopen} disabled={statePending} aria-label={`Reopen milestone M-${milestone.number}`}>
                Reopen
              </Button>
            )}
          </>
        )}
      </div>
    </li>
  )
}

interface EditMilestoneFormProps {
  milestone: Milestone
  orgId: string
  projectId: string
  onCancel: () => void
  onSaved: () => void
}

function EditMilestoneForm({ milestone, orgId, projectId, onCancel, onSaved }: EditMilestoneFormProps) {
  const [name, setName] = useState(milestone.name)
  const [dueDate, setDueDate] = useState(milestone.dueDate ?? '')
  const [problem, setProblem] = useState<string | undefined>()

  const save = useMutation({
    mutationFn: () => {
      // Null means "leave unchanged" on the backend; only send what really changed.
      const changes: { name?: string; dueDate?: string; version: number } = { version: milestone.version }
      if (name.trim() !== milestone.name) {
        changes.name = name.trim()
      }
      if (dueDate !== (milestone.dueDate ?? '')) {
        changes.dueDate = dueDate || undefined
      }
      return milestoneApi.update(orgId, projectId, milestone.id, changes)
    },
    onSuccess: onSaved,
    onError: (error) => {
      setProblem(
        isConflict(error)
          ? 'Someone changed this milestone just now. Close and reopen it to get the latest version.'
          : errorMessage(error),
      )
    },
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setProblem('Give the milestone a name.')
      return
    }
    save.mutate()
  }

  return (
    <li className="px-5 py-4">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        {problem && <div className="w-full"><FormAlert>{problem}</FormAlert></div>}
        <TextField
          label={`Name (M-${milestone.number})`}
          value={name}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
          className="w-64"
        />
        <TextField
          label="Due date"
          type="date"
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
          hint={milestone.dueDate ? 'A set due date cannot be removed, only changed.' : undefined}
          className="w-48"
        />
        <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
      </form>
    </li>
  )
}
