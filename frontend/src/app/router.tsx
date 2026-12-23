import { createBrowserRouter, type RouteObject } from 'react-router'
import { LoginPage } from '../features/auth/LoginPage'
import { RegisterPage } from '../features/auth/RegisterPage'
import { GuestOnly, RequireAuth } from '../features/auth/RequireAuth'
import { AnalystPage } from '../features/ai/AnalystPage'
import { ActivityPage } from '../features/activity/ActivityPage'
import { AcceptInvitationPage } from '../features/orgs/AcceptInvitationPage'
import { AnalyticsPage } from '../features/analytics/AnalyticsPage'
import { DocumentsPage } from '../features/documents/DocumentsPage'
import { MilestonesPage } from '../features/milestones/MilestonesPage'
import { TasksPage } from '../features/tasks/TasksPage'
import { CreateOrganizationPage } from '../features/orgs/CreateOrganizationPage'
import { MembersPage } from '../features/orgs/MembersPage'
import { OrgIndexRedirect } from '../features/orgs/OrgIndexRedirect'
import { OrgLayout } from '../features/orgs/OrgLayout'
import { OrgOverviewPage } from '../features/orgs/OrgOverviewPage'
import { OrgSettingsPage } from '../features/orgs/OrgSettingsPage'
import { LandingPage } from '../features/landing/LandingPage'
import { ProjectsPage } from '../features/projects/ProjectsPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { AppLayout } from './AppLayout'

export const routes: RouteObject[] = [
  // Public home page, with its own header; signed-in users go straight to the app.
  { element: <GuestOnly />, children: [{ path: '/welcome', element: <LandingPage /> }] },
  {
    path: '/',
    element: <AppLayout />,
    children: [
      {
        element: <GuestOnly />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'register', element: <RegisterPage /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          { index: true, element: <OrgIndexRedirect /> },
          { path: 'orgs/new', element: <CreateOrganizationPage /> },
          {
            path: 'orgs/:orgId',
            element: <OrgLayout />,
            children: [
              { index: true, element: <OrgOverviewPage /> },
              { path: 'members', element: <MembersPage /> },
              { path: 'projects', element: <ProjectsPage /> },
              { path: 'projects/:projectId/tasks', element: <TasksPage /> },
              { path: 'projects/:projectId/milestones', element: <MilestonesPage /> },
              { path: 'projects/:projectId/activity', element: <ActivityPage /> },
              { path: 'projects/:projectId/documents', element: <DocumentsPage /> },
              { path: 'projects/:projectId/analytics', element: <AnalyticsPage /> },
              { path: 'projects/:projectId/ai', element: <AnalystPage /> },
              { path: 'settings', element: <OrgSettingsPage /> },
            ],
          },
          // The link in invitation emails (FLOWPILOT_INVITATION_ACCEPT_URL on the backend).
          { path: 'invitations/accept', element: <AcceptInvitationPage /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]

export const router = createBrowserRouter(routes)
