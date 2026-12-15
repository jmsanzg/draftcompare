import { describe, expect, it } from 'vitest'
import { compareDocuments, numericChanges } from './text'
import { auditDocuments, compareComments } from './audit'

const rowsText = (result, side) =>
  result.rows.map((row) => (row[side] || []).map((segment) => segment.text).join('')).join('\n')

describe('compareDocuments', () => {
  it('treats equivalent date formats as unchanged', () => {
    const result = compareDocuments('Signed on May 15, 2026.', 'Signed on 15/05/2026.')
    expect(result.changes).toHaveLength(0)
  })

  it('treats equivalent number formats as unchanged', () => {
    const result = compareDocuments('The fee is $50,000.', 'The fee is 50.000 USD.')
    expect(result.changes).toHaveLength(0)
  })

  it('handles long unformatted numbers and leading-zero decimals', () => {
    expect(compareDocuments('Budget: 1234567', 'Budget: 1,234,567').changes).toHaveLength(0)
    expect(compareDocuments('Rate: $0.500', 'Rate: $0.5').changes).toHaveLength(0)
  })

  it('normalises non-breaking spaces in text and numbers', () => {
    expect(compareDocuments('Total 1\u00a0234,56 EUR', 'Total 1234.56 EUR').changes).toHaveLength(0)
    expect(compareDocuments('Fee\u00a0is due', 'Fee is due').changes).toHaveLength(0)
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

  it('aligns both panels when one document has extra carriage returns', () => {
    const result = compareDocuments('AAA\nBBB\nCCC', 'AAA\n\n\nBBB\n\nccc')
    expect(rowsText(result, 'left')).toBe('AAA\n\nBBB\n\nCCC')
    expect(rowsText(result, 'right')).toBe('AAA\n\nBBB\n\nccc')
    expect(result.changes).toHaveLength(0)
  })

  it('collapses extra spaces and blank lines to a shared layout', () => {
    const result = compareDocuments('AAA   BBB\nCCC', 'AAA BBB\n\n\nCCC')
    expect(rowsText(result, 'left')).toBe('AAA BBB\n\nCCC')
    expect(rowsText(result, 'right')).toBe('AAA BBB\n\nCCC')
  })

  it('keeps an inline addition on the same line as the title', () => {
    const result = compareDocuments('NON-DISCLOSURE AGREEMENT\n\nBody', 'NON-DISCLOSURE AGREEMENT (REVISED)\n\nBody')
    expect(rowsText(result, 'right')).toBe('NON-DISCLOSURE AGREEMENT (REVISED)\n\nBody')
  })

  it('keeps the original spellings in the rendered rows', () => {
    const result = compareDocuments('Fee: $50,000 on May 15, 2026', 'Fee: 50.000 USD on 15/05/2026')
    expect(rowsText(result, 'left')).toBe('Fee: $50,000 on May 15, 2026')
    expect(rowsText(result, 'right')).toBe('Fee: 50.000 USD on 15/05/2026')
  })
})

describe('aligned rows', () => {
  const cellText = (segments) => segments.map((segment) => segment.text).join('')

  it('keeps following paragraphs in the same row when an inline change wraps differently', () => {
    const result = compareDocuments(
      '11. ASSIGNMENT. Neither party may assign this Agreement without the prior written consent of the other party.\n\n12. SEVERABILITY. If any provision is held invalid, the remaining provisions shall continue.',
      '11. ASSIGNMENT. Neither party may assign this Agreement at its sole discretion.\n\n12. SEVERABILITY. If any provision is held invalid, the remaining provisions shall continue.',
    )
    const changedRow = result.rows.find((row) => row.left.some((segment) => segment.type === 'removed'))
    expect(changedRow.right.some((segment) => segment.type === 'added')).toBe(true)
    const following = result.rows[result.rows.indexOf(changedRow) + 2]
    expect(cellText(following.left)).toContain('12. SEVERABILITY')
    expect(cellText(following.right)).toContain('12. SEVERABILITY')
  })

  it('groups a changed phrase separated by equal spaces into one finding', () => {
    const result = compareDocuments(
      'Neither party may assign this Agreement without the prior written consent of the other party.',
      'Neither party may assign this Agreement at its sole discretion.',
    )
    expect(result.changes).toHaveLength(1)
    expect(result.changes[0].removedText).toContain('without the prior written')
  })

  it('creates blank space on the other side for an added paragraph', () => {
    const result = compareDocuments('AAA\n\nBBB', 'AAA\n\nBBB\n\nCCC')
    const added = result.rows.find((row) => row.right.some((segment) => segment.text.includes('CCC')))
    expect(added.left).toHaveLength(0)
    expect(cellText(added.right)).toContain('CCC')
    expect(result.rows[result.rows.indexOf(added) - 1].spacer).toBe(true)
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
