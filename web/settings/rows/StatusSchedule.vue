<script setup lang="ts">
// The status schedule: the user's windows, each its weekdays, its times and the status Soroka sets in Teams for them; up to
// WINDOWS_MAX. The list is one setting: any change saves it whole. Refilled from the settings on every show round, except
// while focus is in it, or after the app refused it (then it stays as typed, marked, until a save goes through).
import { computed, ref, watch } from 'vue';
import { t, plural } from '../../shared/i18n';
import Fold from '../Fold.vue';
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
// folded: the windows that set a status
const summary = computed(() => { const n = list.value.filter(w => w.status).length; return n ? plural(n, 'win') : t('set.off'); });
const commit = async () => { refused.value = !(await save({ statusWindows: JSON.parse(JSON.stringify(list.value)) })); };
const setDays = (w: StatusWindow, days: number[]) => { w.days = days; void commit(); };
const add = () => { list.value.push({ days: [1, 2, 3, 4, 5], from: '', to: '', status: '' }); void commit(); };
const remove = (i: number) => { list.value.splice(i, 1); hours.clear(); void commit(); };
// equal times: the whole day (src/schedule.ts). «All day» sets 00:00–00:00; pressed again, the hours the line had before
// (by its place: a save refills the list; a line removed forgets them all)
const allDay = (w: StatusWindow) => !!w.from && w.from === w.to;
const hours = new Map<number, [string, string]>();
const setAllDay = (w: StatusWindow, i: number) => {
  if (allDay(w)) [w.from, w.to] = hours.get(i) ?? ['', ''];
  else { hours.set(i, [w.from, w.to]); w.from = w.to = '00:00'; }
  void commit();
};
</script>

<template>
  <Fold :name="t(text.name)" :note="t(text.short!)" :full="t(text.note!)" :summary="summary">
    <div ref="box" class="windows">
      <div v-for="(w, i) in list" :key="i" class="window">
        <Days :model-value="w.days" :label="t('set.presenceDays')" :name="`statusWindows.${i}`" @update:model-value="d => setDays(w, d)" />
        <button type="button" class="allday" :name="`statusWindows.${i}.allDay`" :aria-pressed="allDay(w)" @click="setAllDay(w, i)">{{ t('set.allDay') }}</button>
        <span class="rest">
          <span class="times" :class="{ whole: allDay(w) }">
            <input type="time" :name="`statusWindows.${i}.from`" v-model="w.from" :aria-invalid="refused ? 'true' : undefined" @change="commit"> –
            <input type="time" :name="`statusWindows.${i}.to`" v-model="w.to" :aria-invalid="refused ? 'true' : undefined" @change="commit">
            <span v-if="allDay(w)" class="whole-text">{{ t('set.allDay').toLowerCase() }}</span>
          </span>
          <select :name="`statusWindows.${i}.status`" v-model="w.status" :aria-invalid="refused ? 'true' : undefined" @change="commit">
            <option v-for="c in STATUS" :key="c.value" :value="c.value">{{ t(c.key) }}</option>
          </select>
          <button type="button" class="remove" :title="t('set.windowRemove')" :aria-label="t('set.windowRemove')" @click="remove(i)">✕</button>
        </span>
      </div>
      <button v-if="list.length < WINDOWS_MAX" type="button" @click="add">{{ t('set.windowAdd') }}</button>
    </div>
  </Fold>
</template>

<style scoped>
/* a table at the right, its columns shared by every window: the days over the times, «All day» over the status and as
   wide, ✕ on its own */
.windows { display: grid; grid-template-columns: auto auto auto; justify-content: end; align-items: center; gap: 6px 8px; }
.window, .rest { display: contents; }
.days, .times { grid-column: 1; }
.allday, select { grid-column: 2; }
.remove { grid-column: 3; padding: 4px 8px; }
.window + .window > .days, .window + .window > .allday { margin-top: 10px; } /* a window's two lines together, apart from the next */
.windows > button { grid-column: 1 / -1; justify-self: end; } /* + window */
.windows input, .windows select { min-width: max-content; } /* times and the longest status whole */
.times { display: flex; align-items: center; gap: 4px; white-space: nowrap; }
.times > input { flex: 1; } /* as wide as the days */
/* the whole day: the times keep their place, the words in it */
.times { position: relative; }
.times.whole { color: transparent; } /* the dash between the times */
.times.whole > input { visibility: hidden; }
.whole-text { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: var(--muted); }
.allday { padding: 2px 8px; border-radius: 4px; color: var(--muted); }
.allday[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--knob); } /* as Days.vue */
</style>
