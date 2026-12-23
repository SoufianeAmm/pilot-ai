import type { ReactNode } from 'react'

/** Sign-in and sign-up: a dark hero band with the form card on it. */
export function AuthCard({ title, subtitle, children, footer }: {
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <div className="full-bleed bg-hero -mt-8 -mb-8 min-h-[calc(100vh-57px)] text-white">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-12 md:grid-cols-2 md:py-20">
        <div className="hidden md:block">
          <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.25em] text-indigo-400">
            <span aria-hidden className="h-px w-8 bg-indigo-400" />
            Project management with AI
          </p>
          <p className="mt-5 text-5xl font-extrabold leading-[1.08] tracking-tight">
            Every project,
            <br />
            <span className="text-brand">one clear picture.</span>
          </p>
          <p className="mt-5 max-w-md text-base text-slate-300">
            Tasks, milestones, documents and your team in one place, with an AI analyst that explains
            what is at risk and shows where every answer comes from.
          </p>
        </div>
        <div className="mx-auto w-full max-w-sm">
          <div className="card-lift rounded-2xl bg-white p-7 text-slate-900">
            <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
            {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
            <div className="mt-6">{children}</div>
          </div>
          {footer && <p className="mt-4 text-center text-sm text-slate-300 [&_a]:text-indigo-400">{footer}</p>}
        </div>
      </div>
    </div>
  )
}
