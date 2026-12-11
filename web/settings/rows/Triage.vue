<script setup lang="ts">
// «AI marks what needs no answer»: the switch, and under it how it did on its last day (status:get triage), while it is on.
import { computed, type Ref } from 'vue';
import { t, locale } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import Note from '../../shared/Note.vue';
import { SCHEMA } from '../../../src/shared/settings';
import { state, useField } from '../store';

const { text } = SCHEMA.triage;
const { el, value, invalid, changed } = useField('triage');
const on = value as Ref<boolean>;
const count = computed(() => {
  const c = state.status?.triage;
  return c ? t('set.triageTrial', { day: new Date(c.day).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'numeric' }), n: c.marked, m: c.judged, k: c.answered }) : '';
});
</script>

<template>
  <Row tag="label" bare :name="t(text.name)" :note="text.short && t(text.short)" :full="text.note && t(text.note)">
    <template #notes><Note id="triageTrial" :text="count" :hidden="!on || !count" /></template>
    <input ref="el" type="checkbox" name="triage" v-model="on" :aria-invalid="invalid ? 'true' : undefined" @change="changed">
  </Row>
</template>
