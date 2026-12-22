import { describe, expect, it } from 'vitest'
import { activityTypeLabel, assigneeName, dueLabel, milestoneLabel, relativeTime } from './taskFormat'
import type { ProjectMember, Task } from './taskApi'

function member(id: string, displayName: string): ProjectMember {
  return {
    userId: id,
    displayName,
    email: `${id}@example.com`,
    role: 'CONTRIBUTOR',
    weeklyCapacityPoints: 0,
    joinedAt: '2026-11-01T00:00:00Z',
    version: 0,
  }
}

describe('taskFormat', () => {
  it('resolves the assignee display name and returns null when unassigned', () => {
    const members = [member('u1', 'Sara'), member('u2', 'Omar')]
    expect(assigneeName(members, 'u2')).toBe('Omar')
    expect(assigneeName(members, null)).toBeNull()
    expect(assigneeName(members, 'ghost')).toBeNull()
  })

  it('labels milestones with their human number', () => {
    const milestones = [{ id: 'm1', name: 'Beta release', number: 2 }]
    expect(milestoneLabel(milestones, 'm1')).toBe('M-2 · Beta release')
    expect(milestoneLabel(milestones, null)).toBeNull()
    expect(milestoneLabel(milestones, 'gone')).toBeNull()
  })

  it('describes the due date and flags overdue tasks', () => {
    const task: Pick<Task, 'dueDate' | 'overdue'> = { dueDate: '2026-03-01', overdue: true }
    expect(dueLabel(task)).toBe('Due 2026-03-01')
    expect(dueLabel({ dueDate: null, overdue: false })).toBe('No due date')
  })

  it('formats recent instants relatively and old ones as dates', () => {
    const now = new Date('2026-11-05T12:00:00Z')
    expect(relativeTime('2026-11-05T11:59:40Z', now)).toBe('just now')
    expect(relativeTime('2026-11-05T11:30:00Z', now)).toBe('30 min ago')
    expect(relativeTime('2026-11-05T09:00:00Z', now)).toBe('3 h ago')
    expect(relativeTime('2026-11-02T12:00:00Z', now)).toBe('3 d ago')
    expect(relativeTime('2026-01-15T12:00:00Z', now)).toBe('2026-01-15')
  })

  it('maps known activity types and keeps unknown ones readable', () => {
    expect(activityTypeLabel('TASK_STATUS_CHANGED')).toBe('Status changed')
    expect(activityTypeLabel('SOMETHING_NEW')).toBe('something new')
  })
})
