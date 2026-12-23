import { useState } from 'react'
import { Link, Outlet } from 'react-router'
import { useAuth } from '../features/auth/authContext'
import { NotificationsMenu } from '../features/notifications/NotificationsMenu'
import { OrgSwitcher } from '../features/orgs/OrgSwitcher'

export function AppLayout() {
  return (
    <div className="min-h-screen text-slate-900">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-ink/95 text-white backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Logo />
          <AccountMenu />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  )
}

function AccountMenu() {
  const { state, logout } = useAuth()
  const [signingOut, setSigningOut] = useState(false)

  if (state.status !== 'authenticated') {
    return null
  }

  async function handleLogout() {
    setSigningOut(true)
    await logout()
    setSigningOut(false)
  }

  return (
    <div className="flex min-w-0 items-center gap-3">
      <NotificationsMenu />
      <OrgSwitcher />
      <div className="hidden min-w-0 text-right sm:block">
        <p className="truncate text-sm font-medium text-white">{state.user.displayName}</p>
        <p className="truncate text-xs text-slate-400">{state.user.email}</p>
      </div>
      <button
        type="button"
        onClick={handleLogout}
        disabled={signingOut}
        className="rounded-full border border-white/20 px-4 py-1.5 text-sm font-semibold text-white transition-colors hover:border-white/40 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:opacity-60"
      >
        {signingOut ? 'Signing out…' : 'Sign out'}
      </button>
    </div>
  )
}

/** The FlowPilot mark and name, for dark backgrounds. */
export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-white">
      <span aria-hidden className="bg-brand grid h-8 w-8 place-items-center rounded-lg text-sm shadow-md shadow-accent/30">
        F
      </span>
      <span>
        FlowPilot <span className="text-brand">AI</span>
      </span>
    </Link>
  )
}
