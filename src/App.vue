<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Download,
  FileSearch,
  FileText,
  Languages,
  Loader2,
  Lock,
  Moon,
  Play,
  Printer,
  RefreshCcw,
  ShieldCheck,
  Sun,
  Upload,
} from 'lucide-vue-next'
import UploadZone from './components/UploadZone.vue'
import ComparisonView from './components/ComparisonView.vue'
import FindingsSidebar from './components/FindingsSidebar.vue'
import PrintReport from './components/PrintReport.vue'
import ToastStack from './components/ToastStack.vue'
import { compareDocuments, fold, numericChanges } from './lib/text'
import { auditDocuments, compareComments } from './lib/audit'
import { locale, t, toggleLocale } from './i18n'

const doc1 = ref(null)
const doc2 = ref(null)
const busy = reactive({ left: false, right: false })
const processing = reactive({ show: false, message: '', ocr: false })
const comparison = ref(null)
const showWelcome = ref(true)
const activeTab = ref('changes')
const filter = ref('all')
const search = ref('')
const activeChange = ref(-1)
const savedOcrLang = localStorage.getItem('draftcompare-ocr')
const ocrLang = ref(['eng+spa', 'eng', 'spa'].includes(savedOcrLang) ? savedOcrLang : 'eng+spa')
const theme = ref(document.documentElement.dataset.theme || 'draft')
const exporting = ref(false)
const toasts = ref([])
const documentView = ref(null)
const fileInput1 = ref(null)
const fileInput2 = ref(null)

const changes = computed(() => comparison.value?.changes ?? [])
const audit = computed(() => comparison.value?.audit ?? [])
const commentDiff = computed(() => comparison.value?.commentDiff ?? [])
const numeric = computed(() => comparison.value?.numeric ?? [])
const riskCounts = computed(() => {
  const counts = { high: 0, med: 0, low: 0 }
  for (const change of changes.value) counts[change.risk] += 1
  return counts
})
const reviewed = computed(() => changes.value.filter((change) => change.status).length)
const changedComments = computed(() => commentDiff.value.filter((item) => item.status !== 'unchanged').length)
const canCompare = computed(() => Boolean(doc1.value?.text && doc2.value?.text))
const filteredChanges = computed(() => {
  const query = fold(search.value)
  return changes.value.filter((change) => {
    if (filter.value === 'high' && change.risk !== 'high') return false
    if (filter.value === 'med' && change.risk !== 'med') return false
    if (filter.value === 'low' && change.risk !== 'low') return false
    if (filter.value === 'added' && change.type !== 'added') return false
    if (filter.value === 'removed' && change.type !== 'removed') return false
    if (filter.value === 'flagged' && change.status !== 'flagged') return false
    if (query && !change.search.includes(query)) return false
    return true
  })
})
const rows = computed(() => {
  if (comparison.value?.rows?.length) return comparison.value.rows
  const left = doc1.value ? [{ type: 'equal', text: doc1.value.text }] : []
  const right = doc2.value ? [{ type: 'equal', text: doc2.value.text }] : []
  return left.length || right.length ? [{ left, right }] : []
})
const changePosition = computed(() => changes.value.findIndex((change) => change.id === activeChange.value) + 1)
const summary = computed(() => {
  if (!comparison.value) return ''
  return `${changes.value.length} · ${riskCounts.value.high} ${t('high').toLowerCase()}`
})

function addToast(message, type = 'success') {
  const id = `${Date.now()}-${Math.random()}`
  toasts.value.push({ id, message, type })
  if (toasts.value.length > 4) toasts.value.shift()
  setTimeout(() => dismissToast(id), 5200)
}

function dismissToast(id) {
  toasts.value = toasts.value.filter((toast) => toast.id !== id)
}

function setProcessing(message, ocr = false) {
  processing.message = message
  processing.ocr = ocr
  processing.show = true
}

function progressMessage(progress) {
  if (progress.code === 'ocrStart') {
    setProcessing(t('ocrStart'), true)
  } else if (progress.code === 'ocrPage') {
    setProcessing(t('ocrPage', { page: progress.page, total: progress.total }), true)
  } else if (progress.code === 'ocrPercent') {
    setProcessing(t('ocrPercent', { percent: progress.percent }), true)
  } else if (progress.code === 'pdfPage') {
    setProcessing(t('pdfPage', { page: progress.page, total: progress.total }), processing.ocr)
  }
}

function errorKey(error) {
  if (error?.message === 'NO_TEXT') return 'noText'
  if (error?.message === 'UNSUPPORTED') return 'unsupported'
  if (error?.message === 'DOC_UNSUPPORTED') return 'docUnsupported'
  return 'genericError'
}

function resetComparison() {
  comparison.value = null
  activeChange.value = -1
  activeTab.value = 'changes'
  filter.value = 'all'
  search.value = ''
}

async function loadFile(side, file) {
  if (!file) return
  const busyKey = side === 1 ? 'left' : 'right'
  busy[busyKey] = true
  processing.ocr = false
  setProcessing(t('loading'))
  let loaded = false
  try {
    const { extractDocument } = await import('./lib/extract')
    const result = await extractDocument(file, { ocrLang: ocrLang.value, onProgress: progressMessage })
    const document = { ...result, name: file.name, size: file.size }
    if (side === 1) doc1.value = document
    else doc2.value = document
    showWelcome.value = false
    resetComparison()
    loaded = true
    addToast(`${t('documentLoaded')}: ${file.name}`)
    if (result.warning === 'OCR_PAGE_LIMIT') addToast(t('ocrPageLimit'), 'info')
    if (result.warning === 'OCR_FAILED') addToast(t('ocrFailed'), 'error')
  } catch (error) {
    console.error('[draftcompare] extraction failed', error)
    addToast(t(errorKey(error)), 'error')
  } finally {
    busy[busyKey] = false
    processing.show = false
  }
  if (loaded && canCompare.value) await runComparison()
}

async function runComparison() {
  if (!canCompare.value) {
    addToast(t('noBothDocs'), 'info')
    return
  }
  setProcessing(t('comparing'))
  await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 30))
  try {
    const result = compareDocuments(doc1.value.text, doc2.value.text)
    result.audit = auditDocuments(doc1.value.text, doc2.value.text)
    result.commentDiff = compareComments(doc1.value.comments || [], doc2.value.comments || [])
    result.numeric = numericChanges(result.changes)
    comparison.value = result
    activeChange.value = -1
    filter.value = 'all'
    search.value = ''
    showWelcome.value = false
    addToast(`${t('comparisonComplete')} · ${result.changes.length} ${t('findings').toLowerCase()}`)
  } catch (error) {
    console.error('[draftcompare] comparison failed', error)
    addToast(t('genericError'), 'error')
  } finally {
    processing.show = false
  }
}

function resetAll() {
  doc1.value = null
  doc2.value = null
  resetComparison()
  showWelcome.value = true
  addToast(t('auditCleared'), 'info')
}

async function swapDocuments() {
  if (!doc1.value && !doc2.value) return
  const both = canCompare.value
  const previous1 = doc1.value
  doc1.value = doc2.value
  doc2.value = previous1
  resetComparison()
  if (both) await runComparison()
}

function selectChange(id) {
  activeChange.value = id
  activeTab.value = 'changes'
  nextTick(() => documentView.value?.scrollToChange(id))
}

function stepChange(direction) {
  if (!changes.value.length) return
  const current = changes.value.findIndex((change) => change.id === activeChange.value)
  const next =
    current === -1
      ? direction > 0
        ? 0
        : changes.value.length - 1
      : (current + direction + changes.value.length) % changes.value.length
  selectChange(changes.value[next].id)
}

function toggleStatus(id, status) {
  const change = changes.value.find((item) => item.id === id)
  if (!change) return
  change.status = change.status === status ? null : status
}

function focusAudit(entity) {
  const value = entity.old || entity.new || entity.display
  const found = changes.value.find(
    (change) => change.search.includes(fold(value)) || change.search.includes(fold(entity.key)),
  )
  if (found) selectChange(found.id)
  else {
    search.value = value
    filter.value = 'all'
    activeTab.value = 'changes'
  }
}

function focusNumeric(row) {
  const value = row.old !== '—' ? row.old : row.new
  const found = changes.value.find(
    (change) => change.search.includes(fold(value)) || change.removedRaw.includes(value) || change.addedRaw.includes(value),
  )
  if (found) selectChange(found.id)
  else addToast(t('noFilterMatch'), 'info')
}

async function exportDocx() {
  if (!comparison.value) return
  exporting.value = true
  try {
    const { exportRedlineDocx } = await import('./lib/exportDocx')
    await exportRedlineDocx(doc1.value, doc2.value, {
      changes: changes.value.length,
      high: riskCounts.value.high,
      med: riskCounts.value.med,
      low: riskCounts.value.low,
      audit: audit.value.length,
      parts: comparison.value.parts,
    })
    addToast(t('exportDone'))
  } catch (error) {
    console.error('[draftcompare] export failed', error)
    addToast(t('exportFailed'), 'error')
  } finally {
    exporting.value = false
  }
}

function printReport() {
  if (!comparison.value) return
  window.print()
}

function toggleTheme() {
  theme.value = theme.value === 'draft' ? 'draftdark' : 'draft'
  document.documentElement.dataset.theme = theme.value
  localStorage.setItem('draftcompare-theme', theme.value)
}

function openFileInput(side) {
  const input = side === 1 ? fileInput1.value : fileInput2.value
  input?.click()
}

function onFileInput(event, side) {
  const file = event.target.files?.[0]
  if (file) loadFile(side, file)
  event.target.value = ''
}

function shortName(name = '') {
  return name.length > 18 ? `${name.slice(0, 16)}…` : name
}

function onKeydown(event) {
  const tag = event.target?.tagName?.toUpperCase()
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable) return
  if (!comparison.value) return
  if (event.altKey && event.key === 'ArrowDown') {
    event.preventDefault()
    stepChange(1)
    return
  }
  if (event.altKey && event.key === 'ArrowUp') {
    event.preventDefault()
    stepChange(-1)
    return
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const key = event.key.toLowerCase()
  if (key === 'j' || key === 'n') {
    event.preventDefault()
    stepChange(1)
  } else if (key === 'k' || key === 'p') {
    event.preventDefault()
    stepChange(-1)
  } else if (key === 'a' && activeChange.value > 0) {
    event.preventDefault()
    toggleStatus(activeChange.value, 'approved')
  } else if (key === 'f' && activeChange.value > 0) {
    event.preventDefault()
    toggleStatus(activeChange.value, 'flagged')
  }
}

const demoText1 = `MUTUAL NON-DISCLOSURE AGREEMENT

This Agreement is made as of May 15, 2026, between Acme Holdings S.L., a company organized under the laws of Spain, and Northwind Partners Ltd., a company organized under the laws of England and Wales.

1. PURPOSE. The parties wish to explore a potential commercial relationship. The parties shall complete an initial review within 14 days.

2. DEFINITIONS. "Confidential Information" means any non-public information disclosed by one party to the other, whether orally, in writing or in any other form.

3. CONFIDENTIAL INFORMATION. The Receiver shall keep all information confidential for a period of 3 years. Late payment interest shall be 2% per month.

4. OBLIGATIONS OF THE RECEIVER. The Receiver shall use the Confidential Information solely for the purpose of this Agreement and shall protect it with at least the same care used for its own confidential information.

5. PERMITTED DISCLOSURES. The Receiver may disclose Confidential Information to its employees, officers and professional advisers who need to know it and are bound by confidentiality obligations.

6. TERM. This Agreement shall remain in force for three years from the date of signature, unless terminated earlier by mutual written consent.

7. RETURN OF INFORMATION. Upon written request, the Receiver shall return or destroy all Confidential Information and confirm in writing that it has done so.

8. GOVERNING LAW. This agreement is governed by the laws of Spain.

9. LIQUIDATED DAMAGES. In case of breach, the penalty shall be $50,000.

10. NOTICES. Notices must be sent in writing before June 1, 2026 to the addresses set out in the signature block.

11. ASSIGNMENT. Neither party may assign this Agreement without the prior written consent of the other party.

12. SEVERABILITY. If any provision is held invalid or unenforceable, the remaining provisions shall continue in full force and effect.

13. ENTIRE AGREEMENT. This Agreement constitutes the entire understanding between the parties and supersedes all prior discussions and proposals.

14. COUNTERPARTS. This Agreement may be executed in counterparts, each of which shall be deemed an original and all of which together shall constitute one instrument.

15. SIGNATURES. The parties have executed this Agreement as of the date first written above.`

const demoText2 = `MUTUAL NON-DISCLOSURE AGREEMENT (REVISED)

This Agreement is made as of 15/05/2026, between Acme Holdings S.L., a company organized under the laws of Spain, and Northwind Partners Ltd., a company organized under the laws of England and Wales.

1. PURPOSE. The parties wish to explore a potential business relationship. The parties shall complete an initial review within 21 days.

2. DEFINITIONS. "Confidential Information" means any non-public information disclosed by one party to the other, whether orally, in writing or in any other form.

3. CONFIDENTIAL INFORMATION. The Receiver shall keep all information confidential for a period of 5 years. Late payment interest shall be 3% per month.

4. OBLIGATIONS OF THE RECEIVER. The Receiver shall use the Confidential Information solely for the purpose of this Agreement and shall protect it with at least the same care used for its own confidential information.

5. PERMITTED DISCLOSURES. The Receiver may disclose Confidential Information to its employees, officers and professional advisers who need to know it and are bound by confidentiality obligations.

6. TERM. This Agreement shall remain in force for three years from the date of signature, unless terminated earlier by mutual written consent.

7. RETURN OF INFORMATION. Upon written request, the Receiver shall return or destroy all Confidential Information and confirm in writing that it has done so.

8. GOVERNING LAW. This agreement is governed by the laws of the United Kingdom.

9. LIQUIDATED DAMAGES. In case of breach, the penalty shall be $75,000.

10. NOTICES. Notices must be sent in writing before June 15, 2026 to the addresses set out in the signature block.

11. ASSIGNMENT. Neither party may assign this Agreement at its sole discretion.

12. SEVERABILITY. If any provision is held invalid or unenforceable, the remaining provisions shall continue in full force and effect.

13. ENTIRE AGREEMENT. This Agreement constitutes the entire understanding between the parties and supersedes all prior discussions and proposals.

14. COUNTERPARTS. This Agreement may be executed in counterparts, each of which shall be deemed an original and all of which together shall constitute one instrument.

15. SIGNATURES. The parties have executed this Agreement as of the date first written above.

16. ARBITRATION. Any dispute arising out of or in connection with this Agreement shall be resolved by arbitration in London under the rules of the LCIA.

SCHEDULE A - SERVICE LEVELS

A.1 Northwind shall maintain a response time of four business hours for critical incidents.

A.2 Monthly service reports shall be delivered within five business days after the end of each month.

A.3 Service credits shall not exceed 10% of the monthly fee.

17. DATA PROTECTION. Each party shall comply with applicable data protection laws and shall not transfer personal data without a lawful basis.`

async function loadDemo() {
  doc1.value = {
    name: 'NDA_v1_Draft.docx',
    kind: 'demo',
    text: demoText1,
    comments: [
      { id: '1', author: 'Legal', date: '2026-05-10T10:00:00Z', text: 'Confirm the governing law with the client.' },
    ],
    ocr: false,
  }
  doc2.value = {
    name: 'NDA_v2_Signed.pdf',
    kind: 'demo',
    text: demoText2,
    comments: [
      { id: '1', author: 'Legal', date: '2026-05-12T09:00:00Z', text: 'Governing law changed to the United Kingdom.' },
      { id: '2', author: 'Counsel', date: '2026-05-12T09:10:00Z', text: 'Add arbitration in London.' },
      { id: '3', author: 'Counsel', date: '2026-05-12T09:15:00Z', text: 'Review the service credits cap in Schedule A.' },
    ],
    ocr: false,
  }
  showWelcome.value = false
  resetComparison()
  await runComparison()
  addToast(t('demoScrollHint'), 'info')
}

watch(ocrLang, (value) => localStorage.setItem('draftcompare-ocr', value))
watch(locale, (value) => {
  document.documentElement.lang = value
})

onMounted(() => {
  document.documentElement.dataset.theme = theme.value
  document.documentElement.lang = locale.value
  localStorage.setItem('draftcompare-theme', theme.value)
  window.addEventListener('keydown', onKeydown)
  if (new URLSearchParams(window.location.search).get('demo') === 'true') loadDemo()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  import('./lib/extract').then(({ terminateOcr }) => terminateOcr())
})
</script>

<template>
  <div id="app-shell" class="min-h-screen">
    <header class="sticky top-0 z-40 border-b border-base-300 bg-base-100/95 backdrop-blur">
      <div class="mx-auto flex max-w-[1800px] items-center gap-3 px-4 py-2.5">
        <div class="flex min-w-0 items-center gap-2.5">
          <div class="grid size-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-content shadow-sm">
            <FileSearch class="size-5" />
          </div>
          <div class="min-w-0 leading-tight">
            <div class="flex items-center gap-2">
              <span class="truncate text-base font-black tracking-tight">{{ t('appName') }}</span>
              <span class="badge badge-success badge-xs hidden gap-1 sm:flex">
                <Lock class="size-2.5" /> {{ t('badgePrivate') }}
              </span>
            </div>
            <p class="hidden text-[11px] font-medium text-base-content/45 sm:block">{{ t('tagline') }}</p>
          </div>
        </div>

        <div class="ml-auto flex items-center gap-1">
          <button class="btn btn-ghost btn-sm gap-1.5 px-2" :title="t('language')" @click="toggleLocale">
            <Languages class="size-4" />
            <span class="text-xs font-bold uppercase">{{ locale }}</span>
          </button>
          <button class="btn btn-ghost btn-sm btn-circle" :title="t('darkMode')" @click="toggleTheme">
            <Sun v-if="theme === 'draftdark'" class="size-4" />
            <Moon v-else class="size-4" />
          </button>
        </div>
      </div>

      <div class="mx-auto flex max-w-[1800px] flex-wrap items-center gap-1.5 border-t border-base-200 px-4 py-2">
        <button class="btn btn-ghost btn-sm gap-1.5" :title="t('uploadOriginal')" :aria-label="t('uploadOriginal')" @click="openFileInput(1)">
          <Upload class="size-3.5" />
          <span class="hidden sm:inline">{{ t('uploadOriginal') }}</span>
          <span v-if="doc1" class="badge badge-primary badge-xs max-w-[8rem] truncate">{{ shortName(doc1.name) }}</span>
        </button>
        <button class="btn btn-ghost btn-sm gap-1.5" :title="t('uploadModified')" :aria-label="t('uploadModified')" @click="openFileInput(2)">
          <Upload class="size-3.5" />
          <span class="hidden sm:inline">{{ t('uploadModified') }}</span>
          <span v-if="doc2" class="badge badge-primary badge-xs max-w-[8rem] truncate">{{ shortName(doc2.name) }}</span>
        </button>
        <button class="btn btn-ghost btn-sm btn-square" :title="t('swap')" :disabled="!doc1 && !doc2" @click="swapDocuments">
          <ArrowLeftRight class="size-4" />
        </button>

        <div class="mx-0.5 hidden h-6 w-px bg-base-300 sm:block"></div>

        <button class="btn btn-primary btn-sm gap-1.5" :disabled="!canCompare || processing.show" @click="runComparison">
          <Play class="size-3.5" /> {{ t('runAudit') }}
        </button>
        <button class="btn btn-ghost btn-sm gap-1.5" :title="t('reset')" :aria-label="t('reset')" :disabled="!doc1 && !doc2" @click="resetAll">
          <RefreshCcw class="size-3.5" /> <span class="hidden md:inline">{{ t('reset') }}</span>
        </button>

        <div class="mx-0.5 hidden h-6 w-px bg-base-300 sm:block"></div>

        <button class="btn btn-ghost btn-sm gap-1.5" :title="t('exportRedline')" :aria-label="t('exportRedline')" :disabled="!comparison || exporting" @click="exportDocx">
          <Loader2 v-if="exporting" class="size-3.5 animate-spin" />
          <Download v-else class="size-3.5" />
          <span class="hidden lg:inline">{{ t('exportRedline') }}</span>
        </button>
        <button class="btn btn-ghost btn-sm gap-1.5" :title="t('pdfReport')" :aria-label="t('pdfReport')" :disabled="!comparison" @click="printReport">
          <Printer class="size-3.5" />
          <span class="hidden lg:inline">{{ t('pdfReport') }}</span>
        </button>

        <div class="mx-0.5 hidden h-6 w-px bg-base-300 md:block"></div>

        <div class="hidden items-center gap-1 sm:flex">
          <button class="btn btn-ghost btn-sm btn-square" :title="t('previousChange')" :disabled="!changes.length" @click="stepChange(-1)">
            <ChevronUp class="size-4" />
          </button>
          <span class="min-w-14 text-center text-xs font-bold text-base-content/60">
            {{ changes.length ? `${changePosition} / ${changes.length}` : '0 / 0' }}
          </span>
          <button class="btn btn-ghost btn-sm btn-square" :title="t('nextChange')" :disabled="!changes.length" @click="stepChange(1)">
            <ChevronDown class="size-4" />
          </button>
        </div>

        <span v-if="comparison" class="ml-auto hidden items-center gap-2 text-xs font-semibold text-base-content/55 lg:flex">
          <ShieldCheck class="size-4 text-success" />
          {{ summary }}
        </span>
      </div>

      <input ref="fileInput1" type="file" class="hidden" accept=".pdf,.docx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp,.bmp,.gif" @change="onFileInput($event, 1)" />
      <input ref="fileInput2" type="file" class="hidden" accept=".pdf,.docx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp,.bmp,.gif" @change="onFileInput($event, 2)" />
    </header>

    <main v-if="showWelcome" class="mx-auto max-w-5xl px-4 py-10 sm:py-14">
      <div class="text-center">
        <span class="badge badge-primary badge-outline gap-1.5 px-3 py-2 text-xs font-bold">
          <ShieldCheck class="size-3.5" /> {{ t('badgePrivate') }}
        </span>
        <h1 class="mx-auto mt-5 max-w-3xl text-3xl font-black leading-tight tracking-tight sm:text-5xl">
          {{ t('welcomeTitle') }}
        </h1>
        <p class="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-base-content/60 sm:text-base">
          {{ t('welcomeSubtitle') }}
        </p>
        <div class="mt-6 flex flex-wrap items-center justify-center gap-3 text-xs font-semibold text-base-content/55">
          <span class="flex items-center gap-1.5"><FileText class="size-4 text-primary" /> {{ t('featureDiff') }}</span>
          <span class="hidden text-base-300 sm:inline">·</span>
          <span class="flex items-center gap-1.5"><FileSearch class="size-4 text-primary" /> {{ t('featureOcr') }}</span>
          <span class="hidden text-base-300 sm:inline">·</span>
          <span class="flex items-center gap-1.5"><ShieldCheck class="size-4 text-primary" /> {{ t('featureAudit') }}</span>
        </div>
      </div>

      <div class="mt-9 grid gap-4 md:grid-cols-2">
        <UploadZone
          :title="t('originalDocument')"
          :hint="t('originalHint')"
          :doc="doc1"
          :busy="busy.left"
          @file="loadFile(1, $event)"
        />
        <UploadZone
          :title="t('modifiedDocument')"
          :hint="t('modifiedHint')"
          :doc="doc2"
          :busy="busy.right"
          @file="loadFile(2, $event)"
        />
      </div>

      <div class="mt-6 flex flex-col items-center justify-between gap-4 rounded-2xl border border-base-300 bg-base-100 p-4 sm:flex-row">
        <label class="flex items-center gap-2 text-xs font-semibold text-base-content/60">
          <Languages class="size-4 text-primary" />
          {{ t('ocrLanguage') }}
          <select v-model="ocrLang" class="select select-bordered select-sm">
            <option value="eng+spa">English + Español</option>
            <option value="eng">English</option>
            <option value="spa">Español</option>
          </select>
        </label>
        <button class="btn btn-accent btn-sm gap-2" @click="loadDemo">
          <Play class="size-4" /> {{ t('demo') }}
        </button>
      </div>

      <p class="mx-auto mt-5 max-w-3xl text-center text-[11px] leading-relaxed text-base-content/40">
        {{ t('privacy') }}
      </p>
    </main>

    <main v-else class="mx-auto max-w-[1800px] px-3 py-4 sm:px-4">
      <div class="mb-3 flex flex-wrap items-center gap-2">
        <span class="badge badge-primary gap-1 font-bold">{{ changes.length }} {{ t('findings') }}</span>
        <span class="badge badge-error badge-outline font-semibold">{{ riskCounts.high }} {{ t('high') }}</span>
        <span class="badge badge-warning badge-outline font-semibold">{{ riskCounts.med }} {{ t('medium') }}</span>
        <span v-if="audit.length" class="badge badge-outline font-semibold">{{ audit.length }} {{ t('criticalData') }}</span>
        <span v-if="changedComments" class="badge badge-outline font-semibold">{{ changedComments }} {{ t('commentsChanged') }}</span>
        <span v-if="numeric.length" class="badge badge-outline font-semibold">{{ numeric.length }} {{ t('numbers') }}</span>
        <span class="ml-auto hidden text-[11px] font-medium text-base-content/40 md:block">
          J / K · A / F · Alt + ↑ ↓
        </span>
      </div>

      <div class="grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
        <FindingsSidebar
          v-model:tab="activeTab"
          v-model:filter="filter"
          v-model:search="search"
          class="order-2 max-h-[75vh] xl:order-1 xl:max-h-none xl:h-[calc(100vh-10rem)] xl:sticky xl:top-[7.2rem]"
          :changes="changes"
          :filtered-changes="filteredChanges"
          :risk-counts="riskCounts"
          :audit="audit"
          :active-change="activeChange"
          :comment-diff="commentDiff"
          :numeric="numeric"
          :reviewed="reviewed"
          @select="selectChange"
          @approve="toggleStatus($event, 'approved')"
          @flag="toggleStatus($event, 'flagged')"
          @focus-audit="focusAudit"
          @focus-numeric="focusNumeric"
        />

        <ComparisonView
          ref="documentView"
          class="order-1 min-w-0 xl:order-2"
          :doc1="doc1"
          :doc2="doc2"
          :rows="rows"
          :active-change="activeChange"
        />
      </div>
    </main>

    <div v-if="processing.show" class="fixed inset-0 z-[70] grid place-items-center bg-base-300/40 px-4 backdrop-blur-sm">
      <div class="card w-full max-w-md items-center border border-base-300 bg-base-100 p-8 text-center shadow-2xl">
        <span class="loading loading-ring loading-lg text-primary"></span>
        <p class="mt-4 text-sm font-bold">{{ processing.message }}</p>
        <p class="mt-2 text-xs leading-relaxed text-base-content/45">
          {{ processing.ocr ? t('ocrDownload') : t('privacy') }}
        </p>
      </div>
    </div>

    <ToastStack :toasts="toasts" @dismiss="dismissToast" />

    <footer v-if="!showWelcome" class="mx-auto max-w-[1800px] px-4 pb-6 pt-2 text-center text-[11px] text-base-content/35">
      {{ t('reportNote') }}
    </footer>
  </div>

  <PrintReport
    :doc1="doc1"
    :doc2="doc2"
    :changes="changes"
    :risk-counts="riskCounts"
    :audit="audit"
    :comment-diff="commentDiff"
    :numeric="numeric"
  />
</template>
