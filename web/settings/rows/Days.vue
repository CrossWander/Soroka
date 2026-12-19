<script setup lang="ts">
// Seven weekday toggles, Monday first (v-model: the weekdays on, JavaScript's 0 Sunday … 6 Saturday, sorted). Their names
// in the app's language from the system's own (Intl), not from the texts. Used by a schedule window and by presence.
// A div, not a span: a span right in a row's controls is cut to fit (App.vue <style>: .ctl > span).
import { locale } from '../../shared/i18n';

const props = defineProps<{ modelValue: number[]; label: string; name: string }>();
const emit = defineEmits<{ 'update:modelValue': [days: number[]] }>();
const fmt = new Intl.DateTimeFormat(locale(), { weekday: 'short' });
const DAYS = [1, 2, 3, 4, 5, 6, 0].map(d => {
  const s = fmt.format(new Date(2023, 0, 1 + d)); // 2023-01-01 was a Sunday
  return { d, text: s[0].toUpperCase() + s.slice(1) };
});
const toggle = (d: number) => emit('update:modelValue', props.modelValue.includes(d) ? props.modelValue.filter(x => x !== d) : [...props.modelValue, d].sort());
</script>

<template>
  <div class="days" role="group" :aria-label="label" :data-days="name">
    <button v-for="x in DAYS" :key="x.d" type="button" :data-day="x.d" :aria-pressed="modelValue.includes(x.d)" @click="toggle(x.d)">{{ x.text }}</button>
  </div>
</template>

<style scoped>
.days { display: inline-flex; gap: 2px; }
.days button { padding: 2px 0; width: 30px; border-radius: 4px; color: var(--muted); }
.days button[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--knob); } /* the switch knob's colour: dark on the dark theme's light accent (2026-12-16) */
</style>
