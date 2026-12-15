<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import {
  AlertTriangle,
  BadgeCheck,
  CalendarClock,
  Check,
  CircleDollarSign,
  Flag,
  Hash,
  MessageSquare,
  Scale,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-vue-next'
import { locale, t } from '../i18n'

const props = defineProps({
  changes: { type: Array, default: () => [] },
  filteredChanges: { type: Array, default: () => [] },
  riskCounts: { type: Object, default: () => ({ high: 0, med: 0, low: 0 }) },
  audit: { type: Array, default: () => [] },
  activeChange: { type: Number, default: -1 },
  commentDiff: { type: Array, default: () => [] },
  numeric: { type: Array, default: () => [] },
  reviewed: { type: Number, default: 0 },
})
const emit = defineEmits(['select', 'approve', 'flag', 'focusAudit', 'focusNumeric'])

const tab = defineModel('tab', { type: String, default: 'changes' })
const filter = defineModel('filter', { type: String, default: 'all' })
const search = defineModel('search', { type: String, default: '' })

const limit = ref(120)
const listEl = ref(null)
watch([filter, search], () => {
  limit.value = 120
})
watch(
  () => props.activeChange,
  async (id) => {
    if (id < 0) return
    const index = props.filteredChanges.findIndex((change) => change.id === id)
    if (index >= limit.value) limit.value = Math.ceil((index + 1) / 120) * 120
    await nextTick()
    const container = listEl.value
    const element = container?.querySelector(`[data-change-id="${id}"]`)
    if (!container || !element) return
    const box = container.getBoundingClientRect()
    const target = element.getBoundingClientRect()
    if (target.top < box.top || target.bottom > box.bottom) {
      container.scrollTop += target.top - box.top - (container.clientHeight - target.height) / 2
    }
  },
)
const visibleChanges = computed(() => props.filteredChanges.slice(0, limit.value))
const changedComments = computed(() => props.commentDiff.filter((item) => item.status !== 'unchanged').length)
const commentBadge = computed(() => {
  if (!props.commentDiff.length) return 0
  return changedComments.value || props.commentDiff.length
})

function riskBox(key) {
  filter.value = filter.value === key ? 'all' : key
}

function typeLabel(type) {
  return type === 'added' ? t('typeAdded') : type === 'removed' ? t('typeRemoved') : t('typeUpdated')
}

function typeClass(type) {
  if (type === 'added') return 'badge-success'
  if (type === 'removed') return 'badge-error'
  return 'badge-warning'
}

function riskClass(risk) {
  if (risk === 'high') return 'badge-error'
  if (risk === 'med') return 'badge-warning'
  return 'badge-ghost'
}

function riskText(risk) {
  return risk === 'high' ? t('riskHigh') : risk === 'med' ? t('riskMed') : t('riskLow')
}

function auditLabel(type) {
  return t(
    {
      date: 'entityDate',
      amount: 'entityAmount',
      percent: 'entityPercent',
      term: 'entityTerm',
      postal: 'entityPostal',
    }[type] || 'entityDate',
  )
}

function auditIcon(type) {
  if (type === 'date') return CalendarClock
  if (type === 'amount' || type === 'percent') return CircleDollarSign
  if (type === 'postal') return Hash
  return Scale
}

function commentDate(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(locale.value)
}

function selectChange(id) {
  emit('select', id)
}
</script>

<template>
  <aside class="card flex min-h-0 flex-col overflow-hidden border border-base-300 bg-base-100 shadow-sm">
    <div class="shrink-0 border-b border-base-300 bg-base-200/60 p-2">
      <div role="tablist" class="tabs tabs-box grid grid-cols-3 bg-base-100">
        <button
          role="tab"
          :aria-selected="tab === 'changes'"
          class="tab gap-1.5 px-2 text-[11px] font-bold sm:text-xs"
          :class="{ 'tab-active': tab === 'changes' }"
          @click="tab = 'changes'"
        >
          <Sparkles class="size-3.5" />
          <span>{{ t('tabChanges') }}</span>
          <span v-if="changes.length" class="badge badge-primary badge-xs">{{ changes.length }}</span>
        </button>
        <button
          role="tab"
          :aria-selected="tab === 'comments'"
          class="tab gap-1.5 px-2 text-[11px] font-bold sm:text-xs"
          :class="{ 'tab-active': tab === 'comments' }"
          @click="tab = 'comments'"
        >
          <MessageSquare class="size-3.5" />
          <span>{{ t('tabComments') }}</span>
          <span v-if="commentBadge" class="badge badge-primary badge-xs">{{ commentBadge }}</span>
        </button>
        <button
          role="tab"
          :aria-selected="tab === 'numbers'"
          class="tab gap-1.5 px-2 text-[11px] font-bold sm:text-xs"
          :class="{ 'tab-active': tab === 'numbers' }"
          @click="tab = 'numbers'"
        >
          <Hash class="size-3.5" />
          <span>{{ t('tabNumbers') }}</span>
          <span v-if="numeric.length" class="badge badge-primary badge-xs">{{ numeric.length }}</span>
        </button>
      </div>
    </div>

    <div v-if="tab === 'changes'" class="flex min-h-0 flex-1 flex-col">
      <div class="shrink-0 px-4 pt-4">
        <p class="mb-2 text-[10px] font-extrabold uppercase tracking-widest text-base-content/45">
          {{ t('riskSummary') }}
        </p>
        <div class="grid grid-cols-3 gap-2">
          <button
            v-for="item in [
              { key: 'high', label: t('high'), value: riskCounts.high, color: 'text-error' },
              { key: 'med', label: t('medium'), value: riskCounts.med, color: 'text-warning' },
              { key: 'low', label: t('low'), value: riskCounts.low, color: 'text-base-content/60' },
            ]"
            :key="item.key"
            class="rounded-xl border bg-base-100 px-2 py-2.5 text-center transition hover:border-primary/50"
            :class="filter === item.key ? 'border-primary ring-1 ring-primary' : 'border-base-300'"
            @click="riskBox(item.key)"
          >
            <span class="block text-xl font-black" :class="item.color">{{ item.value }}</span>
            <span class="text-[10px] font-bold uppercase tracking-wide text-base-content/50">{{ item.label }}</span>
          </button>
        </div>
      </div>

      <div class="mt-4 shrink-0 border-y border-base-300 bg-base-200/40">
        <div class="flex items-center justify-between px-4 py-2">
          <p class="text-[10px] font-extrabold uppercase tracking-widest text-base-content/45">
            {{ t('criticalData') }}
          </p>
          <ShieldAlert class="size-3.5 text-base-content/35" />
        </div>
        <div class="max-h-36 overflow-y-auto px-3 pb-3">
          <p v-if="!audit.length" class="px-1 text-xs leading-relaxed text-base-content/50">
            {{ changes.length ? t('criticalOk') : t('criticalEmpty') }}
          </p>
          <button
            v-for="entity in audit"
            :key="`${entity.type}-${entity.key}`"
            class="mb-1.5 flex w-full items-start gap-2 rounded-lg border border-base-300 bg-base-100 px-2.5 py-2 text-left transition hover:border-primary/50"
            @click="emit('focusAudit', entity)"
          >
            <component :is="auditIcon(entity.type)" class="mt-0.5 size-3.5 shrink-0 text-warning" />
            <span class="min-w-0">
              <span class="block text-[9px] font-extrabold uppercase tracking-wider text-base-content/40">
                {{ auditLabel(entity.type) }}
              </span>
              <span class="block truncate text-xs font-semibold">{{ entity.display }}</span>
            </span>
          </button>
        </div>
      </div>

      <div class="flex shrink-0 items-center justify-between px-4 pb-2 pt-3">
        <p class="text-[10px] font-extrabold uppercase tracking-widest text-base-content/45">
          {{ t('findings') }} ({{ changes.length }})
        </p>
        <span v-if="reviewed" class="text-[10px] font-bold text-success">
          ✓ {{ reviewed }}/{{ changes.length }} {{ t('reviewed') }}
        </span>
      </div>

      <div class="shrink-0 space-y-2 px-4 pb-3">
        <label class="input input-sm input-bordered flex items-center gap-2 bg-base-100">
          <Search class="size-3.5 opacity-40" />
          <input v-model="search" type="search" class="grow text-xs" :placeholder="t('searchPlaceholder')" />
        </label>
        <div class="flex flex-wrap gap-1">
          <button
            v-for="item in [
              { key: 'all', label: t('filterAll') },
              { key: 'high', label: t('filterHigh') },
              { key: 'added', label: t('filterAdded') },
              { key: 'removed', label: t('filterRemoved') },
              { key: 'flagged', label: t('filterFlagged') },
            ]"
            :key="item.key"
            class="btn btn-xs h-6 min-h-6 rounded-full px-2.5 text-[10px] font-bold"
            :class="filter === item.key ? 'btn-primary' : 'btn-ghost border border-base-300 bg-base-100'"
            @click="filter = item.key"
          >
            {{ item.label }}
          </button>
        </div>
      </div>

      <div ref="listEl" class="min-h-0 flex-1 overflow-y-auto border-t border-base-300 px-3 py-3">
        <div v-if="!changes.length" class="px-3 py-8 text-center">
          <BadgeCheck v-if="!audit.length" class="mx-auto mb-2 size-7 text-base-content/25" />
          <p class="text-xs text-base-content/50">{{ t('noFindings') }}</p>
        </div>

        <div v-else-if="!filteredChanges.length" class="px-3 py-8 text-center">
          <p class="text-xs text-base-content/50">{{ t('noFilterMatch') }}</p>
        </div>

        <div v-else class="space-y-2">
          <div
            v-for="change in visibleChanges"
            :key="change.id"
            :data-change-id="change.id"
            role="button"
            tabindex="0"
            class="group w-full cursor-pointer rounded-xl border bg-base-100 p-3 text-left transition hover:border-primary/60 hover:shadow-sm"
            :class="[
              activeChange === change.id ? 'border-primary ring-1 ring-primary' : 'border-base-300',
              change.risk === 'high' ? 'border-l-4 border-l-error' : change.risk === 'med' ? 'border-l-4 border-l-warning' : '',
            ]"
            @click="selectChange(change.id)"
            @keydown.enter="selectChange(change.id)"
            @keydown.space.prevent="selectChange(change.id)"
          >
            <div class="flex items-center gap-1.5">
              <span class="badge badge-xs border-0 font-extrabold" :class="typeClass(change.type)">
                {{ typeLabel(change.type) }} #{{ change.id }}
              </span>
              <span v-if="change.risk !== 'low'" class="badge badge-xs border-0 font-bold" :class="riskClass(change.risk)">
                {{ riskText(change.risk) }}
              </span>
              <span v-if="change.status" class="ml-auto text-[9px] font-bold" :class="change.status === 'flagged' ? 'text-warning' : 'text-success'">
                {{ change.status === 'flagged' ? t('statusFlagged') : t('statusApproved') }}
              </span>
            </div>

            <div class="mt-2 space-y-1 text-xs leading-relaxed">
              <del v-if="change.removedText" class="block whitespace-pre-wrap break-words bg-error/10 px-1.5 py-0.5 text-error line-through decoration-error/50">
                {{ change.removedText }}
              </del>
              <ins v-if="change.addedText" class="block whitespace-pre-wrap break-words bg-success/10 px-1.5 py-0.5 text-success no-underline">
                {{ change.addedText }}
              </ins>
            </div>

            <div class="mt-2.5 flex items-center gap-1.5">
              <button
                type="button"
                class="btn btn-xs h-6 min-h-6 border-base-300 px-2 font-semibold"
                :class="change.status === 'approved' ? 'btn-success' : ''"
                @click.stop="emit('approve', change.id)"
                @keydown.stop
              >
                <Check class="size-3" /> {{ t('approve') }}
              </button>
              <button
                type="button"
                class="btn btn-xs h-6 min-h-6 border-base-300 px-2 font-semibold"
                :class="change.status === 'flagged' ? 'btn-warning' : ''"
                @click.stop="emit('flag', change.id)"
                @keydown.stop
              >
                <Flag class="size-3" /> {{ t('flag') }}
              </button>
              <AlertTriangle v-if="change.kind === 'date'" class="ml-auto size-3.5 text-warning" />
              <Hash v-else-if="change.kind === 'number'" class="ml-auto size-3.5 text-info" />
            </div>
          </div>

          <button
            v-if="filteredChanges.length > limit"
            class="btn btn-ghost btn-sm w-full text-xs"
            @click="limit += 120"
          >
            {{ t('showMore') }} ({{ filteredChanges.length - limit }})
          </button>
        </div>
      </div>
    </div>

    <div v-else-if="tab === 'comments'" class="flex min-h-0 flex-1 flex-col">
      <div class="flex shrink-0 items-center justify-between border-b border-base-300 px-4 py-3">
        <p class="text-[10px] font-extrabold uppercase tracking-widest text-base-content/45">
          {{ t('commentsTitle') }} ({{ commentDiff.length }})
        </p>
        <span v-if="changedComments" class="badge badge-warning badge-xs">{{ changedComments }} {{ t('commentsChanged') }}</span>
      </div>
      <div class="min-h-0 flex-1 overflow-y-auto p-3">
        <p v-if="!commentDiff.length" class="px-3 py-10 text-center text-xs text-base-content/50">
          {{ t('commentsEmpty') }}
        </p>
        <div v-else class="space-y-2">
          <div
            v-for="(comment, index) in commentDiff"
            :key="index"
            class="rounded-xl border border-base-300 bg-base-100 p-3"
          >
            <div class="flex flex-wrap items-center gap-1.5">
              <span
                class="badge badge-xs border-0 font-extrabold"
                :class="comment.status === 'added' ? 'badge-success' : comment.status === 'removed' ? 'badge-error' : comment.status === 'modified' ? 'badge-warning' : 'badge-ghost'"
              >
                {{
                  comment.status === 'added'
                    ? t('typeAdded')
                    : comment.status === 'removed'
                      ? t('typeRemoved')
                      : comment.status === 'modified'
                        ? t('typeUpdated')
                        : t('unchanged')
                }}
              </span>
              <span class="text-[11px] font-bold">{{ comment.author || '—' }}</span>
              <span v-if="comment.date" class="ml-auto text-[10px] text-base-content/40">{{ commentDate(comment.date) }}</span>
            </div>
            <div v-if="comment.status === 'modified'" class="mt-2 space-y-1 text-xs leading-relaxed">
              <del class="block whitespace-pre-wrap break-words rounded bg-error/10 px-1.5 py-1 text-error">{{ comment.oldText }}</del>
              <ins class="block whitespace-pre-wrap break-words rounded bg-success/10 px-1.5 py-1 text-success no-underline">{{ comment.newText }}</ins>
            </div>
            <p v-else class="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-base-content/75">
              {{ comment.newText || comment.oldText }}
            </p>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="flex min-h-0 flex-1 flex-col">
      <div class="flex shrink-0 items-center justify-between border-b border-base-300 px-4 py-3">
        <p class="text-[10px] font-extrabold uppercase tracking-widest text-base-content/45">
          {{ t('numbersTitle') }} ({{ numeric.length }})
        </p>
      </div>
      <div class="min-h-0 flex-1 overflow-y-auto p-3">
        <p v-if="!numeric.length" class="px-3 py-10 text-center text-xs text-base-content/50">
          {{ t('numbersEmpty') }}
        </p>
        <div v-else class="space-y-2">
          <button
            v-for="(row, index) in numeric"
            :key="index"
            class="w-full rounded-xl border border-base-300 bg-base-100 p-3 text-left transition hover:border-primary/60"
            @click="emit('focusNumeric', row)"
          >
            <div class="mb-2 flex items-center justify-between">
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-base-content/40">
                {{ t('valueDate') }} #{{ index + 1 }}
              </span>
              <span
                class="badge badge-xs"
                :class="row.kind === 'date' ? 'badge-warning' : row.kind === 'amount' ? 'badge-success' : 'badge-info'"
              >
                {{
                  row.kind === 'date'
                    ? t('entityDate')
                    : row.kind === 'amount'
                      ? t('entityAmount')
                      : row.kind === 'percent'
                        ? t('entityPercent')
                        : t('entityNumber')
                }}
              </span>
            </div>
            <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs">
              <span class="truncate rounded-md bg-error/10 px-2 py-1 font-mono text-error line-through">{{ row.old }}</span>
              <span class="font-bold text-base-content/35">→</span>
              <span class="truncate rounded-md bg-success/10 px-2 py-1 font-mono font-bold text-success">{{ row.new }}</span>
            </div>
          </button>
        </div>
      </div>
    </div>
  </aside>
</template>
