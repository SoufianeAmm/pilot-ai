import { useCurrentUser } from '../auth/authContext'
import { useCurrentOrg } from '../orgs/orgContext'
import type { Organization } from '../orgs/orgApi'
import type { ProjectMember, ProjectMemberRole } from '../projects/projectApi'
import { useProjectMembers } from './queries'

/**
 * The signed-in user's role in one project. A user without a project row who is an organization
 * OWNER or ADMIN acts as an implicit MANAGER (the backend applies the same rule).
 */
export function useProjectRole(org: Organization, members: ProjectMember[] | undefined): ProjectMemberRole {
  const me = useCurrentUser()
  if (members === undefined) {
    return 'VIEWER'
  }
  const own = members.find((member) => member.userId === me.id)
  if (own) {
    return own.role
  }
  return org.role === 'OWNER' || org.role === 'ADMIN' ? 'MANAGER' : 'VIEWER'
}

export const canEditTasks = (role: ProjectMemberRole): boolean => role === 'MANAGER' || role === 'CONTRIBUTOR'
export const canManageMilestones = (role: ProjectMemberRole): boolean => role === 'MANAGER'

/** Convenience wrapper for pages that already have the members query. */
export function useProjectPermissions(projectId: string) {
  const org = useCurrentOrg()
  const members = useProjectMembers(org.id, projectId)
  const role = useProjectRole(org, members.data)
  return {
    org,
    role,
    members: members.data ?? [],
    membersPending: members.isPending,
    canEditTasks: canEditTasks(role),
    canManageMilestones: canManageMilestones(role),
  }
}
