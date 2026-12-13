import { describe, expect, it } from 'vitest'
import { canonicalDate } from './date'

describe('canonicalDate', () => {
  it('understands English, Spanish, ISO and numeric formats', () => {
    expect(canonicalDate('May 15, 2026')).toBe('2026-05-15')
    expect(canonicalDate('15 May 2026')).toBe('2026-05-15')
    expect(canonicalDate('15 de mayo de 2026')).toBe('2026-05-15')
    expect(canonicalDate('2026-05-15')).toBe('2026-05-15')
    expect(canonicalDate('15/05/2026')).toBe('2026-05-15')
    expect(canonicalDate('05/15/2026')).toBe('2026-05-15')
    expect(canonicalDate('15.05.26')).toBe('2026-05-15')
  })

  it('rejects impossible dates', () => {
    expect(canonicalDate('31/02/2026')).toBeNull()
    expect(canonicalDate('not a date')).toBeNull()
  })
})
