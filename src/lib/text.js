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

function lineChunks(text) {
  return String(text || '').match(/[^\n]*\n|[^\n]+$/g) || []
}

function snippet(value, size = 140) {
  const clean = value.replace(/\s+/g, ' ').trim()
  return clean.length > size ? `${clean.slice(0, size)}…` : clean
}

function normalizeSpacing(value) {
  return String(value || '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
}

// Builds one shared whitespace layout: a newline in either version is kept,
// extra blank lines collapse to one, and both panels receive the same gaps.
function splitLayout(tokens) {
  const words = []
  const gaps = []
  let gap = ''
  for (const token of tokens) {
    if (token.kind === 'space') {
      gap += token.text
    } else {
      gaps.push(gap)
      words.push(token)
      gap = ''
    }
  }
  gaps.push(gap)
  return { words, gaps }
}

// The modified document (V2) defines the layout. The draft adopts its gaps,
// so extra carriage returns on either side cannot push the panels apart.
function mergeGap(left, right) {
  return normalizeSpacing(right)
}

function renderLayout(layout, gaps) {
  let output = gaps[0] ?? ''
  layout.words.forEach((token, index) => {
    output += token.text + (gaps[index + 1] ?? '')
  })
  return output
}

function alignedTexts(leftTokens, rightTokens) {
  const left = splitLayout(leftTokens)
  const right = splitLayout(rightTokens)
  if (left.words.length !== right.words.length) {
    return { left: joinTokens(leftTokens), right: joinTokens(rightTokens) }
  }
  const gaps = right.gaps.map((gap, index) => mergeGap(left.gaps[index] ?? '', gap))
  return { left: renderLayout(left, gaps), right: renderLayout(right, gaps) }
}

// Keep paragraph whitespace outside the redline so added blank lines do not paint bars.
function splitEdges(text) {
  const leading = text.match(/^\s*/)[0]
  const trailing = text.match(/\s*$/)[0]
  return {
    leading,
    core: text.slice(leading.length, text.length - trailing.length),
    trailing,
  }
}

function preferredGap(modified, draft) {
  return normalizeSpacing(modified) || normalizeSpacing(draft)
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
  const rows = []
  const changes = []
  const partsOut = []
  let ia = 0
  let ib = 0
  let context = ''
  let anchorId = 0
  let pending = null
  let openRow = { left: [], right: [] }

  const rowHasContent = () => openRow.left.length > 0 || openRow.right.length > 0

  const flushRow = (force = false) => {
    if (force || rowHasContent()) rows.push(openRow)
    openRow = { left: [], right: [] }
  }

  const addSpacerRows = (count) => {
    for (let index = 0; index < count; index += 1) {
      rows.push({ left: [], right: [], spacer: true })
    }
  }

  const appendRowSegment = (side, segment) => {
    const list = openRow[side]
    const last = list[list.length - 1]
    if (segment.type === 'equal' && last?.type === 'equal' && !last.changeId) {
      last.text += segment.text
    } else {
      list.push(segment)
    }
  }

  const appendEqualRows = (leftText, rightText) => {
    const leftLines = String(leftText).split('\n')
    const rightLines = String(rightText).split('\n')
    const count = Math.max(leftLines.length, rightLines.length)
    for (let index = 0; index < count; index += 1) {
      if (leftLines[index]) appendRowSegment('left', { type: 'equal', text: leftLines[index] })
      if (rightLines[index]) appendRowSegment('right', { type: 'equal', text: rightLines[index] })
      if (index < count - 1) flushRow(true)
    }
  }

  const appendChangeRows = (removed, added, leadingGap, trailingGap, changeId) => {
    const leadingBreaks = (leadingGap.match(/\n/g) || []).length
    if (leadingBreaks) {
      if (rowHasContent()) flushRow(true)
      addSpacerRows(Math.max(0, leadingBreaks - 1))
    } else if (leadingGap) {
      appendRowSegment('left', { type: 'equal', text: ' ' })
      appendRowSegment('right', { type: 'equal', text: ' ' })
    }

    if (removed.core) appendRowSegment('left', { type: 'removed', text: removed.core, changeId })
    if (added.core) appendRowSegment('right', { type: 'added', text: added.core, changeId })

    const trailingBreaks = (trailingGap.match(/\n/g) || []).length
    if (trailingBreaks) {
      flushRow(true)
      addSpacerRows(Math.max(0, trailingBreaks - 1))
    } else if (trailingGap) {
      appendRowSegment('left', { type: 'equal', text: ' ' })
      appendRowSegment('right', { type: 'equal', text: ' ' })
    }
  }

  const pushEqualLines = (leftText, rightText) => {
    const leftLines = lineChunks(leftText)
    const rightLines = lineChunks(rightText)
    if (leftLines.length === rightLines.length) {
      for (let index = 0; index < leftLines.length; index += 1) {
        const anchor = `a${anchorId++}`
        if (leftLines[index]) left.push({ type: 'equal', text: leftLines[index], anchor })
        if (rightLines[index]) right.push({ type: 'equal', text: rightLines[index], anchor })
      }
      return
    }
    const anchor = `a${anchorId++}`
    if (leftText) left.push({ type: 'equal', text: leftText, anchor })
    if (rightText) right.push({ type: 'equal', text: rightText, anchor })
  }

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
      const removedEdges = splitEdges(normalizeSpacing(joinTokens(removed)))
      const addedEdges = splitEdges(normalizeSpacing(joinTokens(added)))
      const leadingGap = preferredGap(addedEdges.leading, removedEdges.leading)
      const trailingGap = preferredGap(addedEdges.trailing, removedEdges.trailing)
      const kinds = new Set([...removed, ...added].map((token) => token.kind))
      const kind = kinds.has('date') ? 'date' : kinds.has('number') ? 'number' : 'text'
      const full = `${removedEdges.core} ${addedEdges.core}`
      const id = changes.length + 1
      const change = {
        id,
        type: addedEdges.core && !removedEdges.core ? 'added' : removedEdges.core && !addedEdges.core ? 'removed' : 'updated',
        kind,
        risk: riskLevel(full, [...kinds], context),
        removedText: snippet(removedEdges.core),
        addedText: snippet(addedEdges.core),
        removedRaw: removedEdges.core,
        addedRaw: addedEdges.core,
        removedTokens: removed,
        addedTokens: added,
        search: fold(`${removedEdges.core} ${addedEdges.core}`),
        status: null,
      }
      changes.push(change)
      if (leadingGap) pushEqualLines(leadingGap, leadingGap)
      if (removedEdges.core) left.push({ type: 'removed', text: removedEdges.core, changeId: id })
      if (addedEdges.core) right.push({ type: 'added', text: addedEdges.core, changeId: id })
      if (trailingGap) pushEqualLines(trailingGap, trailingGap)
      appendChangeRows(removedEdges, addedEdges, leadingGap, trailingGap, id)
    } else {
      const gap = mergeGap(joinTokens(pending.a), joinTokens(pending.b))
      if (gap) {
        pushEqualLines(gap, gap)
        appendEqualRows(gap, gap)
      }
    }
    pending = null
  }

  for (const part of parts) {
    const length = part.value.length
    if (part.added) {
      ensurePending()
      const tokens = b.slice(ib, ib + length)
      pending.b.push(...tokens)
      pushPart('added', normalizeSpacing(joinTokens(tokens)))
      ib += length
    } else if (part.removed) {
      ensurePending()
      const tokens = a.slice(ia, ia + length)
      pending.a.push(...tokens)
      pushPart('removed', normalizeSpacing(joinTokens(tokens)))
      ia += length
    } else {
      const leftTokens = a.slice(ia, ia + length)
      const rightTokens = b.slice(ib, ib + length)
      const whitespaceOnly = [...leftTokens, ...rightTokens].every((token) => token.kind === 'space')
      const hasNewline = /[\r\n]/.test(joinTokens(rightTokens))
      if (pending && whitespaceOnly && !hasNewline) {
        pending.a.push(...leftTokens)
        pending.b.push(...rightTokens)
        pushPart('equal', joinTokens(rightTokens))
        ia += length
        ib += length
        continue
      }
      flush()
      const aligned = alignedTexts(leftTokens, rightTokens)
      pushEqualLines(aligned.left, aligned.right)
      appendEqualRows(aligned.left, aligned.right)
      pushPart('equal', aligned.right)
      context = `${context}${aligned.right}`.slice(-100)
      ia += length
      ib += length
    }
  }
  flush()
  if (rowHasContent()) flushRow(true)

  return { left, right, rows, changes, parts: partsOut }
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
