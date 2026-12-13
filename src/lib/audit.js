import { tokenize, fold } from './text'

const TERM_RE =
  /\b\d+\s+(?:calendar\s+|business\s+|working\s+)?(?:days?|months?|years?|weeks?|d[ií]as?(?:\s+(?:naturales|h[aá]biles))?|meses|a[ñn]os?)\b/giu
const POSTAL_RE = /\b\d{5}\b/g

function add(map, key, raw) {
  if (!map.has(key)) map.set(key, [])
  const values = map.get(key)
  if (!values.includes(raw)) values.push(raw)
}

function compareMap(mapA, mapB, type) {
  const onlyA = [...mapA.keys()].filter((key) => !mapB.has(key))
  const onlyB = [...mapB.keys()].filter((key) => !mapA.has(key))
  const rows = []
  const paired = Math.min(onlyA.length, onlyB.length)

  for (let index = 0; index < paired; index += 1) {
    const old = mapA.get(onlyA[index])[0]
    const next = mapB.get(onlyB[index])[0]
    rows.push({ type, old, new: next, display: `${old} → ${next}`, key: `${onlyA[index]}|${onlyB[index]}` })
  }
  for (let index = paired; index < onlyA.length; index += 1) {
    const old = mapA.get(onlyA[index])[0]
    rows.push({ type, old, new: '', display: `${old} → —`, key: onlyA[index] })
  }
  for (let index = paired; index < onlyB.length; index += 1) {
    const next = mapB.get(onlyB[index])[0]
    rows.push({ type, old: '', new: next, display: `— → ${next}`, key: onlyB[index] })
  }
  return rows
}

function termsFrom(text) {
  const map = new Map()
  for (const match of text.matchAll(TERM_RE)) add(map, fold(match[0].replace(/\s+/g, ' ')), match[0].trim())
  return map
}

function postalsFrom(text) {
  const map = new Map()
  for (const match of text.matchAll(POSTAL_RE)) {
    const value = Number(match[0])
    if (value >= 1000 && value <= 52999) add(map, match[0], match[0])
  }
  return map
}

/** Critical-data audit: dates, money, percentages, deadlines and postal codes. */
export function auditDocuments(textA, textB) {
  const a = tokenize(textA)
  const b = tokenize(textB)
  const datesA = new Map()
  const datesB = new Map()
  const amountsA = new Map()
  const amountsB = new Map()
  const percentsA = new Map()
  const percentsB = new Map()

  for (const token of a) {
    if (token.kind === 'date') add(datesA, token.norm, token.text)
    if (token.kind === 'number' && token.numberKind === 'amount') add(amountsA, token.norm, token.text)
    if (token.kind === 'number' && token.numberKind === 'percent') add(percentsA, token.norm, token.text)
  }
  for (const token of b) {
    if (token.kind === 'date') add(datesB, token.norm, token.text)
    if (token.kind === 'number' && token.numberKind === 'amount') add(amountsB, token.norm, token.text)
    if (token.kind === 'number' && token.numberKind === 'percent') add(percentsB, token.norm, token.text)
  }

  return [
    ...compareMap(datesA, datesB, 'date'),
    ...compareMap(amountsA, amountsB, 'amount'),
    ...compareMap(percentsA, percentsB, 'percent'),
    ...compareMap(termsFrom(textA), termsFrom(textB), 'term'),
    ...compareMap(postalsFrom(textA), postalsFrom(textB), 'postal'),
  ].slice(0, 80)
}

export function compareComments(commentsA = [], commentsB = []) {
  const mapB = new Map(commentsB.map((comment) => [String(comment.id), comment]))
  const matched = new Set()
  const items = []

  for (const comment of commentsA) {
    const key = String(comment.id)
    const other = mapB.get(key)
    if (other) {
      matched.add(key)
      items.push({
        status: other.text === comment.text ? 'unchanged' : 'modified',
        author: other.author || comment.author,
        date: other.date || comment.date,
        oldText: comment.text,
        newText: other.text,
      })
    } else {
      items.push({
        status: 'removed',
        author: comment.author,
        date: comment.date,
        oldText: comment.text,
        newText: '',
      })
    }
  }

  for (const comment of commentsB) {
    if (matched.has(String(comment.id))) continue
    items.push({
      status: 'added',
      author: comment.author,
      date: comment.date,
      oldText: '',
      newText: comment.text,
    })
  }

  const order = { added: 0, removed: 1, modified: 2, unchanged: 3 }
  return items.sort((x, y) => order[x.status] - order[y.status])
}
