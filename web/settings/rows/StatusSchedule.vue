<script setup lang="ts">
// The status schedule: the user's windows, each its weekdays, its times and the status Soroka sets in Teams for them; up to
// WINDOWS_MAX. The list is one setting: any change saves it whole. Refilled from the settings on every show round, except
// while focus is in it, or after the app refused it (then it stays as typed, marked, until a save goes through).
import { ref, watch } from 'vue';
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import Days from './Days.vue';
import { SCHEMA, STATUS, WINDOWS_MAX, type StatusWindow } from '../../../src/shared/settings';
import { state, save } from '../store';

const { text } = SCHEMA.statusWindows;
const copy = (): StatusWindow[] => JSON.parse(JSON.stringify(state.settings.statusWindows ?? []));
const box = ref<HTMLElement>();
const list = ref(copy());
const refused = ref(false);
watch(() => state.shown, () => {
  if (refused.value || box.value?.contains(document.activeElement)) return;
  list.value = copy();
});
const commit = async () => { refused.value = !(await save({ statusWindows: JSON.parse(JSON.stringify(list.value)) })); };
const setDays = (w: StatusWindow, days: number[]) => { w.days = days; void commit(); };
const add = () => { list.value.push({ days: [1, 2, 3, 4, 5], from: '', to: '', status: '' }); void commit(); };
const remove = (i: number) => { list.value.splice(i, 1); void commit(); };
</script>

<template>
  <Row :name="t(text.name)" :note="t(text.short!)" :full="t(text.note!)" tall>
    <div ref="box" class="windows">
      <div v-for="(w, i) in list" :key="i" class="window">
        <Days :model-value="w.days" :label="t('set.presenceDays')" :name="`statusWindows.${i}`" @update:model-value="d => setDays(w, d)" />
        <span class="rest">
          <span class="times">
            <input type="time" :name="`statusWindows.${i}.from`" v-model="w.from" :aria-invalid="refused ? 'true' : undefined" @change="commit"> –
            <input type="time" :name="`statusWindows.${i}.to`" v-model="w.to" :aria-invalid="refused ? 'true' : undefined" @change="commit">
          </span>
          <select :name="`statusWindows.${i}.status`" v-model="w.status" :aria-invalid="refused ? 'true' : undefined" @change="commit">
            <option v-for="c in STATUS" :key="c.value" :value="c.value">{{ t(c.key) }}</option>
          </select>
          <button type="button" class="remove" :title="t('set.windowRemove')" :aria-label="t('set.windowRemove')" @click="remove(i)">✕</button>
        </span>
      </div>
      <button v-if="list.length < WINDOWS_MAX" type="button" @click="add">{{ t('set.windowAdd') }}</button>
    </div>
  </Row>
</template>

<style scoped>
/* the windows one under the other, at the right; a line too wide for the column puts its days above the rest */
.windows { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
.window { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 6px 8px; }
.rest { display: flex; align-items: center; gap: 8px; white-space: nowrap; } /* a line too wide wraps only before these */
.windows input, .windows select { min-width: max-content; } /* times and the longest status whole */
.remove { padding: 4px 8px; }
</style>
