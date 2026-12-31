<script setup lang="ts">
// «Сама береться за питання» (src/takes.ts): the channels, the switch for personal messages and, while something is on, how many a day, with today's
// count. It needs Claude Code signed in, else the group is hidden; and the projects folder, else it asks for one in place of the rest. All its rows are
// always there, some hidden: a field gets its value only while it is (useField).
import { computed, ref, watch, type Ref } from 'vue';
import { invoke } from '../../shared/bridge';
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import { CHANNELS_MAX, SCHEMA, type TakeChannel } from '../../../src/shared/settings';
import { state, save, useField } from '../store';

const { projectDir, takeChannels, takeDirect, takePerDay } = SCHEMA;
const { el, value, invalid, changed } = useField('takeDirect');
const on = value as Ref<boolean>;
const { el: dayEl, value: day, invalid: dayInvalid, changed: dayChanged } = useField('takePerDay');
const off = computed(() => !!state.settings.aiOff || !(state.status?.ai.some(p => p.id === 'claude' && p.ready) ?? true)); // before the first status, shown, as the others
const folder = computed(() => !!state.settings.projectDir);
const today = computed(() => state.status?.takes ?? 0);
// the channels to add from, read anew each time a section opens (the search shows this group in any of them); one gone from them keeps its row and its name
const all = ref<TakeChannel[]>([]);
watch(() => state.section, async () => { all.value = await invoke('takes:channels').catch(() => []); }, { immediate: true });
const chosen = computed(() => state.settings.takeChannels ?? []);
const rest = computed(() => (chosen.value.length < CHANNELS_MAX ? all.value.filter(c => !chosen.value.some(x => x.id === c.id)) : []));
const keep = (list: TakeChannel[]) => save({ takeChannels: list.map(({ id, title }) => ({ id, title })) });
async function add(e: Event) {
  const field = e.target as HTMLSelectElement, c = rest.value.find(x => x.id === field.value);
  field.value = '';
  if (c) await keep([...chosen.value, c]);
}
async function pick() {
  const dir = await invoke('dir:pick');
  if (dir) await save({ projectDir: dir });
}
</script>

<template>
  <Row :name="t(projectDir.text.name)" :note="t('set.takeFolder')" :hidden="off || folder"><button id="takeFolder" @click="pick">{{ t('set.projectPick') }}</button></Row>
  <Row :name="t(takeChannels.text.name)" :note="t(takeChannels.text.note)" :hidden="off || !folder">
    <select id="takeAdd" :aria-label="t('set.takeAdd')" :disabled="!rest.length" @change="add">
      <option value="">{{ t('set.takeAdd') }}</option>
      <option v-for="c in rest" :key="c.id" :value="c.id">{{ c.title }}</option>
    </select>
  </Row>
  <Row v-for="c in chosen" :key="c.id" class="channel" :name="c.title" :hidden="off || !folder">
    <button type="button" :title="t('set.takeRemove')" :aria-label="`${t('set.takeRemove')}: ${c.title}`" @click="keep(chosen.filter(x => x.id !== c.id))">✕</button>
  </Row>
  <Row tag="label" bare :name="t(takeDirect.text.name)" :note="t('set.takeDirectNote')" :hidden="off || !folder">
    <input ref="el" type="checkbox" name="takeDirect" v-model="on" :aria-invalid="invalid ? 'true' : undefined" @change="changed">
  </Row>
  <Row :name="t(takePerDay.text.name)" :note="`${today ? `${t('set.takenToday', { n: today })} ` : ''}${t('set.takePerDayNote')}`" :hidden="off || !folder || !(on || chosen.length)">
    <select ref="dayEl" name="takePerDay" v-model="day" :aria-invalid="dayInvalid ? 'true' : undefined" @change="dayChanged">
      <option v-for="c in takePerDay.choices" :key="c.value" :value="c.value">{{ c.label }}</option>
    </select>
  </Row>
</template>
