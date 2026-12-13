import { describe, expect, it } from 'vitest'
import { compareDocuments, numericChanges } from './text'
import { auditDocuments, compareComments } from './audit'

describe('compareDocuments', () => {
  it('treats equivalent date formats as unchanged', () => {
    const result = compareDocuments('Signed on May 15, 2026.', 'Signed on 15/05/2026.')
    expect(result.changes).toHaveLength(0)
  })

  it('treats equivalent number formats as unchanged', () => {
    const result = compareDocuments('The fee is $50,000.', 'The fee is 50.000 USD.')
    expect(result.changes).toHaveLength(0)
  })

  it('detects real date changes and marks them high risk', () => {
    const result = compareDocuments('Payment is due June 1, 2026.', 'Payment is due June 15, 2026.')
    expect(result.changes).toHaveLength(1)
    expect(result.changes[0].kind).toBe('date')
    expect(result.changes[0].risk).toBe('high')
    expect(numericChanges(result.changes)).toMatchObject([{ old: 'June 1, 2026', new: 'June 15, 2026', kind: 'date' }])
  })

  it('uses the surrounding clause to score risk', () => {
    const result = compareDocuments(
      'GOVERNING LAW. This agreement is governed by the laws of Spain.',
      'GOVERNING LAW. This agreement is governed by the laws of the United Kingdom.',
    )
    expect(result.changes[0].risk).toBe('high')
  })

  it('ignores punctuation-only changes', () => {
    const result = compareDocuments('The term ends here.', 'The term ends here')
    expect(result.changes).toHaveLength(0)
  })

  it('keeps the original spellings in the rendered panels', () => {
    const result = compareDocuments('Fee: $50,000 on May 15, 2026', 'Fee: 50.000 USD on 15/05/2026')
    expect(result.left.map((segment) => segment.text).join('')).toBe('Fee: $50,000 on May 15, 2026')
    expect(result.right.map((segment) => segment.text).join('')).toBe('Fee: 50.000 USD on 15/05/2026')
  })
})

describe('auditDocuments', () => {
  it('does not flag equivalent dates but flags real amount changes', () => {
    const rows = auditDocuments('On May 15, 2026 the fee is $50,000.', 'On 15/05/2026 the fee is $75,000.')
    expect(rows.some((row) => row.type === 'date')).toBe(false)
    expect(rows.some((row) => row.type === 'amount')).toBe(true)
  })
})

describe('compareComments', () => {
  it('matches comments by id', () => {
    const rows = compareComments(
      [{ id: '1', author: 'A', text: 'hello' }],
      [
        { id: '1', author: 'A', text: 'hello there' },
        { id: '2', author: 'B', text: 'new' },
      ],
    )
    expect(rows.map((row) => row.status)).toEqual(['added', 'modified'])
  })
})
