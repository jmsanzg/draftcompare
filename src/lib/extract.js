import * as pdfjs from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import mammoth from 'mammoth'
import JSZip from 'jszip'

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker

const DOCX_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const RUNNING_LINE =
  /^(?:internal|confidential|draft|drafting|borrador|confidencial|p[aá]gina\s*\d+(?:\s*(?:de|\/)\s*\d+)?|page\s*\d+(?:\s*(?:of|\/)\s*\d+)?)$/i

function extensionOf(name = '') {
  return name.split('.').pop().toLowerCase()
}

function cleanPdfPage(text) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !RUNNING_LINE.test(line))
    .join('\n')
}

function pageTextFromItems(items) {
  const positioned = items
    .filter((item) => item.str && item.str.trim())
    .map((item) => ({
      str: item.str,
      x: item.transform[4],
      width: item.width || 0,
      height: Math.abs(item.height) || Math.abs(item.transform[3]) || 10,
      y: item.transform[5],
    }))
    .sort((a, b) => b.y - a.y || a.x - b.x)

  const lines = []
  for (const item of positioned) {
    const line = lines[lines.length - 1]
    if (line && Math.abs(line.y - item.y) <= Math.max(3, item.height * 0.4)) {
      line.items.push(item)
    } else {
      lines.push({ y: item.y, items: [item] })
    }
  }

  return lines
    .map((line) => {
      line.items.sort((a, b) => a.x - b.x)
      let text = ''
      let previous = null
      for (const item of line.items) {
        if (
          previous &&
          !/\s$/.test(text) &&
          !/^\s/.test(item.str) &&
          item.x - (previous.x + previous.width) > 1
        ) {
          text += ' '
        }
        text += item.str
        previous = item
      }
      return text.trim()
    })
    .filter(Boolean)
    .join('\n')
}

let ocrWorkerPromise = null
let ocrWorkerLang = null

async function getOcrWorker(lang, onProgress) {
  const language = lang || 'eng+spa'
  if (ocrWorkerPromise && ocrWorkerLang !== language) {
    await terminateOcr()
  }
  if (!ocrWorkerPromise) {
    ocrWorkerLang = language
    // shortcut: language data and the OCR worker are fetched from the Tesseract CDN on first use.
    ocrWorkerPromise = import('tesseract.js')
      .then(({ createWorker, OEM }) =>
        createWorker(language, OEM.LSTM_ONLY, {
          logger: (message) => {
            if (message.status === 'recognizing text') {
              onProgress?.({ code: 'ocrPercent', percent: Math.round((message.progress || 0) * 100) })
            }
          },
        }),
      )
      .catch((error) => {
        ocrWorkerPromise = null
        ocrWorkerLang = null
        throw error
      })
  }
  return ocrWorkerPromise
}

async function ocrPages(pdf, pageNumbers, lang, onProgress) {
  if (!pageNumbers.length) return new Map()
  onProgress?.({ code: 'ocrStart' })
  const worker = await getOcrWorker(lang, onProgress)
  const results = new Map()
  let index = 0
  for (const pageNumber of pageNumbers) {
    index += 1
    onProgress?.({ code: 'ocrPage', page: index, total: pageNumbers.length, pdfPage: pageNumber })
    const page = await pdf.getPage(pageNumber)
    const viewport = page.getViewport({ scale: 2 })
    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(viewport.width)
    canvas.height = Math.floor(viewport.height)
    await page.render({ canvas, viewport }).promise
    const { data } = await worker.recognize(canvas)
    results.set(pageNumber, (data.text || '').trim())
  }
  return results
}

async function extractPdf(file, { ocrLang, onProgress } = {}) {
  const buffer = await file.arrayBuffer()
  const pdf = await pdfjs.getDocument({ data: buffer }).promise
  try {
    const pages = []
    const missing = []

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      onProgress?.({ code: 'pdfPage', page: pageNumber, total: pdf.numPages })
      const page = await pdf.getPage(pageNumber)
      const content = await page.getTextContent()
      const text = cleanPdfPage(pageTextFromItems(content.items))
      pages[pageNumber] = text
      if (text.replace(/\s/g, '').length < 15) missing.push(pageNumber)
    }

    let ocr = false
    // shortcut: cap OCR at 20 pages per document; raise this if scanned contracts are longer.
    const toOcr = missing.slice(0, 20)
    let unreadable = toOcr
    if (toOcr.length) {
      try {
        const ocrText = await ocrPages(pdf, toOcr, ocrLang, onProgress)
        for (const [pageNumber, text] of ocrText) {
          if (text.replace(/\s/g, '').length >= 10) {
            pages[pageNumber] = text
            ocr = true
          }
        }
        unreadable = toOcr.filter((pageNumber) => (pages[pageNumber] || '').replace(/\s/g, '').length < 10)
      } catch (error) {
        console.warn('[draftcompare] OCR failed', error)
        await terminateOcr()
      }
    }

    const text = pages.filter(Boolean).join('\n\n').trim()
    if (!text) throw new Error('NO_TEXT')
    const warning =
      missing.length > toOcr.length ? 'OCR_PAGE_LIMIT' : unreadable.length ? 'OCR_FAILED' : null
    return {
      kind: 'pdf',
      text,
      pages,
      pageCount: pdf.numPages,
      ocr,
      warning,
    }
  } finally {
    try {
      await pdf.destroy()
    } catch {
      /* ignore cleanup errors */
    }
  }
}

function xmlText(node) {
  return Array.from(node.getElementsByTagNameNS(DOCX_NS, 't'))
    .map((item) => item.textContent || '')
    .join('')
}

async function docxComments(buffer) {
  try {
    const zip = await JSZip.loadAsync(buffer.slice(0))
    const file = zip.file('word/comments.xml')
    if (!file) return []
    const xml = await file.async('string')
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    let nodes = Array.from(doc.getElementsByTagNameNS(DOCX_NS, 'comment'))
    if (!nodes.length) nodes = Array.from(doc.getElementsByTagName('w:comment'))
    return nodes
      .map((node) => ({
        id: node.getAttributeNS(DOCX_NS, 'id') || node.getAttribute('w:id') || '',
        author: node.getAttributeNS(DOCX_NS, 'author') || node.getAttribute('w:author') || 'Unknown',
        date: node.getAttributeNS(DOCX_NS, 'date') || node.getAttribute('w:date') || '',
        text: xmlText(node).trim(),
      }))
      .filter((comment) => comment.text)
  } catch {
    return []
  }
}

async function docxFallbackText(buffer) {
  const zip = await JSZip.loadAsync(buffer.slice(0))
  const file =
    zip.file('word/document.xml') ||
    zip.file('word/Document.xml') ||
    Object.entries(zip.files).find(([name]) => name.toLowerCase() === 'word/document.xml')?.[1]
  if (!file) return ''
  const xml = await file.async('string')
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  let paragraphs = Array.from(doc.getElementsByTagNameNS(DOCX_NS, 'p'))
  if (!paragraphs.length) paragraphs = Array.from(doc.getElementsByTagName('w:p'))
  return paragraphs
    .map((paragraph) => xmlText(paragraph).trim())
    .filter(Boolean)
    .join('\n')
}

async function extractDocx(file) {
  const buffer = await file.arrayBuffer()
  let text = ''
  try {
    const result = await mammoth.extractRawText({ arrayBuffer: buffer.slice(0) })
    text = (result.value || '').trim()
  } catch (error) {
    console.warn('[draftcompare] mammoth failed, using XML fallback', error)
  }
  if (!text) text = (await docxFallbackText(buffer)).trim()
  if (!text) throw new Error('NO_TEXT')
  return { kind: 'docx', text, comments: await docxComments(buffer), ocr: false }
}

async function extractImage(file, { ocrLang, onProgress } = {}) {
  onProgress?.({ code: 'ocrStart' })
  try {
    const worker = await getOcrWorker(ocrLang, onProgress)
    onProgress?.({ code: 'ocrPage', page: 1, total: 1 })
    const { data } = await worker.recognize(file)
    const text = (data.text || '').trim()
    if (!text) throw new Error('NO_TEXT')
    return { kind: 'image', text, comments: [], ocr: true }
  } catch (error) {
    await terminateOcr()
    throw error
  }
}

export async function extractDocument(file, options = {}) {
  const extension = extensionOf(file.name)
  if (extension === 'pdf') return extractPdf(file, options)
  if (extension === 'docx') return extractDocx(file)
  if (['txt', 'md', 'csv'].includes(extension)) {
    const text = (await file.text()).trim()
    if (!text) throw new Error('NO_TEXT')
    return { kind: 'txt', text, comments: [], ocr: false }
  }
  if (['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'].includes(extension)) {
    return extractImage(file, options)
  }
  if (extension === 'doc') throw new Error('DOC_UNSUPPORTED')
  throw new Error('UNSUPPORTED')
}

export async function terminateOcr() {
  if (!ocrWorkerPromise) return
  try {
    const worker = await ocrWorkerPromise
    await worker.terminate()
  } catch {
    /* ignore */
  }
  ocrWorkerPromise = null
  ocrWorkerLang = null
}
