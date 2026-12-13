import { diffArrays } from 'diff'
import { matchDateAt } from './date'

const WORD_RE = /[\p{L}\p{N}_]+/uy
const SPACE_RE = /[ \t\r\n\f\v]+/y
const NUMBER_RE = new RegExp(
  String.raw`(?:US\$|\$|€|£|¥|USD|EUR|GBP|JPY)\s*\d{1,3}(?:[.,]\d{3})*(?:[.,]\d+)?(?:\s*(?:%|US\$|\$|€|£|¥|USD|EUR|GBP|JPY))?|\d{1,3}(?:[.,]\d{3})*(?:[.,]\d+)?(?:\s*(?:%|US\$|\$|€|£|¥|USD|EUR|GBP|JPY))?`,
  'iy',
)

const CURRENCY = {
  $: 'usd',
  'us$': 'usd',
  usd: 'usd',
  '€': 'eur',
  eur: 'eur',
  '£': 'gbp',
  gbp: 'gbp',
  '¥': 'jpy',
  jpy: 'jpy',
}

const LEGAL_RISK =
  /indemn|liabilit|terminat|unilateral|penalt|liquidated damages|damages|breach|governing law|jurisdiction|arbitration|warrant|confidential|non-compete|exclusiv|sole discretion|irrevocabl|waiv|shall not|without prior|indemniz|responsabilidad|rescisi|penaliz|multa|garant|vencimiento|confidencialidad|arbitraje|jurisdicci[oó]n|ley aplicable/i

const NEGOTIATION = /\b(not|no|never|unless|except|without|shall|must|may|salvo|sin|nunca|deber[aá]|podr[aá])\b/i

export function fold(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeNumber(raw) {
  const lower = raw.toLowerCase()
  let currency = ''
  for (const [symbol, code] of Object.entries(CURRENCY)) {
    if (lower.includes(symbol)) {
      currency = code
      break
    }
  }
  const percent = lower.includes('%')
  const digits = lower.replace(/usd|eur|gbp|jpy/gi, '').replace(/[^\d.,]/g, '')
  if (!digits) return null

  let value
  const comma = digits.includes(',')
  const dot = digits.includes('.')
  if (comma && dot) {
    const decimal = digits.lastIndexOf(',') > digits.lastIndexOf('.') ? ',' : '.'
    const thousands = decimal === ',' ? '.' : ','
    value = Number(digits.split(thousands).join('').replace(decimal, '.'))
  } else if (comma) {
    value = /^\d{1,3}(,\d{3})+$/.test(digits) && !/^0\d/.test(digits)
      ? Number(digits.replace(/,/g, ''))
      : Number(digits.replace(',', '.'))
  } else if (dot) {
    value = /^\d{1,3}(\.\d{3})+$/.test(digits) && !/^0\d/.test(digits)
      ? Number(digits.replace(/\./g, ''))
      : Number(digits)
  } else {
    value = Number(digits)
  }
  if (!Number.isFinite(value)) return null
  return `\u0001n:${currency}:${percent ? 'p' : ''}:${value}`
}

function matchNumberAt(text, index) {
  NUMBER_RE.lastIndex = index
  const match = NUMBER_RE.exec(text)
  if (!match || match.index !== index) return null
  if (/\d/.test(match[0][0] || '') && index > 0 && /[\p{L}\p{N}_]/u.test(text[index - 1])) {
    return null
  }
  const norm = normalizeNumber(match[0])
  if (!norm) return null
  const lower = match[0].toLowerCase()
  return {
    raw: match[0],
    norm,
    numberKind: lower.includes('%') ? 'percent' : /[$€£¥]|usd|eur|gbp|jpy/.test(lower) ? 'amount' : 'number',
  }
}

function normalizePunctuation(char) {
  if (/[\u2018\u2019\u201a]/u.test(char)) return "'"
  if (/[\u201c\u201d\u201e]/u.test(char)) return '"'
  if (/[\u2013\u2014\u2212\u2012]/u.test(char)) return '-'
  return char
}

/** Splits text into comparable atoms while preserving the original text for display. */
export function tokenize(text) {
  const source = String(text || '')
  const tokens = []
  let index = 0

  while (index < source.length) {
    const date = matchDateAt(source, index)
    if (date) {
      tokens.push({ text: date.raw, norm: `\u0001d:${date.canonical}`, kind: 'date' })
      index += date.raw.length
      continue
    }

    const number = matchNumberAt(source, index)
    if (number) {
      tokens.push({
        text: number.raw,
        norm: number.norm,
        kind: 'number',
        numberKind: number.numberKind,
      })
      index += number.raw.length
      continue
    }

    WORD_RE.lastIndex = index
    const word = WORD_RE.exec(source)
    if (word && word.index === index) {
      tokens.push({ text: word[0], norm: fold(word[0]), kind: 'word' })
      index += word[0].length
      continue
    }

    SPACE_RE.lastIndex = index
    const space = SPACE_RE.exec(source)
    if (space && space.index === index) {
      tokens.push({ text: space[0], norm: ' ', kind: 'space' })
      index += space[0].length
      continue
    }

    const char = source[index]
    tokens.push({ text: char, norm: normalizePunctuation(char), kind: 'punct' })
    index += 1
  }

  return tokens
}

function joinTokens(tokens) {
  return tokens.map((token) => token.text).join('')
}

function pushSegment(list, segment) {
  const last = list[list.length - 1]
  if (last && last.type === 'equal' && segment.type === 'equal' && !last.changeId) {
    last.text += segment.text
    return
  }
  list.push(segment)
}

function snippet(value, size = 140) {
  const clean = value.replace(/\s+/g, ' ').trim()
  return clean.length > size ? `${clean.slice(0, size)}…` : clean
}

// Keep paragraph whitespace outside the redline so added blank lines do not paint bars.
function addChangedText(list, text, type, changeId) {
  if (!text) return
  if (!text.trim()) {
    pushSegment(list, { type: 'equal', text })
    return
  }
  const leading = text.match(/^\s*/)[0]
  const trailing = text.match(/\s*$/)[0]
  const core = text.slice(leading.length, text.length - trailing.length)
  if (leading) pushSegment(list, { type: 'equal', text: leading })
  list.push({ type, text: core, changeId })
  if (trailing) pushSegment(list, { type: 'equal', text: trailing })
}

export function riskLevel(text, kinds = [], context = '') {
  if (kinds.includes('date')) return 'high'
  if (/[$€£¥]|\b(?:usd|eur|gbp|jpy)\b|\d+(?:[.,]\d+)?\s*%/i.test(text)) return 'high'
  if (LEGAL_RISK.test(`${context} ${text}`)) return 'high'
  if (/\d/.test(text) || NEGOTIATION.test(text)) return 'med'
  return 'low'
}

/** Word-level comparison. Dates and numbers are canonicalised before diffing. */
export function compareDocuments(textA, textB) {
  const a = tokenize(textA)
  const b = tokenize(textB)
  const parts = diffArrays(a.map((token) => token.norm), b.map((token) => token.norm))
  const left = []
  const right = []
  const changes = []
  const partsOut = []
  let ia = 0
  let ib = 0
  let context = ''
  let pending = null

  const pushPart = (type, text) => {
    const last = partsOut[partsOut.length - 1]
    if (last && last.type === type) last.text += text
    else if (text) partsOut.push({ type, text })
  }

  const ensurePending = () => {
    if (!pending) pending = { a: [], b: [] }
  }

  const flush = () => {
    if (!pending) return
    const meaningful = [...pending.a, ...pending.b].some(
      (token) => token.kind === 'word' || token.kind === 'number' || token.kind === 'date',
    )
    if (meaningful) {
      const removed = pending.a
      const added = pending.b
      const removedText = joinTokens(removed)
      const addedText = joinTokens(added)
      const kinds = new Set([...removed, ...added].map((token) => token.kind))
      const kind = kinds.has('date') ? 'date' : kinds.has('number') ? 'number' : 'text'
      const full = `${removedText} ${addedText}`
      const id = changes.length + 1
      const change = {
        id,
        type: addedText.trim() && !removedText.trim() ? 'added' : removedText.trim() && !addedText.trim() ? 'removed' : 'updated',
        kind,
        risk: riskLevel(full, [...kinds], context),
        removedText: snippet(removedText),
        addedText: snippet(addedText),
        removedRaw: removedText,
        addedRaw: addedText,
        removedTokens: removed,
        addedTokens: added,
        search: fold(`${removedText} ${addedText}`),
        status: null,
      }
      changes.push(change)
      addChangedText(left, removedText, 'removed', id)
      addChangedText(right, addedText, 'added', id)
    } else {
      if (pending.a.length) pushSegment(left, { type: 'equal', text: joinTokens(pending.a) })
      if (pending.b.length) pushSegment(right, { type: 'equal', text: joinTokens(pending.b) })
    }
    pending = null
  }

  for (const part of parts) {
    const length = part.value.length
    if (part.added) {
      ensurePending()
      const tokens = b.slice(ib, ib + length)
      pending.b.push(...tokens)
      pushPart('added', joinTokens(tokens))
      ib += length
    } else if (part.removed) {
      ensurePending()
      const tokens = a.slice(ia, ia + length)
      pending.a.push(...tokens)
      pushPart('removed', joinTokens(tokens))
      ia += length
    } else {
      flush()
      const leftTokens = a.slice(ia, ia + length)
      const rightTokens = b.slice(ib, ib + length)
      pushSegment(left, { type: 'equal', text: joinTokens(leftTokens) })
      pushSegment(right, { type: 'equal', text: joinTokens(rightTokens) })
      const equalText = joinTokens(rightTokens)
      pushPart('equal', equalText)
      context = `${context}${equalText}`.slice(-100)
      ia += length
      ib += length
    }
  }
  flush()

  return { left, right, changes, parts: partsOut }
}

function isListMarker(tokens, index) {
  const token = tokens[index]
  const next = tokens[index + 1]
  return (
    token?.kind === 'number' &&
    token.numberKind === 'number' &&
    /^\d{1,2}$/.test(token.text.trim()) &&
    Boolean(next && /^[.)]$/.test(next.text))
  )
}

/** Turns date/number changes into precise old → new audit rows. */
export function numericChanges(changes) {
  const rows = []
  const seen = new Set()
  const collect = (tokens) =>
    tokens
      .map((token, index) => ({ token, index }))
      .filter(({ token }) => token.kind === 'date' || token.kind === 'number')

  for (const change of changes) {
    const oldTokens = collect(change.removedTokens)
    const newTokens = collect(change.addedTokens)
    if (!oldTokens.length && !newTokens.length) continue
    const oneSided = !oldTokens.length || !newTokens.length
    const count = Math.max(oldTokens.length, newTokens.length)
    for (let i = 0; i < count; i += 1) {
      if (
        oneSided &&
        ((oldTokens[i] && isListMarker(change.removedTokens, oldTokens[i].index)) ||
          (newTokens[i] && isListMarker(change.addedTokens, newTokens[i].index)))
      ) {
        continue
      }
      const oldToken = oldTokens[i]?.token
      const newToken = newTokens[i]?.token
      const oldValue = oldToken?.text ?? '—'
      const newValue = newToken?.text ?? '—'
      if (oldValue === '—' && newValue === '—') continue
      const key = `${oldValue}|${newValue}`
      if (seen.has(key)) continue
      seen.add(key)
      const numberKinds = [oldToken?.numberKind, newToken?.numberKind]
      const kind =
        oldToken?.kind === 'date' || newToken?.kind === 'date'
          ? 'date'
          : numberKinds.includes('amount')
            ? 'amount'
            : numberKinds.includes('percent')
              ? 'percent'
              : 'number'
      rows.push({
        old: oldValue.length > 48 ? `${oldValue.slice(0, 48)}…` : oldValue,
        new: newValue.length > 48 ? `${newValue.slice(0, 48)}…` : newValue,
        kind,
      })
    }
  }
  return rows
}
