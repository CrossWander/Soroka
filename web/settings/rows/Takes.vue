<script setup lang="ts">
// «Сама береться за питання» (src/takes.ts): the channels, group chats and people, each with what Soroka does there, and, while there is one, how many a
// day, with today's count. To write there by itself is confirmed in the row before it is saved; a person has a card alone. It needs Claude Code signed in,
// else the group is hidden; and the projects folder, else it asks for one in place of the rest. All its rows are always there, some hidden: a field gets
// its value only while it is (useField).
import { computed, ref, watch } from 'vue';
import { invoke } from '../../shared/bridge';
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import { CHANNELS_MAX, hasWords, SCHEMA, takeKind, type TakeChannel } from '../../../src/shared/settings';
import { state, save, useField } from '../store';

const { projectDir, takeChannels, takePerDay } = SCHEMA;
const { el: dayEl, value: day, invalid: dayInvalid, changed: dayChanged } = useField('takePerDay');
const off = computed(() => !!state.settings.aiOff || !(state.status?.ai.some(p => p.id === 'claude' && p.ready) ?? true)); // before the first status, shown, as the others
const folder = computed(() => !!state.settings.projectDir);
const today = computed(() => state.status?.takes ?? 0);
// those to add from, read anew each time a section opens (the search shows this group in any of them); one gone from them keeps its row and its name
const all = ref<TakeChannel[]>([]);
watch(() => state.section, async () => { all.value = await invoke('takes:places').catch(() => []); }, { immediate: true });
const chosen = computed(() => state.settings.takeChannels ?? []);
const rest = computed(() => (chosen.value.length < CHANNELS_MAX ? all.value.filter(c => !chosen.value.some(x => x.id === c.id)) : []));
const groups = computed(() => ([['channel', 'summary.channels'], ['group', 'set.takeGroups'], ['direct', 'set.takePeople']] as const)
  .map(([kind, label]) => ({ label: t(label), places: rest.value.filter(c => takeKind(c.id) === kind) })).filter(g => g.places.length));
const keep = (list: TakeChannel[]) => save({ takeChannels: list.map(({ id, title, does }) => ({ id, title, ...(does && { does }) })) });
async function add(e: Event) {
  const field = e.target as HTMLSelectElement, c = rest.value.find(x => x.id === field.value);
  field.value = '';
  if (c) await keep([...chosen.value, c]);
}
// What Soroka does there. More than before waits in the row for a yes: asking
type Does = NonNullable<TakeChannel['does']> | '';
const MODES = ['', 'mark', 'own'] as const;
const asking = ref<{ id: string; does: Does } | null>(null);
const asked = (c: TakeChannel) => (asking.value?.id === c.id ? asking.value.does : undefined);
const mark = (c: TakeChannel) => (hasWords(state.settings.takenText ?? '') ? state.settings.takenText! : t(takeKind(c.id) === 'group' ? 'chat.taken' : 'post.taken')); // src/later.ts itsMark
const note = (c: TakeChannel) => (asked(c) ? `${t(`set.takeAsk.${asked(c)}`, { title: c.title, mark: mark(c) })}${takeKind(c.id) === 'group' ? ` ${t('set.takeAsk.outside')}` : ''}` : t(`set.takeNote.${takeKind(c.id) === 'direct' ? 'person' : c.does || 'card'}`));
async function put(c: TakeChannel, does: Does) {
  asking.value = null;
  await keep(chosen.value.map(x => (x.id === c.id ? { ...x, does: does || undefined } : x)));
}
function choose(c: TakeChannel, does: Does) {
  if (MODES.indexOf(does) > MODES.indexOf(c.does ?? '')) asking.value = { id: c.id, does };
  else void put(c, does);
}
function remove(c: TakeChannel) {
  if (asking.value?.id === c.id) asking.value = null;
  void keep(chosen.value.filter(x => x.id !== c.id));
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
      <optgroup v-for="g in groups" :key="g.label" :label="g.label"><option v-for="c in g.places" :key="c.id" :value="c.id">{{ c.title }}</option></optgroup>
    </select>
  </Row>
  <Row v-for="c in chosen" :key="c.id" class="place" :name="c.title" :note="note(c)" :hidden="off || !folder">
    <template v-if="asked(c)" #notes>
      <span class="asks"><button type="button" class="yes" @click="put(c, asked(c)!)">{{ t('set.takeOn') }}</button><button type="button" @click="asking = null">{{ t('set.mailCancel') }}</button></span>
    </template>
    <select v-if="takeKind(c.id) !== 'direct'" :value="asked(c) ?? c.does ?? ''" :aria-label="`${t('set.takeDoes')}: ${c.title}`" @change="choose(c, ($event.target as HTMLSelectElement).value as Does)">
      <option v-for="m in MODES" :key="m" :value="m">{{ t(`set.takeDoes.${m || 'card'}`) }}</option>
    </select>
    <button type="button" class="remove" :title="t('set.takeRemove')" :aria-label="`${t('set.takeRemove')}: ${c.title}`" @click="remove(c)">✕</button>
  </Row>
  <Row :name="t(takePerDay.text.name)" :note="`${today ? `${t('set.takenToday', { n: today })} ` : ''}${t('set.takePerDayNote')}`" :hidden="off || !folder || !chosen.length">
    <select ref="dayEl" name="takePerDay" v-model="day" :aria-invalid="dayInvalid ? 'true' : undefined" @change="dayChanged">
      <option v-for="c in takePerDay.choices" :key="c.value" :value="c.value">{{ c.label }}</option>
    </select>
  </Row>
</template>

<style scoped>
.place { padding-left: 30px; } /* under «Канали, чати й люди», which they belong to */
.place .remove { padding: 4px 6px; border: 0; background: none; color: var(--muted); }
.place .remove:hover { color: var(--fg); }
.place :deep(.asks) { display: flex; gap: 8px; padding-top: 6px; }
.asks .yes { background: var(--accent); border-color: var(--accent); color: var(--knob); }
.asks .yes:hover:not(:disabled) { background: var(--accent); filter: brightness(1.1); }
</style>
