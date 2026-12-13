<script setup>
import { computed, ref } from 'vue'
import { FileText, ScanText } from 'lucide-vue-next'
import { locale, t } from '../i18n'

const props = defineProps({
  title: { type: String, required: true },
  doc: { type: Object, default: null },
  segments: { type: Array, default: () => [] },
  activeChange: { type: Number, default: -1 },
  side: { type: String, required: true },
})
const emit = defineEmits(['scroll'])

const scrollEl = ref(null)
const words = computed(() => (props.doc?.text?.match(/\S+/g) || []).length)
const formattedWords = computed(() => new Intl.NumberFormat(locale.value).format(words.value))

function scrollToChange(id) {
  const container = scrollEl.value
  const element = container?.querySelector(`[data-change="${id}"]`)
  if (!container || !element) return
  // Scroll only the panel; scrollIntoView would also move the page away from the toolbar.
  const containerRect = container.getBoundingClientRect()
  const elementRect = element.getBoundingClientRect()
  const top =
    container.scrollTop +
    elementRect.top -
    containerRect.top -
    (container.clientHeight - elementRect.height) / 2
  container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
}

defineExpose({ scrollEl, scrollToChange })
</script>

<template>
  <section class="card flex h-full min-w-0 flex-col overflow-hidden border border-base-300 bg-base-100 shadow-sm">
    <header class="flex shrink-0 items-center gap-2 border-b border-base-300 px-4 py-3">
      <FileText class="size-4 text-primary" />
      <h2 class="text-xs font-extrabold uppercase tracking-wider text-base-content/70">{{ title }}</h2>
      <span v-if="doc" class="badge badge-primary badge-xs font-bold">{{ doc.kind.toUpperCase() }}</span>
      <span v-if="doc?.ocr" class="badge badge-warning badge-xs gap-1">
        <ScanText class="size-2.5" /> {{ t('scanned') }}
      </span>
      <span v-if="doc" class="ml-auto hidden truncate text-xs font-medium text-base-content/50 sm:block" :title="doc.name">
        {{ doc.name }}
      </span>
      <span v-if="doc" class="ml-auto shrink-0 text-xs text-base-content/40 sm:ml-2">
        {{ formattedWords }} {{ t('words') }}
      </span>
    </header>

    <div
      ref="scrollEl"
      class="paper-scroll relative min-h-[380px] flex-1 overflow-auto bg-base-200/60 p-3 sm:p-5 md:h-[calc(100vh-12.5rem)]"
      @scroll="emit('scroll', $event)"
    >
      <div v-if="!doc" class="grid h-full min-h-[340px] place-items-center px-6 text-center">
        <div>
          <div class="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-base-100 text-base-content/25 shadow-sm">
            <FileText class="size-7" />
          </div>
          <h3 class="font-bold text-base-content/60">{{ t('noDocument') }}</h3>
          <p class="mt-1 text-sm text-base-content/40">{{ t('uploadToStart') }}</p>
        </div>
      </div>

      <div
        v-else
        class="doc-text mx-auto max-w-3xl rounded-lg border border-base-300 bg-white px-5 py-8 text-slate-900 shadow-sm sm:px-6 sm:py-10 xl:px-10 xl:py-12"
      >
        <template v-for="(segment, index) in segments" :key="`${segment.type}-${index}-${segment.changeId || 0}`">
          <span v-if="segment.type === 'equal'">{{ segment.text }}</span>
          <del
            v-else-if="segment.type === 'removed'"
            :data-change="segment.changeId"
            :id="`change-${side}-${segment.changeId}`"
            class="diff-removed"
            :class="{ 'diff-active': activeChange === segment.changeId }"
          >{{ segment.text }}</del>
          <ins
            v-else
            :data-change="segment.changeId"
            :id="`change-${side}-${segment.changeId}`"
            class="diff-added"
            :class="{ 'diff-active': activeChange === segment.changeId }"
          >{{ segment.text }}</ins>
        </template>
      </div>
    </div>
  </section>
</template>
