<script setup>
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-vue-next'
import { t } from '../i18n'

defineProps({
  toasts: { type: Array, default: () => [] },
})
const emit = defineEmits(['dismiss'])
</script>

<template>
  <div class="toast toast-end toast-bottom z-[80] w-[calc(100%-2rem)] max-w-sm">
    <div
      v-for="toast in toasts"
      :key="toast.id"
      class="alert border shadow-lg"
      :class="toast.type === 'error' ? 'alert-error' : toast.type === 'info' ? 'alert-info' : 'alert-success'"
    >
      <AlertTriangle v-if="toast.type === 'error'" class="size-5 shrink-0" />
      <Info v-else-if="toast.type === 'info'" class="size-5 shrink-0" />
      <CheckCircle2 v-else class="size-5 shrink-0" />
      <span class="text-sm font-semibold">{{ toast.message }}</span>
      <button class="btn btn-ghost btn-xs btn-circle" :aria-label="t('dismiss')" @click="emit('dismiss', toast.id)">
        <X class="size-3.5" />
      </button>
    </div>
  </div>
</template>
