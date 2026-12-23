import type { ReactNode } from 'react'

/** Small line icons (24x24, stroke), drawn for FlowPilot. */
function Icon({ children, className = 'h-6 w-6' }: { children: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden className={className}>
      {children}
    </svg>
  )
}

export const TasksIcon = (p: { className?: string }) => (
  <Icon {...p}><rect x="4" y="3" width="16" height="18" rx="2" /><path d="m8 9 2 2 4-4M8 16h8" /></Icon>
)
export const DocumentIcon = (p: { className?: string }) => (
  <Icon {...p}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></Icon>
)
export const SparkIcon = (p: { className?: string }) => (
  <Icon {...p}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6.3 6.3l2.5 2.5M15.2 15.2l2.5 2.5M6.3 17.7l2.5-2.5M15.2 8.8l2.5-2.5" /></Icon>
)
export const ChartIcon = (p: { className?: string }) => (
  <Icon {...p}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></Icon>
)
export const TeamIcon = (p: { className?: string }) => (
  <Icon {...p}><circle cx="9" cy="8" r="3" /><path d="M3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M21 20a6 6 0 0 0-4-5.6" /></Icon>
)
export const ShieldIcon = (p: { className?: string }) => (
  <Icon {...p}><path d="M12 3 4 6v6c0 4.4 3.4 8 8 9 4.6-1 8-4.6 8-9V6z" /><path d="m9 12 2 2 4-4" /></Icon>
)
export const ArrowIcon = (p: { className?: string }) => (
  <Icon {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Icon>
)
