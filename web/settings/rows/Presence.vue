<script setup lang="ts">
// «Status in Teams»: what Soroka tells Teams of the user (presence), and the weekdays it does so at all (presenceDays).
import { ref, watch } from 'vue';
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import Days from './Days.vue';
import { SCHEMA } from '../../../src/shared/settings';
import { state, save, useField } from '../store';

const { text, choices } = SCHEMA.presence;
const { el, value, invalid, changed } = useField('presence');
const days = ref([...(state.settings.presenceDays ?? [])]);
watch(() => state.shown, () => { days.value = [...(state.settings.presenceDays ?? [])]; });
const setDays = (d: number[]) => { days.value = d; void save({ presenceDays: d }); };
</script>

<template>
  <Row :name="t(text.name)" :note="text.note && t(text.note)" tall>
    <select ref="el" name="presence" v-model="value" :aria-invalid="invalid ? 'true' : undefined" @change="changed">
      <option v-for="c in choices" :key="c.value" :value="c.value">{{ t(c.key ?? '') }}</option>
    </select>
    <Days :model-value="days" :label="t('set.presenceDays')" name="presenceDays" @update:model-value="setDays" />
  </Row>
</template>
