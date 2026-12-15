<script setup>
import { computed, ref } from 'vue'
import { CheckCircle2, FileText, FileUp, Loader2, ScanText } from 'lucide-vue-next'
import { locale, t } from '../i18n'

const props = defineProps({
  title: { type: String, required: true },
  hint: { type: String, default: '' },
  doc: { type: Object, default: null },
  busy: { type: Boolean, default: false },
})
const emit = defineEmits(['file'])

const input = ref(null)
const dragging = ref(false)

const words = computed(() => {
  const text = props.doc?.text || ''
  return (text.match(/\S+/g) || []).length
})

const kind = computed(() => (props.doc?.kind || '').toUpperCase())
const formattedWords = computed(() => new Intl.NumberFormat(locale.value).format(words.value))

function openPicker() {
  if (!props.busy) input.value?.click()
}

function onChange(event) {
  const file = event.target.files?.[0]
  if (file) emit('file', file)
  event.target.value = ''
}

function onDrop(event) {
  dragging.value = false
  if (props.busy) return
  const file = event.dataTransfer?.files?.[0]
  if (file) emit('file', file)
}
</script>

<template>
  <div
    class="dropzone card relative cursor-pointer overflow-hidden border-2 border-dashed border-base-300 bg-base-100 p-6 sm:p-8"
    :class="{ 'is-dragging': dragging }"
    role="button"
    tabindex="0"
    :aria-label="title"
    @click="openPicker"
    @keydown.enter.prevent="openPicker"
    @keydown.space.prevent="openPicker"
    @dragenter.prevent="dragging = true"
    @dragover.prevent="dragging = true"
    @dragleave.prevent="dragging = false"
    @drop.prevent="onDrop"
  >
    <input
      ref="input"
      type="file"
      class="hidden"
      accept=".pdf,.docx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp,.bmp,.gif"
      @change="onChange"
    />

    <div v-if="busy" class="flex min-h-44 flex-col items-center justify-center gap-3 text-primary">
      <Loader2 class="size-9 animate-spin" />
      <p class="text-sm font-semibold">{{ t('loading') }}</p>
    </div>

    <template v-else-if="doc">
      <div class="flex items-start gap-4">
        <div class="grid size-12 shrink-0 place-items-center rounded-xl bg-success/10 text-success">
          <CheckCircle2 class="size-7" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="badge badge-success badge-sm font-bold">{{ kind }}</span>
            <span v-if="doc.ocr" class="badge badge-warning badge-sm gap-1">
              <ScanText class="size-3" /> {{ t('scanned') }}
            </span>
            <span v-if="doc.pageCount" class="text-xs text-base-content/50">
              {{ doc.pageCount }} {{ t('pages') }}
            </span>
          </div>
          <p class="mt-2 truncate text-base font-bold" :title="doc.name">{{ doc.name }}</p>
          <p class="mt-1 text-sm text-base-content/60">
            {{ formattedWords }} {{ t('words') }} · {{ hint }}
          </p>
        </div>
      </div>
      <p class="mt-5 text-xs font-medium text-primary">{{ t('dropHere') }} · {{ t('browse') }}</p>
    </template>

    <template v-else>
      <div class="flex min-h-44 flex-col items-center justify-center text-center">
        <div class="mb-4 grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
          <FileUp class="size-7" />
        </div>
        <h3 class="text-lg font-extrabold tracking-tight">{{ title }}</h3>
        <p class="mt-1 text-sm text-base-content/60">{{ hint }}</p>
        <p class="mt-4 text-sm font-semibold text-primary">{{ t('dropHere') }}</p>
        <p class="text-xs text-base-content/50">{{ t('browse') }}</p>
        <span class="badge badge-ghost badge-sm mt-4 gap-1">
          <FileText class="size-3" /> {{ t('formats') }}
        </span>
      </div>
    </template>
  </div>
</template>
