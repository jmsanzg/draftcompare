const MONTHS = {
  january: 1,
  jan: 1,
  february: 2,
  feb: 2,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  may: 5,
  june: 6,
  jun: 6,
  july: 7,
  jul: 7,
  august: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  october: 10,
  oct: 10,
  november: 11,
  nov: 11,
  december: 12,
  dec: 12,
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
}

const MONTH_NAMES = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|')

const DATE_SOURCE = [
  String.raw`\b\d{4}-\d{2}-\d{2}\b`,
  String.raw`\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b`,
  String.raw`\b\d{1,2}\s+de\s+(?:${MONTH_NAMES})(?:\s+(?:de|del)\s+\d{4})\b`,
  String.raw`\b(?:${MONTH_NAMES})\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}\b`,
  String.raw`\b\d{1,2}(?:st|nd|rd|th)?\s+(?:${MONTH_NAMES})\.?,?\s+\d{4}\b`,
].join('|')

export const DATE_RE = new RegExp(DATE_SOURCE, 'giu')
const DATE_RE_STICKY = new RegExp(DATE_SOURCE, 'iyu')

function fold(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[\s.,;:()]+|[\s.,;:()]+$/g, '')
}

function valid(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false
  if (year < 1000 || year > 2999 || month < 1 || month > 12 || day < 1 || day > 31) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

function iso(year, month, day) {
  if (!valid(year, month, day)) return null
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** Canonicalises the common English, Spanish and numeric date formats to YYYY-MM-DD. */
export function canonicalDate(input) {
  if (!input) return null
  const raw = fold(String(input))

  let match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (match) return iso(+match[1], +match[2], +match[3])

  match = raw.match(/^(\d{1,2})\s+de\s+([a-z]+)(?:\s+(?:de|del)\s+(\d{4}))?$/)
  if (match && MONTHS[match[2]]) {
    return iso(+(match[3] || 0), MONTHS[match[2]], +match[1])
  }

  match = raw.match(/^([a-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/)
  if (match && MONTHS[match[1]]) {
    return iso(+match[3], MONTHS[match[1]], +match[2])
  }

  match = raw.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)\.?,?\s+(\d{4})$/)
  if (match && MONTHS[match[2]]) {
    return iso(+match[3], MONTHS[match[2]], +match[1])
  }

  match = raw.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/)
  if (match) {
    let year = +match[3]
    if (year < 100) year += year <= 69 ? 2000 : 1900
    let a = +match[1]
    let b = +match[2]
    // Day-first by default. A value above 12 in the second slot is clearly day-first;
    // one above 12 in the first slot can only be month-first.
    let day = a
    let month = b
    if (b > 12 && a <= 12) {
      day = b
      month = a
    }
    return iso(year, month, day)
  }

  return null
}

/** Sticky match used by the tokenizer so date formats compare as one atomic value. */
export function matchDateAt(text, index) {
  DATE_RE_STICKY.lastIndex = index
  const match = DATE_RE_STICKY.exec(text)
  if (!match || match.index !== index) return null
  const canonical = canonicalDate(match[0])
  if (!canonical) return null
  return { raw: match[0], canonical }
}

/** Returns every date in the text with both its written form and canonical value. */
export function findDates(text) {
  if (!text) return []
  const found = []
  DATE_RE.lastIndex = 0
  let match
  while ((match = DATE_RE.exec(text))) {
    const canonical = canonicalDate(match[0])
    if (canonical) found.push({ raw: match[0], canonical })
    if (match.index === DATE_RE.lastIndex) DATE_RE.lastIndex++
  }
  return found
}
