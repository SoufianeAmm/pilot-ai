import { describe, expect, it } from 'vitest'
import { formatBytes, pageLabel, uploadProblem } from './documentFormat'

describe('formatBytes', () => {
  it('uses the unit that keeps the number short', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2 KB')
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB')
  })
})

describe('pageLabel', () => {
  it('names one page or a range', () => {
    expect(pageLabel(3, 3)).toBe('p. 3')
    expect(pageLabel(3, null)).toBe('p. 3')
    expect(pageLabel(3, 4)).toBe('pp. 3–4')
  })

  it('is empty without page information', () => {
    expect(pageLabel(null, null)).toBe('')
  })
})

describe('uploadProblem', () => {
  it('accepts a PDF', () => {
    expect(uploadProblem(new File(['%PDF-1.7'], 'report.pdf', { type: 'application/pdf' }))).toBeUndefined()
  })

  it('accepts a PDF whose type the browser did not report', () => {
    expect(uploadProblem(new File(['%PDF-1.7'], 'REPORT.PDF'))).toBeUndefined()
  })

  it('refuses other files, empty files and files over 20 MB', () => {
    expect(uploadProblem(new File(['hello'], 'notes.txt', { type: 'text/plain' }))).toMatch(/only pdf/i)
    expect(uploadProblem(new File([], 'empty.pdf', { type: 'application/pdf' }))).toMatch(/empty/i)
    const big = new File(['x'], 'big.pdf', { type: 'application/pdf' })
    Object.defineProperty(big, 'size', { value: 21 * 1024 * 1024 })
    expect(uploadProblem(big)).toMatch(/larger than 20\.0 MB/)
  })
})
