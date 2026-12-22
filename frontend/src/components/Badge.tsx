import type { ReactNode } from 'react'

interface BadgeProps {
  /** Tailwind background/text classes, e.g. "bg-slate-100 text-slate-700". */
  classes: string
  children: ReactNode
}

/** A small rounded pill used for statuses, priorities and flags. */
export function Badge({ classes, children }: BadgeProps) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${classes}`}>{children}</span>
}
