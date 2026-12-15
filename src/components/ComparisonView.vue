<script setup>
import { computed, ref } from 'vue'
import { FileText, ScanText } from 'lucide-vue-next'
import { locale, t } from '../i18n'

const props = defineProps({
  doc1: { type: Object, default: null },
  doc2: { type: Object, default: null },
  rows: { type: Array, default: () => [] },
  activeChange: { type: Number, default: -1 },
})

const scrollEl = ref(null)

const words1 = computed(() => (props.doc1?.text?.match(/\S+/g) || []).length)
const words2 = computed(() => (props.doc2?.text?.match(/\S+/g) || []).length)
const number = (value) => new Intl.NumberFormat(locale.value).format(value)

function rowActive(row) {
  return [...row.left, ...row.right].some((segment) => segment.changeId === props.activeChange)
}

function rowChanged(row) {
  return [...row.left, ...row.right].some((segment) => segment.changeId)
}

function scrollToChange(id) {
  const container = scrollEl.value
  const target = container?.querySelector(`[data-change="${id}"]`)
  if (!container || !target) return
  const box = container.getBoundingClientRect()
  const rect = target.getBoundingClientRect()
  const top = container.scrollTop + rect.top - box.top - (container.clientHeight - rect.height) / 2
  container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
}

defineExpose({ scrollEl, scrollToChange })
</script>

<template>
  <section class="card flex min-w-0 flex-col overflow-hidden border border-base-300 bg-base-100 shadow-sm md:h-[calc(100vh-10rem)]">
    <header class="grid shrink-0 grid-cols-2 border-b border-base-300">
      <div class="flex min-w-0 items-center gap-2 px-3 py-3 sm:px-4">
        <FileText class="size-4 shrink-0 text-primary" />
        <h2 class="shrink-0 text-xs font-extrabold uppercase tracking-wider text-base-content/70">{{ t('original') }}</h2>
        <span v-if="doc1" class="badge badge-primary badge-xs font-bold">{{ doc1.kind?.toUpperCase() }}</span>
        <span v-if="doc1?.ocr" class="badge badge-warning badge-xs gap-1">
          <ScanText class="size-2.5" /> {{ t('scanned') }}
        </span>
        <span class="ml-auto hidden truncate text-xs font-medium text-base-content/50 sm:block" :title="doc1?.name">
          {{ doc1?.name }}
        </span>
        <span v-if="doc1" class="shrink-0 text-xs text-base-content/40">{{ number(words1) }}</span>
      </div>
      <div class="flex min-w-0 items-center gap-2 border-l border-base-300 px-3 py-3 sm:px-4">
        <FileText class="size-4 shrink-0 text-primary" />
        <h2 class="shrink-0 text-xs font-extrabold uppercase tracking-wider text-base-content/70">{{ t('modified') }}</h2>
        <span v-if="doc2" class="badge badge-primary badge-xs font-bold">{{ doc2.kind?.toUpperCase() }}</span>
        <span v-if="doc2?.ocr" class="badge badge-warning badge-xs gap-1">
          <ScanText class="size-2.5" /> {{ t('scanned') }}
        </span>
        <span class="ml-auto hidden truncate text-xs font-medium text-base-content/50 sm:block" :title="doc2?.name">
          {{ doc2?.name }}
        </span>
        <span v-if="doc2" class="shrink-0 text-xs text-base-content/40">{{ number(words2) }}</span>
      </div>
    </header>

    <div ref="scrollEl" class="paper-scroll min-h-0 flex-1 overflow-auto bg-base-200/60 p-2 sm:p-4">
      <div class="mx-auto min-h-full overflow-hidden rounded-lg border border-base-300 bg-white shadow-sm">
        <div class="grid grid-cols-2">
          <template v-for="(row, index) in rows" :key="index">
            <div
              class="doc-text min-w-0 border-r border-base-200 px-3 py-0.5 text-slate-900 sm:px-5"
              :class="[
                rowActive(row) ? 'bg-warning/10' : '',
                row.spacer ? 'min-h-[1.4em]' : '',
                rowChanged(row) && !row.left.length ? 'bg-base-200/25' : '',
              ]"
            >
              <template v-for="(segment, segmentIndex) in row.left" :key="segmentIndex">
                <span v-if="segment.type === 'equal'">{{ segment.text }}</span>
                <del
                  v-else-if="segment.type === 'removed'"
                  :data-change="segment.changeId"
                  class="diff-removed"
                  :class="{ 'diff-active': activeChange === segment.changeId }"
                >{{ segment.text }}</del>
                <ins
                  v-else
                  :data-change="segment.changeId"
                  class="diff-added"
                  :class="{ 'diff-active': activeChange === segment.changeId }"
                >{{ segment.text }}</ins>
              </template>
            </div>
            <div
              class="doc-text min-w-0 px-3 py-0.5 text-slate-900 sm:px-5"
              :class="[
                rowActive(row) ? 'bg-warning/10' : '',
                row.spacer ? 'min-h-[1.4em]' : '',
                rowChanged(row) && !row.right.length ? 'bg-base-200/25' : '',
              ]"
            >
              <template v-for="(segment, segmentIndex) in row.right" :key="segmentIndex">
                <span v-if="segment.type === 'equal'">{{ segment.text }}</span>
                <del
                  v-else-if="segment.type === 'removed'"
                  :data-change="segment.changeId"
                  class="diff-removed"
                  :class="{ 'diff-active': activeChange === segment.changeId }"
                >{{ segment.text }}</del>
                <ins
                  v-else
                  :data-change="segment.changeId"
                  class="diff-added"
                  :class="{ 'diff-active': activeChange === segment.changeId }"
                >{{ segment.text }}</ins>
              </template>
            </div>
          </template>
        </div>
      </div>
    </div>
  </section>
</template>
