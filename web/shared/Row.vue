<script setup lang="ts">
// A row of a settings group: the name, with its note (short or whole) and any other notes (slot `notes`) under it, on the
// left; the controls on the right (.ctl). bare: the control sits right in the row — a switch, whose whole row is its label.
import Note from './Note.vue';
defineProps<{ name: string; note?: string; full?: string; tag?: 'div' | 'label'; tall?: boolean; bare?: boolean }>();
</script>

<template>
  <component :is="tag ?? 'div'" :class="['row', { tall }]">
    <span v-if="!note && !$slots.notes" class="text">{{ name }}</span>
    <span v-else class="text"><span>{{ name }}</span><Note v-if="note" :text="note" :full="full" /><slot name="notes" /></span>
    <slot v-if="bare" />
    <span v-else class="ctl"><slot /></span>
  </component>
</template>
