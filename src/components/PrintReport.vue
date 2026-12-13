<script setup>
import { computed } from 'vue'
import { locale, t } from '../i18n'

const props = defineProps({
  doc1: { type: Object, default: null },
  doc2: { type: Object, default: null },
  changes: { type: Array, default: () => [] },
  riskCounts: { type: Object, default: () => ({ high: 0, med: 0, low: 0 }) },
  audit: { type: Array, default: () => [] },
  commentDiff: { type: Array, default: () => [] },
  numeric: { type: Array, default: () => [] },
})

const generated = computed(() => new Date().toLocaleString(locale.value))
const changedComments = computed(() => props.commentDiff.filter((item) => item.status !== 'unchanged'))

function auditLabel(type) {
  return t(
    {
      date: 'entityDate',
      amount: 'entityAmount',
      percent: 'entityPercent',
      term: 'entityTerm',
      postal: 'entityPostal',
      number: 'entityNumber',
    }[type] || 'entityDate',
  )
}

function typeLabel(type) {
  return type === 'added' ? t('typeAdded') : type === 'removed' ? t('typeRemoved') : t('typeUpdated')
}

function commentLabel(status) {
  if (status === 'added') return t('typeAdded')
  if (status === 'removed') return t('typeRemoved')
  if (status === 'modified') return t('typeUpdated')
  return t('unchanged')
}
</script>

<template>
  <article id="print-report" class="mx-auto max-w-4xl p-8 text-sm text-slate-900">
    <header class="border-b-2 border-slate-900 pb-4">
      <div class="text-xs font-bold uppercase tracking-[0.2em] text-indigo-700">{{ t('appName') }}</div>
      <h1 class="mt-1 text-2xl font-black tracking-tight">{{ t('reportTitle') }}</h1>
      <p class="text-slate-500">{{ t('reportSubtitle') }} · {{ generated }}</p>
    </header>

    <section class="print-break mt-5 grid grid-cols-2 gap-4">
      <div>
        <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">{{ t('originalDocument') }}</div>
        <div class="font-semibold">{{ doc1?.name || '—' }}</div>
      </div>
      <div>
        <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">{{ t('modifiedDocument') }}</div>
        <div class="font-semibold">{{ doc2?.name || '—' }}</div>
      </div>
    </section>

    <section class="print-break mt-6 grid grid-cols-4 gap-2 text-center">
      <div class="rounded border border-slate-300 p-2">
        <div class="text-xl font-black">{{ changes.length }}</div>
        <div class="text-[10px] font-bold uppercase text-slate-500">{{ t('findings') }}</div>
      </div>
      <div class="rounded border border-slate-300 p-2">
        <div class="text-xl font-black text-red-700">{{ riskCounts.high }}</div>
        <div class="text-[10px] font-bold uppercase text-slate-500">{{ t('high') }}</div>
      </div>
      <div class="rounded border border-slate-300 p-2">
        <div class="text-xl font-black text-amber-700">{{ riskCounts.med }}</div>
        <div class="text-[10px] font-bold uppercase text-slate-500">{{ t('medium') }}</div>
      </div>
      <div class="rounded border border-slate-300 p-2">
        <div class="text-xl font-black text-slate-600">{{ riskCounts.low }}</div>
        <div class="text-[10px] font-bold uppercase text-slate-500">{{ t('low') }}</div>
      </div>
    </section>

    <section class="print-break mt-6">
      <h2 class="mb-2 border-b border-slate-300 pb-1 text-base font-black">{{ t('reportCritical') }}</h2>
      <p v-if="!audit.length" class="text-slate-500">{{ t('criticalOk') }}</p>
      <table v-else class="w-full border-collapse text-left text-xs">
        <thead>
          <tr class="border-b border-slate-300 text-[10px] uppercase tracking-wider text-slate-500">
            <th class="py-1 pr-3">{{ t('reportCritical') }}</th>
            <th class="py-1">{{ t('reportDocuments') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in audit" :key="`${row.type}-${row.key}`" class="border-b border-slate-200">
            <td class="py-1 pr-3 font-semibold">{{ auditLabel(row.type) }}</td>
            <td class="py-1">{{ row.display }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <section class="print-break mt-6">
      <h2 class="mb-2 border-b border-slate-300 pb-1 text-base font-black">{{ t('reportFindings') }}</h2>
      <p v-if="!changes.length" class="text-slate-500">{{ t('reportNoFindings') }}</p>
      <table v-else class="w-full border-collapse text-left text-[11px]">
        <thead>
          <tr class="border-b border-slate-300 text-[9px] uppercase tracking-wider text-slate-500">
            <th class="py-1 pr-2">#</th>
            <th class="py-1 pr-2">{{ t('changes') }}</th>
            <th class="py-1 pr-2">{{ t('riskSummary') }}</th>
            <th class="py-1 pr-2">{{ t('original') }}</th>
            <th class="py-1">{{ t('modified') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="change in changes" :key="change.id" class="border-b border-slate-200 align-top">
            <td class="py-1 pr-2 font-bold">{{ change.id }}</td>
            <td class="py-1 pr-2">
              {{ typeLabel(change.type) }}<span v-if="change.status"> · {{ change.status === 'flagged' ? t('statusFlagged') : t('statusApproved') }}</span>
            </td>
            <td class="py-1 pr-2 uppercase">
              {{ change.risk === 'high' ? t('high') : change.risk === 'med' ? t('medium') : t('low') }}
            </td>
            <td class="max-w-[16rem] whitespace-pre-wrap py-1 pr-2 text-red-700">{{ change.removedText }}</td>
            <td class="max-w-[16rem] whitespace-pre-wrap py-1 text-emerald-700">{{ change.addedText }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <section v-if="changedComments.length" class="print-break mt-6">
      <h2 class="mb-2 border-b border-slate-300 pb-1 text-base font-black">{{ t('reportComments') }}</h2>
      <table class="w-full border-collapse text-left text-[11px]">
        <thead>
          <tr class="border-b border-slate-300 text-[9px] uppercase tracking-wider text-slate-500">
            <th class="py-1 pr-2">{{ t('comments') }}</th>
            <th class="py-1 pr-2">{{ t('original') }}</th>
            <th class="py-1">{{ t('modified') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(comment, index) in changedComments" :key="index" class="border-b border-slate-200 align-top">
            <td class="py-1 pr-2">{{ commentLabel(comment.status) }} · {{ comment.author }}</td>
            <td class="max-w-[16rem] whitespace-pre-wrap py-1 pr-2 text-red-700">{{ comment.oldText }}</td>
            <td class="max-w-[16rem] whitespace-pre-wrap py-1 text-emerald-700">{{ comment.newText }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <section v-if="numeric.length" class="print-break mt-6">
      <h2 class="mb-2 border-b border-slate-300 pb-1 text-base font-black">{{ t('reportNumbers') }}</h2>
      <table class="w-full border-collapse text-left text-[11px]">
        <tbody>
          <tr v-for="(row, index) in numeric" :key="index" class="border-b border-slate-200">
            <td class="py-1 pr-2">{{ auditLabel(row.kind) }}</td>
            <td class="py-1 pr-2 text-red-700 line-through">{{ row.old }}</td>
            <td class="py-1 text-emerald-700">→ {{ row.new }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <footer class="mt-8 border-t border-slate-300 pt-3 text-[10px] text-slate-500">
      {{ t('reportNote') }}<br />{{ t('signature') }}
    </footer>
  </article>
</template>
