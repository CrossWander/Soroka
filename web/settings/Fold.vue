<script setup lang="ts">
// A row that holds an editor rather than one field (the status schedule, quick replies, style, tones): one line — its name,
// short note, a summary of the value, a chevron — that opens the editor in place on a click, Enter or Space, and folds it
// again; open, the head stays as it was (nothing jumps) and the rest of the note, what the short one leaves out, stands over
// the editor. Folded whenever another section opens; a show round (a refresh, a save) leaves it as it is.
import { ref, watch } from 'vue';
import { state } from './store';

defineProps<{ name: string; note?: string; full?: string; summary: string }>();
const open = ref(false);
watch(() => state.section, () => { open.value = false; });
</script>

<template>
  <div class="fold">
    <button type="button" class="row fold-head" :aria-expanded="open" @click="open = !open">
      <span class="text"><span>{{ name }}</span><span v-if="note" class="note">{{ note }}</span></span>
      <span class="sum">{{ summary }}</span>
      <svg class="chev" aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M3 4.5 6 7.5 9 4.5" /></svg>
    </button>
    <div v-show="open" class="fold-body">
      <p v-if="full" class="note">{{ full }}</p>
      <slot />
    </div>
  </div>
</template>
