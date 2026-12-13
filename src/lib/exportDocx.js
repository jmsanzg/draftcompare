import { diffWordsWithSpace } from 'diff'
import {
  AlignmentType,
  DeletedTextRun,
  Document,
  HeadingLevel,
  InsertedTextRun,
  Packer,
  Paragraph,
  TextRun,
} from 'docx'

const AUTHOR = 'DraftCompare'

function safeName(value) {
  return (value || 'document')
    .replace(/\.[^.]+$/, '')
    .replace(/[^\p{L}\p{N}_\- ]+/gu, '_')
    .trim()
    .slice(0, 40)
}

/** Exports a real .docx with Word-tracked insertions and deletions. */
export async function exportRedlineDocx(doc1, doc2, stats = {}) {
  const date = new Date().toISOString()
  const content = []
  let runs = []
  let revision = 1000

  const flush = () => {
    content.push(new Paragraph({ children: runs.length ? runs : undefined, spacing: { after: 160 } }))
    runs = []
  }

  const addChunk = (text, kind) => {
    const lines = text.split('\n')
    lines.forEach((line, index) => {
      if (index > 0) flush()
      if (!line) return
      if (kind === 'added') {
        runs.push(new InsertedTextRun({ id: revision++, author: AUTHOR, date, text: line }))
      } else if (kind === 'removed') {
        runs.push(new DeletedTextRun({ id: revision++, author: AUTHOR, date, text: line }))
      } else {
        runs.push(new TextRun(line))
      }
    })
  }

  const parts =
    stats.parts?.length
      ? stats.parts
      : diffWordsWithSpace(doc1.text || '', doc2.text || '').map((part) => ({
          type: part.added ? 'added' : part.removed ? 'removed' : 'equal',
          text: part.value,
        }))
  for (const part of parts) addChunk(part.text, part.type)
  flush()

  const summary = [
    `${stats.changes ?? 0} findings`,
    `${stats.high ?? 0} high risk`,
    `${stats.med ?? 0} medium risk`,
    `${stats.low ?? 0} low risk`,
    `${stats.audit ?? 0} critical-data discrepancies`,
  ].join(' · ')

  const file = new Document({
    creator: AUTHOR,
    title: 'DraftCompare redline',
    description: `${doc1.name || 'V1'} vs ${doc2.name || 'V2'}`,
    sections: [
      {
        properties: {},
        children: [
          new Paragraph({
            text: 'DraftCompare redline',
            heading: HeadingLevel.HEADING_1,
            alignment: AlignmentType.LEFT,
          }),
          new Paragraph({
            children: [
              new TextRun({ text: `${doc1.name || 'V1'}  →  ${doc2.name || 'V2'}`, italics: true }),
            ],
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: summary,
                size: 18,
                color: '666666',
              }),
            ],
            spacing: { after: 300 },
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: 'Insertions and deletions below use Word Track Changes (Review → All Markup).',
                size: 18,
                color: '666666',
              }),
            ],
            spacing: { after: 300 },
          }),
          ...content,
        ],
      },
    ],
  })

  const blob = await Packer.toBlob(file)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `DraftCompare_${safeName(doc1.name)}_vs_${safeName(doc2.name)}_redline.docx`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}
