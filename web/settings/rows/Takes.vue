<script setup lang="ts">
// «Сама береться за питання» (src/takes.ts): the switch for personal messages and, while something is on, how many a day, with today's count. It needs
// Claude Code signed in, else the group is hidden; and the projects folder, else it asks for one in place of the switch. All its rows are always
// there, some hidden: a field gets its value only while it is (useField).
import { computed, type Ref } from 'vue';
import { invoke } from '../../shared/bridge';
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import { SCHEMA } from '../../../src/shared/settings';
import { state, save, useField } from '../store';

const { takeDirect, takePerDay } = SCHEMA;
const { el, value, invalid, changed } = useField('takeDirect');
const on = value as Ref<boolean>;
const { el: dayEl, value: day, invalid: dayInvalid, changed: dayChanged } = useField('takePerDay');
const off = computed(() => !!state.settings.aiOff || !(state.status?.ai.some(p => p.id === 'claude' && p.ready) ?? true)); // before the first status, shown, as the others
const folder = computed(() => !!state.settings.projectDir);
const today = computed(() => state.status?.takes ?? 0);
async function pick() {
  const dir = await invoke('dir:pick');
  if (dir) await save({ projectDir: dir });
}
</script>

<template>
  <Row :name="t(takeDirect.text.name)" :note="t('set.takeFolder')" :hidden="off || folder"><button id="takeFolder" @click="pick">{{ t('set.projectPick') }}</button></Row>
  <Row tag="label" bare :name="t(takeDirect.text.name)" :note="t('set.takeDirectNote')" :hidden="off || !folder">
    <input ref="el" type="checkbox" name="takeDirect" v-model="on" :aria-invalid="invalid ? 'true' : undefined" @change="changed">
  </Row>
  <Row :name="t(takePerDay.text.name)" :note="`${today ? `${t('set.takenToday', { n: today })} ` : ''}${t('set.takePerDayNote')}`" :hidden="off || !folder || !on">
    <select ref="dayEl" name="takePerDay" v-model="day" :aria-invalid="dayInvalid ? 'true' : undefined" @change="dayChanged">
      <option v-for="c in takePerDay.choices" :key="c.value" :value="c.value">{{ c.label }}</option>
    </select>
  </Row>
</template>
