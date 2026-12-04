<script setup lang="ts">
// The status schedule: two windows (lunch, after work), each its times and the status Soroka sets in Teams for them.
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import { SCHEMA, type Key } from '../../../src/shared/settings';
import { useField } from '../store';

const { text, choices } = SCHEMA.lunchStatus; // the row's texts and the statuses: the other five keys share them

// a function ref below: a ref object given in a v-for gets an array, not the element
const field = (key: Key) => ({ key, ...useField(key) });
const lines = [
  { label: 'set.lunch', from: field('lunchFrom'), to: field('lunchTo'), status: field('lunchStatus') },
  { label: 'set.offWork', from: field('offWorkFrom'), to: field('offWorkTo'), status: field('offWorkStatus') },
];
</script>

<template>
  <Row :name="t(text.name)" :note="t(text.short!)" :full="t(text.note!)" tall>
    <div class="windows">
      <template v-for="l in lines" :key="l.label">
        <span>{{ t(l.label) }}</span>
        <input v-for="f in [l.from, l.to]" :key="f.key" :ref="e => (f.el.value = e as HTMLInputElement)" type="time" :name="f.key"
          v-model="f.value.value" :aria-invalid="f.invalid.value ? 'true' : undefined" @change="f.changed">
        <select :ref="e => (l.status.el.value = e as HTMLSelectElement)" :name="l.status.key" v-model="l.status.value.value" @change="l.status.changed">
          <option v-for="c in choices" :key="c.value" :value="c.value">{{ c.key ? t(c.key) : c.label }}</option>
        </select>
      </template>
    </div>
  </Row>
</template>

<style scoped>
/* the two windows one under the other, their fields in columns */
.windows { display: grid; grid-template-columns: auto auto auto auto; justify-content: end; gap: 6px 8px; align-items: center; }
.windows input, .windows select { min-width: max-content; } /* times and the longest status whole: the note beside wraps instead */
</style>
