import { describe, expect, it } from 'vitest'
import { loadRatio, penaltyLabel, percent, shortDate } from './analyticsFormat'

describe('analytics formatting', () => {
  it('shows a ratio as a whole percentage', () => {
    expect(percent(0)).toBe('0%')
    expect(percent(0.456)).toBe('46%')
  })

  it('shows the points a factor removes', () => {
    expect(penaltyLabel(11.7)).toBe('−12 pts')
    expect(penaltyLabel(0.2)).toBe('no impact')
  })

  it('compares open work with the weekly capacity', () => {
    expect(loadRatio(10, 20)).toBe(0.5)
    expect(loadRatio(10, 0)).toBeNull()
  })

  it('shortens a date', () => {
    expect(shortDate('2026-12-21')).toBe('21 Dec')
    expect(shortDate('2026-01-05')).toBe('5 Jan')
  })
})
