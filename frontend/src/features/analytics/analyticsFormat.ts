import type { FactorName, HealthBand } from './analyticsApi'

export const BAND_LABEL: Record<HealthBand, string> = {
  GREEN: 'On track',
  AMBER: 'At risk',
  RED: 'Off track',
}

export const BAND_CLASSES: Record<HealthBand, string> = {
  GREEN: 'bg-emerald-100 text-emerald-800',
  AMBER: 'bg-amber-100 text-amber-800',
  RED: 'bg-red-100 text-red-700',
}

export const FACTOR_LABEL: Record<FactorName, string> = {
  overdue: 'Overdue tasks',
  blocked: 'Blocked tasks',
  scheduleSlip: 'Behind schedule',
  overload: 'Overloaded members',
}

export function percent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`
}

/** Points removed from the score, as "−12 pts", or "no impact" when it rounds to nothing. */
export function penaltyLabel(penalty: number): string {
  const points = Math.round(penalty)
  return points === 0 ? 'no impact' : `−${points} pts`
}

/** How much of a member's weekly capacity the open work uses; null when no capacity is set. */
export function loadRatio(openEstimatePoints: number, weeklyCapacityPoints: number): number | null {
  return weeklyCapacityPoints > 0 ? openEstimatePoints / weeklyCapacityPoints : null
}

/** "2026-12-21" to "21 Dec" without going through a time zone. */
export function shortDate(iso: string): string {
  const [, month, day] = iso.split('-').map(Number)
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${day} ${names[month - 1]}`
}
