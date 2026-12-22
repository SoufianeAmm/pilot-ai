import type { ProjectMember, Task, TaskPriority, TaskStatus } from './taskApi'

export const STATUS_LABELS: Record<TaskStatus, string> = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  IN_REVIEW: 'In review',
  DONE: 'Done',
  CANCELLED: 'Cancelled',
}

/** Column order of the board; CANCELLED sits last, out of the natural flow. */
export const BOARD_COLUMNS: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE', 'CANCELLED']

export const STATUS_CLASSES: Record<TaskStatus, string> = {
  TODO: 'bg-slate-100 text-slate-700',
  IN_PROGRESS: 'bg-amber-100 text-amber-800',
  IN_REVIEW: 'bg-violet-100 text-violet-800',
  DONE: 'bg-emerald-100 text-emerald-800',
  CANCELLED: 'bg-red-100 text-red-700',
}

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  CRITICAL: 'Critical',
}

export const PRIORITY_CLASSES: Record<TaskPriority, string> = {
  LOW: 'bg-slate-100 text-slate-600',
  MEDIUM: 'bg-sky-100 text-sky-800',
  HIGH: 'bg-orange-100 text-orange-800',
  CRITICAL: 'bg-red-100 text-red-700',
}

export const PROJECT_ROLE_LABELS: Record<ProjectMember['role'], string> = {
  MANAGER: 'Manager',
  CONTRIBUTOR: 'Contributor',
  VIEWER: 'Viewer',
}

export function statusOptions(): { value: TaskStatus; label: string }[] {
  return BOARD_COLUMNS.map((status) => ({ value: status, label: STATUS_LABELS[status] }))
}

export function priorityOptions(): { value: TaskPriority; label: string }[] {
  return (Object.keys(PRIORITY_LABELS) as TaskPriority[]).map((priority) => ({
    value: priority,
    label: PRIORITY_LABELS[priority],
  }))
}

export function assigneeName(members: ProjectMember[], userId: string | null): string | null {
  if (!userId) {
    return null
  }
  return members.find((member) => member.userId === userId)?.displayName ?? null
}

export function milestoneLabel(milestones: { id: string; name: string; number: number }[], id: string | null): string | null {
  if (!id) {
    return null
  }
  const milestone = milestones.find((candidate) => candidate.id === id)
  return milestone ? `M-${milestone.number} · ${milestone.name}` : null
}

/** "Due 2026-03-01" or "No due date"; overdue tasks get a flag the caller can render. */
export function dueLabel(task: Pick<Task, 'dueDate' | 'overdue'>): string {
  return task.dueDate ? `Due ${task.dueDate}` : 'No due date'
}

/** A short human phrase like "2 h ago" / "3 d ago" / a plain date for older rows. */
export function relativeTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso)
  const seconds = Math.round((now.getTime() - then.getTime()) / 1000)
  if (seconds < 60) {
    return 'just now'
  }
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) {
    return `${minutes} min ago`
  }
  const hours = Math.round(minutes / 60)
  if (hours < 24) {
    return `${hours} h ago`
  }
  const days = Math.round(hours / 24)
  if (days < 30) {
    return `${days} d ago`
  }
  return then.toISOString().slice(0, 10)
}

/** Backend activity types to a short label; unknown future types stay readable. */
export function activityTypeLabel(type: string): string {
  const known: Record<string, string> = {
    TASK_CREATED: 'Task created',
    TASK_STATUS_CHANGED: 'Status changed',
    TASK_DELETED: 'Task deleted',
    TASK_DEPENDENCY_ADDED: 'Dependency added',
    MEMBER_ADDED: 'Member added',
    MEMBER_REMOVED: 'Member removed',
    MILESTONE_COMPLETED: 'Milestone completed',
  }
  return known[type] ?? type.toLowerCase().replace(/_/g, ' ')
}
