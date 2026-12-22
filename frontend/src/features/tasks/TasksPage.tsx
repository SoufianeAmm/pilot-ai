import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { errorMessage, isConflict, isNotFound } from '../../api/errors'
import { ApiError } from '../../api/client'
import { Badge } from '../../components/Badge'
import { Button, FormAlert, SelectField, SuccessNote, TextField } from '../../components/form'
import { useCurrentOrg } from '../orgs/orgContext'
import { useProject } from '../projects/queries'
import { useMilestones } from '../milestones/queries'
import { TaskBoard } from './TaskBoard'
import { TaskDetail } from './TaskDetail'
import {
  PRIORITY_CLASSES,
  PRIORITY_LABELS,
  STATUS_CLASSES,
  STATUS_LABELS,
  assigneeName,
  milestoneLabel,
  priorityOptions,
  statusOptions,
} from './taskFormat'
import { taskApi, type Task, type TaskFilters, type TaskPriority, type TaskStatus } from './taskApi'
import { taskKeys, useTask, useTasks } from './queries'
import { useProjectPermissions } from './useProjectRole'

type ViewMode = 'list' | 'board'

/** The tasks of one project: list and kanban board, with filters, creation and task details. */
export function TasksPage() {
  const org = useCurrentOrg()
  const { projectId = '' } = useParams()
  const project = useProject(org.id, projectId)
  const permissions = useProjectPermissions(projectId)

  const [view, setView] = useState<ViewMode>('list')
  const [statusFilter, setStatusFilter] = useState('')
  const [assigneeFilter, setAssigneeFilter] = useState('')
  const [milestoneFilter, setMilestoneFilter] = useState('')
  const [page, setPage] = useState(0)
  const [creating, setCreating] = useState(false)
  const [selected, setSelected] = useState<Task | null>(null)
  const [actionError, setActionError] = useState<string | undefined>()

  // ?task=<id> opens that task directly (links from the AI analyst's sources)
  const [searchParams, setSearchParams] = useSearchParams()
  const linkedTaskId = searchParams.get('task')
  const linkedTask = useTask(org.id, projectId, linkedTaskId)
  const opened = selected ?? (linkedTaskId ? linkedTask.data ?? null : null)
  const closeTask = () => {
    setSelected(null)
    if (linkedTaskId) {
      setSearchParams((params) => {
        params.delete('task')
        return params
      })
    }
  }

  const filters: TaskFilters = {
    status: (statusFilter || undefined) as TaskStatus | undefined,
    assigneeId: assigneeFilter || undefined,
    milestoneId: milestoneFilter || undefined,
  }
  const tasks = useTasks(org.id, projectId, filters, page)
  const milestones = useMilestones(org.id, projectId)
  const queryClient = useQueryClient()

  const invalidateTasks = () => {
    setActionError(undefined)
    return queryClient.invalidateQueries({ queryKey: taskKeys.all(org.id, projectId) })
  }

  const changeStatus = useMutation({
    mutationFn: ({ task, status }: { task: Task; status: TaskStatus }) =>
      taskApi.changeStatus(org.id, projectId, task.id, status, task.version),
    onSuccess: (updated) => {
      setActionError(undefined)
      setSelected((current) => (current?.id === updated.id ? updated : current))
      return queryClient.invalidateQueries({ queryKey: taskKeys.all(org.id, projectId) })
    },
    onError: (error) => {
      setActionError(
        isConflict(error)
          ? 'Someone changed this task just now. The board was refreshed; try again.'
          : errorMessage(error),
      )
      return queryClient.invalidateQueries({ queryKey: taskKeys.all(org.id, projectId) })
    },
  })

  const removeTask = useMutation({
    mutationFn: (task: Task) => taskApi.remove(org.id, projectId, task.id),
    onSuccess: () => {
      closeTask()
      return invalidateTasks()
    },
    onError: (error) => setActionError(errorMessage(error)),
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

  const assigneeChoices = [
    { value: '', label: 'Everyone' },
    ...permissions.members.map((member) => ({ value: member.userId, label: member.displayName })),
  ]
  const milestoneChoices = [
    { value: '', label: 'All milestones' },
    ...(milestones.data ?? []).map((milestone) => ({
      value: milestone.id,
      label: `M-${milestone.number} · ${milestone.name}`,
    })),
  ]
  const viewTabs: { mode: ViewMode; label: string }[] = [
    { mode: 'list', label: 'List' },
    { mode: 'board', label: 'Board' },
  ]

  return (
    <div className="space-y-6">
      <div>
        <Link to={`/orgs/${org.id}/projects`} className="text-sm font-medium text-indigo-600 hover:underline">
          All projects
        </Link>
        <h2 className="mt-1 text-xl font-semibold">{project.data.name} · Tasks</h2>
      </div>

      {!permissions.canEditTasks && (
        <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
          You have read-only access to this project.
        </p>
      )}

      {actionError && <FormAlert>{actionError}</FormAlert>}
      {linkedTaskId && linkedTask.isError && (
        <FormAlert>The linked task no longer exists, or you can't see it.</FormAlert>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <SelectField
            label="Status"
            className="w-40"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value)
              setPage(0)
            }}
            options={[{ value: '', label: 'All statuses' }, ...statusOptions()]}
          />
          <SelectField
            label="Assignee"
            className="w-44"
            value={assigneeFilter}
            onChange={(event) => {
              setAssigneeFilter(event.target.value)
              setPage(0)
            }}
            options={assigneeChoices}
          />
          <SelectField
            label="Milestone"
            className="w-48"
            value={milestoneFilter}
            onChange={(event) => {
              setMilestoneFilter(event.target.value)
              setPage(0)
            }}
            options={milestoneChoices}
          />
        </div>
        <div className="flex items-center gap-3">
          <nav aria-label="Task views" className="-mb-px flex gap-4">
            {viewTabs.map((tab) => (
              <button
                key={tab.mode}
                type="button"
                aria-pressed={view === tab.mode}
                onClick={() => setView(tab.mode)}
                className={`border-b-2 pb-1 text-sm font-medium ${
                  view === tab.mode ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>
          {permissions.canEditTasks && (
            <Button onClick={() => setCreating((current) => !current)} aria-expanded={creating}>
              {creating ? 'Close form' : 'New task'}
            </Button>
          )}
        </div>
      </div>

      {creating && (
        <NewTaskForm
          orgId={org.id}
          projectId={projectId}
          members={permissions.members}
          milestones={milestones.data ?? []}
          onCreated={() => invalidateTasks()}
        />
      )}

      {opened && (
        <TaskDetail
          task={opened}
          orgId={org.id}
          projectId={projectId}
          members={permissions.members}
          milestones={milestones.data ?? []}
          canEdit={permissions.canEditTasks}
          onStatusChange={(status) => changeStatus.mutate({ task: opened, status })}
          statusPending={changeStatus.isPending}
          onUpdated={setSelected}
          onDeleted={() => removeTask.mutate(opened)}
          deletePending={removeTask.isPending}
          onClose={closeTask}
        />
      )}

      {view === 'board' ? (
        <TaskBoard
          tasks={tasks.data?.items ?? []}
          members={permissions.members}
          canEdit={permissions.canEditTasks}
          onOpen={setSelected}
          onStatusChange={(task, status) => changeStatus.mutate({ task, status })}
        />
      ) : (
        <TaskList
          tasks={tasks.data?.items ?? []}
          members={permissions.members}
          milestones={milestones.data ?? []}
          total={tasks.data?.totalElements ?? 0}
          pending={tasks.isPending}
          error={tasks.isError ? errorMessage(tasks.error) : undefined}
          onOpen={setSelected}
          page={page}
          totalPages={tasks.data?.totalPages ?? 1}
          onPageChange={setPage}
        />
      )}
    </div>
  )
}

interface TaskListProps {
  tasks: Task[]
  members: ReturnType<typeof useProjectPermissions>['members']
  milestones: { id: string; name: string; number: number }[]
  total: number
  pending: boolean
  error?: string
  onOpen: (task: Task) => void
  page: number
  totalPages: number
  onPageChange: (page: number) => void
}

function TaskList({ tasks, members, milestones, total, pending, error, onOpen, page, totalPages, onPageChange }: TaskListProps) {
  return (
    <section aria-labelledby="tasks-heading" className="rounded-lg border border-slate-200 bg-white">
      <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <h2 id="tasks-heading" className="font-semibold">Tasks</h2>
        <p className="text-sm text-slate-500">{total} in total</p>
      </div>
      {error && <div className="p-5"><FormAlert>{error}</FormAlert></div>}
      {pending && <p role="status" className="px-5 py-6 text-sm text-slate-500">Loading tasks…</p>}
      {!pending && tasks.length === 0 && (
        <p className="px-5 py-6 text-sm text-slate-500">No task matches. Create one or change the filters.</p>
      )}
      {tasks.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {tasks.map((task) => (
            <li key={task.id}>
              <button
                type="button"
                onClick={() => onOpen(task)}
                className="flex w-full flex-wrap items-center gap-3 px-5 py-3 text-left hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                aria-label={`Open task ${task.key}: ${task.title}`}
              >
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-600">{task.key}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{task.title}</span>
                {task.blocked && <Badge classes="bg-red-100 text-red-700">Blocked</Badge>}
                {task.overdue && <Badge classes="bg-orange-100 text-orange-800">Overdue</Badge>}
                <Badge classes={STATUS_CLASSES[task.status]}>{STATUS_LABELS[task.status]}</Badge>
                <Badge classes={PRIORITY_CLASSES[task.priority]}>{PRIORITY_LABELS[task.priority]}</Badge>
                <span className="w-28 truncate text-sm text-slate-600">
                  {assigneeName(members, task.assigneeId) ?? 'Unassigned'}
                </span>
                <span className="w-44 truncate text-xs text-slate-500">
                  {milestoneLabel(milestones, task.milestoneId) ?? ''}
                </span>
                <span className={`w-28 text-xs ${task.overdue ? 'text-orange-700' : 'text-slate-500'}`}>
                  {task.dueDate ? `Due ${task.dueDate}` : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-sm">
          <Button variant="secondary" disabled={page === 0} onClick={() => onPageChange(page - 1)}>Previous</Button>
          <span className="text-slate-500">Page {page + 1} of {totalPages}</span>
          <Button variant="secondary" disabled={page + 1 >= totalPages} onClick={() => onPageChange(page + 1)}>Next</Button>
        </div>
      )}
    </section>
  )
}

interface NewTaskFormProps {
  orgId: string
  projectId: string
  members: { userId: string; displayName: string }[]
  milestones: { id: string; name: string; number: number }[]
  onCreated: (task: Task) => void
}

function NewTaskForm({ orgId, projectId, members, milestones, onCreated }: NewTaskFormProps) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM')
  const [assignee, setAssignee] = useState('')
  const [milestone, setMilestone] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [estimate, setEstimate] = useState('')
  const [problem, setProblem] = useState<string | undefined>()
  const [createdKey, setCreatedKey] = useState<string | undefined>()
  const queryClient = useQueryClient()

  const create = useMutation({
    mutationFn: () =>
      taskApi.create(orgId, projectId, {
        title: title.trim(),
        description: description.trim() || undefined,
        priority,
        assigneeId: assignee || undefined,
        milestoneId: milestone || undefined,
        dueDate: dueDate || undefined,
        estimatePoints: estimate === '' ? undefined : Number(estimate),
      }),
    onSuccess: (task) => {
      setCreatedKey(`${task.key} was created.`)
      setTitle('')
      setDescription('')
      setPriority('MEDIUM')
      setAssignee('')
      setMilestone('')
      setDueDate('')
      setEstimate('')
      setProblem(undefined)
      queryClient.invalidateQueries({ queryKey: taskKeys.all(orgId, projectId) })
      onCreated(task)
    },
    onError: (error) => {
      const field = error instanceof ApiError ? error.fieldError('title') : undefined
      setProblem(field ?? errorMessage(error))
    },
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) {
      setProblem('Give the task a title.')
      return
    }
    create.mutate()
  }

  return (
    <section aria-labelledby="new-task-heading" className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 id="new-task-heading" className="font-semibold">New task</h2>
      <form onSubmit={submit} className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <TextField
          label="Title"
          value={title}
          maxLength={200}
          onChange={(event) => setTitle(event.target.value)}
          error={problem}
          className="sm:col-span-2 lg:col-span-3"
        />
        <div className="sm:col-span-2 lg:col-span-3">
          <label htmlFor="task-description" className="block text-sm font-medium text-slate-700">Description</label>
          <textarea
            id="task-description"
            rows={3}
            maxLength={5000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
          />
        </div>
        <SelectField
          label="Priority"
          value={priority}
          onChange={(event) => setPriority(event.target.value as TaskPriority)}
          options={priorityOptions()}
        />
        <SelectField
          label="Assignee"
          value={assignee}
          onChange={(event) => setAssignee(event.target.value)}
          options={[{ value: '', label: 'Unassigned' }, ...members.map((m) => ({ value: m.userId, label: m.displayName }))]}
        />
        <SelectField
          label="Milestone"
          value={milestone}
          onChange={(event) => setMilestone(event.target.value)}
          options={[{ value: '', label: 'None' }, ...milestones.map((m) => ({ value: m.id, label: `M-${m.number} · ${m.name}` }))]}
        />
        <TextField
          label="Due date"
          type="date"
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
        />
        <TextField
          label="Estimate (points)"
          type="number"
          min={0}
          max={1000}
          value={estimate}
          onChange={(event) => setEstimate(event.target.value)}
        />
        <div className="flex items-end gap-3 sm:col-span-2 lg:col-span-3">
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? 'Creating…' : 'Create task'}
          </Button>
          {createdKey && <SuccessNote>{createdKey}</SuccessNote>}
        </div>
      </form>
    </section>
  )
}
