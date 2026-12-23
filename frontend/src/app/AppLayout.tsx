import { useState } from 'react'
import { Link, Outlet } from 'react-router'
import { Button } from '../components/form'
import { useAuth } from '../features/auth/authContext'
import { OrgSwitcher } from '../features/orgs/OrgSwitcher'

export function AppLayout() {
  return (
    <div className="min-h-screen text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-canvas/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Link to="/" className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
            <span aria-hidden className="bg-brand grid h-8 w-8 place-items-center rounded-lg text-sm text-snow shadow-lg shadow-accent/30">
              F
            </span>
            <span>
              FlowPilot <span className="text-brand">AI</span>
            </span>
          </Link>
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
      <OrgSwitcher />
      <div className="hidden min-w-0 text-right sm:block">
        <p className="truncate text-sm font-medium">{state.user.displayName}</p>
        <p className="truncate text-xs text-slate-500">{state.user.email}</p>
      </div>
      <Button variant="secondary" onClick={handleLogout} disabled={signingOut}>
        {signingOut ? 'Signing out…' : 'Sign out'}
      </Button>
    </div>
  )
}
