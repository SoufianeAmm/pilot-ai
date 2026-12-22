import { useState } from 'react'
import { Badge } from '../../components/Badge'
import { PRIORITY_CLASSES, PRIORITY_LABELS, STATUS_LABELS, BOARD_COLUMNS, statusOptions, assigneeName } from './taskFormat'
import type { ProjectMember, Task, TaskStatus } from './taskApi'

interface TaskBoardProps {
  tasks: Task[]
  members: ProjectMember[]
  canEdit: boolean
  onOpen: (task: Task) => void
  onStatusChange: (task: Task, status: TaskStatus) => void
}

/**
 * The kanban board. Cards can be dragged between columns, and every card also carries a
 * status <select> so the same action stays keyboard- and touch-accessible.
 */
export function TaskBoard({ tasks, members, canEdit, onOpen, onStatusChange }: TaskBoardProps) {
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [hoverColumn, setHoverColumn] = useState<TaskStatus | null>(null)

  function handleDrop(status: TaskStatus) {
    setHoverColumn(null)
    if (!draggedId || !canEdit) {
      return
    }
    const task = tasks.find((candidate) => candidate.id === draggedId)
    if (task && task.status !== status) {
      onStatusChange(task, status)
    }
    setDraggedId(null)
  }

  return (
    <div className="overflow-x-auto pb-2" data-testid="task-board">
      <div className="flex min-w-[64rem] gap-4">
        {BOARD_COLUMNS.map((status) => {
          const columnTasks = tasks.filter((task) => task.status === status)
          const highlighted = hoverColumn === status
          return (
            <section
              key={status}
              aria-label={`${STATUS_LABELS[status]} column`}
              className={`flex min-h-40 flex-1 flex-col rounded-lg border p-3 ${
                highlighted ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200 bg-white'
              }`}
              onDragOver={(event) => {
                if (!canEdit) {
                  return
                }
                event.preventDefault()
                setHoverColumn(status)
              }}
              onDragLeave={() => setHoverColumn((current) => (current === status ? null : current))}
              onDrop={(event) => {
                event.preventDefault()
                handleDrop(status)
              }}
            >
              <h2 className="flex items-center justify-between text-sm font-semibold text-slate-700">
                {STATUS_LABELS[status]}
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{columnTasks.length}</span>
              </h2>
              <ul className="mt-3 space-y-3">
                {columnTasks.map((task) => (
                  <li
                    key={task.id}
                    draggable={canEdit}
                    onDragStart={(event) => {
                      event.dataTransfer.setData('text/plain', task.id)
                      event.dataTransfer.effectAllowed = 'move'
                      setDraggedId(task.id)
                    }}
                    onDragEnd={() => setDraggedId(null)}
                    className={`rounded-md border border-slate-200 bg-white p-3 shadow-sm ${
                      draggedId === task.id ? 'opacity-50' : ''
                    } ${canEdit ? 'cursor-grab' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpen(task)}
                        className="text-left text-sm font-medium hover:text-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                        aria-label={`Open task ${task.key}: ${task.title}`}
                      >
                        <span className="mr-2 font-mono text-xs text-slate-500">{task.key}</span>
                        {task.title}
                      </button>
                      {canEdit && (
                        <span className="cursor-grab text-xs text-slate-400" aria-hidden="true">
                          ⠿
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Badge classes={PRIORITY_CLASSES[task.priority]}>{PRIORITY_LABELS[task.priority]}</Badge>
                      {task.blocked && <Badge classes="bg-red-100 text-red-700">Blocked</Badge>}
                      {task.overdue && <Badge classes="bg-orange-100 text-orange-800">Overdue</Badge>}
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                      {assigneeName(members, task.assigneeId) ?? 'Unassigned'}
                      {task.dueDate ? ` · Due ${task.dueDate}` : ''}
                    </p>
                    {canEdit && (
                      <select
                        aria-label={`Change status of ${task.key}`}
                        value={task.status}
                        onChange={(event) => onStatusChange(task, event.target.value as TaskStatus)}
                        className="mt-2 block w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
                      >
                        {statusOptions().map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </li>
                ))}
                {columnTasks.length === 0 && (
                  <li className="rounded-md border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-400">
                    {canEdit ? 'Drop a task here' : 'No task'}
                  </li>
                )}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}
