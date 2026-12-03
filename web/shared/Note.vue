<script setup lang="ts">
// A row's explanation. With `full`: a short note whose whole text opens in place on a click, Enter or Space, for the
// keyboard and screen readers too (its title has it whole).
import { ref } from 'vue';
defineProps<{ text: string; full?: string }>();
const open = ref(false);
const toggle = (e: Event) => { e.preventDefault(); open.value = !open.value; };
</script>

<template>
  <span v-if="full" class="note" tabindex="0" role="button" :aria-expanded="open" style="cursor: pointer;" :title="full"
    @click="toggle" @keydown.enter="toggle" @keydown.space="toggle">{{ open ? full : text }}</span>
  <span v-else class="note">{{ text }}</span>
</template>
