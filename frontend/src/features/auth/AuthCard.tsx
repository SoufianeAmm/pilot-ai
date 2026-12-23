import type { ReactNode } from 'react'

export function AuthCard({ title, subtitle, children, footer }: {
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <div className="mx-auto grid w-full max-w-5xl items-center gap-10 py-6 md:grid-cols-2 md:py-14">
      <div className="hidden md:block">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-indigo-600">FlowPilot AI</p>
        <p className="mt-4 text-5xl font-extrabold leading-[1.05] tracking-tight">
          Every project.
          <br />
          <span className="text-brand">One clear picture.</span>
        </p>
        <p className="mt-5 max-w-md text-base text-slate-600">
          Tasks, milestones, documents and your team in one place, with an AI analyst that explains
          what is at risk and shows you where every answer comes from.
        </p>
      </div>
      <div className="mx-auto w-full max-w-sm">
        <div className="card-glow rounded-2xl border border-slate-200 bg-white/80 p-7 backdrop-blur">
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
        {footer && <p className="mt-4 text-center text-sm text-slate-600">{footer}</p>}
      </div>
    </div>
  )
}
