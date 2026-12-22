import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { errorMessage, isConflict } from '../../api/errors'
import { ApiError } from '../../api/client'
import { Badge } from '../../components/Badge'
import { Button, FormAlert, SelectField, TextField } from '../../components/form'
import { useCurrentUser } from '../auth/authContext'
import {
  PRIORITY_CLASSES,
  PRIORITY_LABELS,
  STATUS_CLASSES,
  STATUS_LABELS,
  assigneeName,
  milestoneLabel,
  priorityOptions,
  relativeTime,
  statusOptions,
} from './taskFormat'
import { MAX_COMMENT_LENGTH, taskApi, type ProjectMember, type Task, type TaskPriority, type TaskStatus, type TaskComment } from './taskApi'
import { taskKeys, useComments } from './queries'
import type { Milestone } from '../milestones/milestoneApi'

const TEXTAREA_CLASSES =
  'mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200'

interface TaskDetailProps {
  task: Task
  orgId: string
  projectId: string
  members: ProjectMember[]
  milestones: Milestone[]
  canEdit: boolean
  onStatusChange: (status: TaskStatus) => void
  statusPending: boolean
  onUpdated: (task: Task) => void
  onDeleted: () => void
  deletePending: boolean
  onClose: () => void
}

/** The opened task: metadata, status change, edit form, delete and its comments. */
export function TaskDetail({
  task,
  orgId,
  projectId,
  members,
  milestones,
  canEdit,
  onStatusChange,
  statusPending,
  onUpdated,
  onDeleted,
  deletePending,
  onClose,
}: TaskDetailProps) {
  const [editing, setEditing] = useState(false)
  const queryClient = useQueryClient()

  const refreshTasks = () => queryClient.invalidateQueries({ queryKey: taskKeys.all(orgId, projectId) })

  if (editing) {
    return (
      <TaskEditForm
        task={task}
        orgId={orgId}
        projectId={projectId}
        members={members}
        milestones={milestones}
        onCancel={() => setEditing(false)}
        onSaved={(updated) => {
          setEditing(false)
          onUpdated(updated)
          return refreshTasks()
        }}
      />
    )
  }

  return (
    <section aria-label={`Task ${task.key}`} className="rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <p className="font-mono text-xs text-slate-500">{task.key}</p>
          <h2 className="mt-1 text-lg font-semibold">{task.title}</h2>
        </div>
        <div className="flex items-center gap-2">
          {canEdit && <Button variant="secondary" onClick={() => setEditing(true)}>Edit</Button>}
          {canEdit && (
            <Button variant="danger" onClick={onDeleted} disabled={deletePending}>
              {deletePending ? 'Deleting…' : 'Delete'}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose} aria-label="Close task details">Close</Button>
        </div>
      </div>

      <div className="grid gap-4 px-5 py-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center gap-2">
          <Badge classes={STATUS_CLASSES[task.status]}>{STATUS_LABELS[task.status]}</Badge>
          {canEdit && (
            <SelectField
              label="Change status"
              hideLabel
              aria-label={`Change status of ${task.key}`}
              value={task.status}
              disabled={statusPending}
              onChange={(event) => onStatusChange(event.target.value as TaskStatus)}
              options={statusOptions()}
              className="w-40"
            />
          )}
        </div>
        <div className="flex items-center gap-2">
          <Badge classes={PRIORITY_CLASSES[task.priority]}>{PRIORITY_LABELS[task.priority]}</Badge>
          {task.blocked && <Badge classes="bg-red-100 text-red-700">Blocked</Badge>}
          {task.overdue && <Badge classes="bg-orange-100 text-orange-800">Overdue</Badge>}
        </div>
        <p className="text-sm text-slate-600">
          <span className="text-slate-400">Assignee: </span>
          {assigneeName(members, task.assigneeId) ?? 'Unassigned'}
        </p>
        <p className="text-sm text-slate-600">
          <span className="text-slate-400">Milestone: </span>
          {milestoneLabel(milestones, task.milestoneId) ?? 'None'}
        </p>
        <p className="text-sm text-slate-600">
          <span className="text-slate-400">Due date: </span>
          {task.dueDate ?? 'None'}
          {task.overdue && <span className="ml-2 text-orange-700">overdue</span>}
        </p>
        <p className="text-sm text-slate-600">
          <span className="text-slate-400">Estimate: </span>
          {task.estimatePoints === null ? 'None' : `${task.estimatePoints} points`}
        </p>
        <p className="text-sm text-slate-600">
          <span className="text-slate-400">Reported by: </span>
          {assigneeName(members, task.reporterId) ?? 'Unknown'}
        </p>
        <p className="text-sm text-slate-500">Updated {relativeTime(task.updatedAt)}</p>
      </div>

      {task.description && (
        <div className="border-t border-slate-100 px-5 py-4">
          <h3 className="text-sm font-medium text-slate-700">Description</h3>
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{task.description}</p>
        </div>
      )}

      <Comments
        orgId={orgId}
        projectId={projectId}
        task={task}
      />
    </section>
  )
}

interface TaskEditFormProps {
  task: Task
  orgId: string
  projectId: string
  members: ProjectMember[]
  milestones: Milestone[]
  onCancel: () => void
  onSaved: (task: Task) => void
}

function TaskEditForm({ task, orgId, projectId, members, milestones, onCancel, onSaved }: TaskEditFormProps) {
  const [title, setTitle] = useState(task.title)
  const [description, setDescription] = useState(task.description ?? '')
  const [priority, setPriority] = useState<TaskPriority>(task.priority)
  const [assignee, setAssignee] = useState(task.assigneeId ?? '')
  const [milestone, setMilestone] = useState(task.milestoneId ?? '')
  const [dueDate, setDueDate] = useState(task.dueDate ?? '')
  const [estimate, setEstimate] = useState(task.estimatePoints === null ? '' : String(task.estimatePoints))
  const [problem, setProblem] = useState<string | undefined>()

  const save = useMutation({
    mutationFn: () => {
      // Null means "leave unchanged" on the backend, so empty optional fields must be omitted
      // (except assignee / milestone / due date, which have explicit clear flags).
      const changes: Parameters<typeof taskApi.update>[3] = { version: task.version }
      if (title.trim() !== task.title) {
        changes.title = title.trim()
      }
      if (description.trim() !== (task.description ?? '')) {
        changes.description = description.trim() || undefined
      }
      if (priority !== task.priority) {
        changes.priority = priority
      }
      if (assignee !== (task.assigneeId ?? '')) {
        if (assignee === '') {
          changes.clearAssignee = true
        } else {
          changes.assigneeId = assignee
        }
      }
      if (milestone !== (task.milestoneId ?? '')) {
        if (milestone === '') {
          changes.clearMilestone = true
        } else {
          changes.milestoneId = milestone
        }
      }
      if (dueDate !== (task.dueDate ?? '')) {
        if (dueDate === '') {
          changes.clearDueDate = true
        } else {
          changes.dueDate = dueDate
        }
      }
      if (estimate !== '' && Number(estimate) !== task.estimatePoints) {
        changes.estimatePoints = Number(estimate)
      }
      return taskApi.update(orgId, projectId, task.id, changes)
    },
    onSuccess: (updated) => onSaved(updated),
    onError: (error) => {
      const field = error instanceof ApiError ? error.fieldError('title') : undefined
      setProblem(
        isConflict(error)
          ? 'Someone changed this task just now. Close and reopen it to get the latest version.'
          : field ?? errorMessage(error),
      )
    },
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) {
      setProblem('Give the task a title.')
      return
    }
    save.mutate()
  }

  return (
    <section aria-label={`Edit task ${task.key}`} className="rounded-lg border border-indigo-200 bg-white">
      <div className="border-b border-slate-100 px-5 py-4">
        <h2 className="text-lg font-semibold">Edit {task.key}</h2>
      </div>
      <form onSubmit={submit} className="grid gap-4 px-5 py-4 sm:grid-cols-2 lg:grid-cols-3">
        {problem && <div className="sm:col-span-2 lg:col-span-3"><FormAlert>{problem}</FormAlert></div>}
        <TextField
          label="Title"
          value={title}
          maxLength={200}
          onChange={(event) => setTitle(event.target.value)}
          className="sm:col-span-2 lg:col-span-3"
        />
        <div className="sm:col-span-2 lg:col-span-3">
          <label htmlFor="edit-description" className="block text-sm font-medium text-slate-700">Description</label>
          <textarea
            id="edit-description"
            rows={3}
            maxLength={5000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className={TEXTAREA_CLASSES}
          />
          <p className="mt-1 text-xs text-slate-500">Clearing the description is not supported; leave it as is.</p>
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
        <TextField label="Due date" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
        <TextField
          label="Estimate (points)"
          type="number"
          min={0}
          max={1000}
          value={estimate}
          onChange={(event) => setEstimate(event.target.value)}
        />
        <div className="flex items-end gap-3 sm:col-span-2 lg:col-span-3">
          <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save changes'}</Button>
          <Button variant="secondary" onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </section>
  )
}

interface CommentsProps {
  orgId: string
  projectId: string
  task: Task
}

function Comments({ orgId, projectId, task }: CommentsProps) {
  const me = useCurrentUser()
  const comments = useComments(orgId, projectId, task.id)
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState('')
  const [problem, setProblem] = useState<string | undefined>()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState('')

  const refresh = () => queryClient.invalidateQueries({ queryKey: taskKeys.comments(orgId, projectId, task.id) })

  const add = useMutation({
    mutationFn: () => taskApi.addComment(orgId, projectId, task.id, draft.trim()),
    onSuccess: () => {
      setDraft('')
      setProblem(undefined)
      return refresh()
    },
    onError: (error) => setProblem(errorMessage(error)),
  })

  const edit = useMutation({
    mutationFn: (comment: TaskComment) =>
      taskApi.editComment(orgId, projectId, task.id, comment.id, editDraft.trim(), comment.version),
    onSuccess: () => {
      setEditingId(null)
      setProblem(undefined)
      return refresh()
    },
    onError: (error) => {
      setProblem(
        isConflict(error)
          ? 'Someone edited this comment just now. Reloaded the latest version.'
          : errorMessage(error),
      )
      return refresh()
    },
  })

  const remove = useMutation({
    mutationFn: (commentId: string) => taskApi.deleteComment(orgId, projectId, task.id, commentId),
    onSuccess: () => {
      setProblem(undefined)
      return refresh()
    },
    onError: (error) => setProblem(errorMessage(error)),
  })

  function submitComment(event: FormEvent) {
    event.preventDefault()
    if (!draft.trim()) {
      setProblem('Write a comment first.')
      return
    }
    add.mutate()
  }

  return (
    <div className="border-t border-slate-100 px-5 py-4">
      <h3 className="font-semibold">Comments</h3>
      {problem && <div className="mt-3"><FormAlert>{problem}</FormAlert></div>}
      {comments.isPending && <p role="status" className="mt-3 text-sm text-slate-500">Loading comments…</p>}
      {comments.isError && <div className="mt-3"><FormAlert>{errorMessage(comments.error)}</FormAlert></div>}
      {comments.data && comments.data.length === 0 && (
        <p className="mt-3 text-sm text-slate-500">No comments yet.</p>
      )}
      {comments.data && comments.data.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100">
          {comments.data.map((comment) => (
            <li key={comment.id} className="py-3">
              <p className="text-sm">
                <span className="font-medium">{comment.authorName}</span>
                <span className="ml-2 text-xs text-slate-500">
                  {relativeTime(comment.createdAt)}
                  {comment.editedAt && ' (edited)'}
                </span>
              </p>
              {editingId === comment.id ? (
                <div className="mt-2 space-y-2">
                  <textarea
                    aria-label={`Edit comment of ${comment.authorName}`}
                    rows={3}
                    maxLength={MAX_COMMENT_LENGTH}
                    value={editDraft}
                    onChange={(event) => setEditDraft(event.target.value)}
                    className={TEXTAREA_CLASSES}
                  />
                  <div className="flex gap-2">
                    <Button
                      onClick={() => edit.mutate(comment)}
                      disabled={edit.isPending || !editDraft.trim()}
                    >
                      {edit.isPending ? 'Saving…' : 'Save'}
                    </Button>
                    <Button variant="secondary" onClick={() => setEditingId(null)}>Cancel</Button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{comment.body}</p>
                  {comment.authorId === me.id && (
                    <div className="mt-2 flex gap-2">
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setEditingId(comment.id)
                          setEditDraft(comment.body)
                        }}
                        aria-label={`Edit your comment on ${task.key}`}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="danger"
                        onClick={() => remove.mutate(comment.id)}
                        disabled={remove.isPending}
                        aria-label={`Delete your comment on ${task.key}`}
                      >
                        Delete
                      </Button>
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submitComment} className="mt-4">
        <label htmlFor="new-comment" className="block text-sm font-medium text-slate-700">Add a comment</label>
        <textarea
          id="new-comment"
          rows={2}
          maxLength={MAX_COMMENT_LENGTH}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className={TEXTAREA_CLASSES}
        />
        <div className="mt-2">
          <Button type="submit" disabled={add.isPending || !draft.trim()}>
            {add.isPending ? 'Posting…' : 'Comment'}
          </Button>
        </div>
      </form>
    </div>
  )
}
