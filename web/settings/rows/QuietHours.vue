<script setup lang="ts">
// The quiet hours: two settings (from, to) in one row.
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import { SCHEMA } from '../../../src/shared/settings';
import { useField } from '../store';

const { text } = SCHEMA.quietFrom; // the row's texts: quietTo has the same

const { el: fromEl, value: from, invalid: fromBad, changed: fromChanged } = useField('quietFrom');
const { el: toEl, value: to, invalid: toBad, changed: toChanged } = useField('quietTo');
</script>

<template>
  <Row :name="t(text.name)" :note="text.note && t(text.note)">
    <input ref="fromEl" type="time" name="quietFrom" v-model="from" :aria-invalid="fromBad ? 'true' : undefined" @change="fromChanged"> – <input ref="toEl" type="time" name="quietTo" v-model="to" :aria-invalid="toBad ? 'true' : undefined" @change="toChanged">
  </Row>
</template>
