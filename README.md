# DraftCompare

A private, in-browser comparison of a contract draft against the signed or revised copy. Built with Vue 3, Vite, DaisyUI and a small set of document libraries.

Drop a Word/PDF draft and the signed PDF (or phone photo). DraftCompare extracts the text, runs OCR when the PDF is a scan, then shows a word-level redline plus an audit of the values that matter: dates, money, percentages, deadlines and postal codes.

## Features

- **Local processing.** Documents are parsed in the browser and never uploaded. OCR downloads its language model from a CDN on first use.
- **Formats:** PDF, DOCX, TXT/MD/CSV and images (PNG/JPG/WebP/BMP/GIF). Legacy `.doc` is rejected with a clear message.
- **Scanned documents:** automatic OCR fallback for image-only PDF pages and direct OCR for images. English, Spanish or both.
- **Date intelligence:** `May 15, 2026`, `15 May 2026`, `15 de mayo de 2026`, `2026-05-15`, `15/05/2026` and `05/15/2026` are treated as the same day. A real date change is still detected and highlighted.
- **Number intelligence:** `$50,000`, `50.000 USD`, `1234567` and `$0.500` are canonicalised before diffing, while currency and percent changes remain visible.
- **Aligned shared rows:** V1 and V2 are rendered as one two-column row grid. Extra carriage returns and blank lines are collapsed into the shared layout, and each row takes the height of its taller side, so a clause that wraps to two lines on one side cannot shift the next clause on the other.
- **Side-by-side redline:** removed text in red with strike-through, added text in green and underline, active-change outline.
- **Risk summary:** high/medium/low scores that consider the surrounding clause (money, percentages, liability, termination, governing law, confidentiality, deadlines and similar).
- **Critical-data audit:** paired date/amount/percent/term/postal discrepancies, clickable to jump to the finding.
- **Word comments audit:** reads `word/comments.xml` from DOCX files and compares comments by id (added, removed, modified, unchanged).
- **Numbers & dates tab:** precise old → new rows, with clause numbering filtered out.
- **Findings ledger:** full-text search, risk/type/flagged filters, approve/flag workflow and review progress.
- **Navigation:** previous/next change, `J`/`K`/`N`/`P`, `Alt+↑`/`Alt+↓`, `A` approve, `F` flag.
- **One shared scroll surface:** both columns move together and cannot drift, even when V2 has extra clauses or schedule pages.
- **Export redline DOCX** with real Word Track Changes (`w:ins` / `w:del`) built from the same canonical comparison.
- **Print / save PDF** executive audit report.
- **Demo mode**, English/Spanish UI and light/dark themes.

## Stack

- Vue 3 (`<script setup>`), Vite
- Tailwind CSS 4 + DaisyUI 5
- `pdfjs-dist` for PDF text extraction and page rendering
- `mammoth` + `jszip` for DOCX text and comments
- `tesseract.js` for OCR (lazy-loaded)
- `diff` (jsdiff) for token-level comparison
- `docx` for Word-tracked-changes export
- `lucide-vue-next` icons
- Vitest for the comparison/date unit tests

## Run

```bash
npm install
npm run dev
```

Open the printed local URL. `?lang=es` forces Spanish, `?demo=true` opens the demo.

```bash
npm run build        # production bundle in dist/
npm run preview      # serve the production bundle
npm test             # date / comparison / audit unit tests
npm run build:pages  # GitHub Pages build with relative asset paths
npm run deploy       # build and push dist/ to the gh-pages branch
```

## How it works

1. **Extraction** normalises every input to text. PDF pages are reconstructed from positioned text items; pages with almost no extractable text are rendered to a canvas and OCR'd. DOCX uses mammoth with a raw `word/document.xml` fallback.
2. **Tokenisation** splits text into words, punctuation, whitespace, dates and numbers. Dates are replaced by a canonical `YYYY-MM-DD` comparison key and numbers by a currency/decimal-aware key, while the original text is kept for display.
3. **Diff** runs `diffArrays` over those canonical keys. Equal canonical keys with different spellings keep their original text and produce no false finding.
4. **Audit** compares date/amount/percent/term/postal sets, pairs missing values, and derives numerical/date rows from the changed tokens.
5. **Review** keeps approve/flag state in memory for the current comparison. Reports and DOCX export reuse the same comparison output.

## Project structure

```
src/
  App.vue                  application state, uploads, comparison, export
  i18n.js                  English/Spanish messages
  components/
    UploadZone.vue         drag & drop / file picker
    ComparisonView.vue     aligned two-column redline row grid
    FindingsSidebar.vue    risk, audit, findings, comments, numbers
    PrintReport.vue        printable audit report
    ToastStack.vue         notifications
  lib/
    date.js                date parsing/canonicalisation
    text.js                tokenizer, canonical diff, risk, numerical changes
    audit.js               critical-data and Word-comment audits
    extract.js             PDF/DOCX/TXT/image extraction + OCR
    exportDocx.js          tracked-changes DOCX export
```

## Known limits

- OCR is capped at the first 20 pages of a scanned PDF; raise the cap in `src/lib/extract.js` if needed.
- The comparison is text-based. It does not reproduce the original Word layout or PDF page pixels; the redline is a clean reading view plus a generated DOCX.
- OCR quality depends on scan quality. Check the OCR badge and the critical-data audit on scanned documents.
- `05/06/2026` is interpreted day-first (5 June) unless the first number is greater than 12; that follows the source app's behaviour and suits Spanish/EU contracts.
- Authentication, trials, ads and analytics from the original site are intentionally not included: this project is the document-comparison tool, not the SaaS wrapper.

The implementation is an independent Vue rewrite of the published DraftCompare workflow; no original source files were copied.
