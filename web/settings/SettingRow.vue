<script setup lang="ts">
// Any setting of the schema as its row, by its kind: a switch (its whole row the label), a text field (long: a box, folded),
// a time, a choice, a model of the AIs ready.
import { computed, type Ref } from 'vue';
import { SCHEMA, type Entry, type ScalarKey } from '../../src/shared/settings';
import { t, plural } from '../shared/i18n';
import Row from '../shared/Row.vue';
import Fold from './Fold.vue';
import Note from '../shared/Note.vue';
import { state, useField, hiddenFor, modelGroups } from './store';

const props = defineProps<{ k: ScalarKey }>();
const e: Entry = SCHEMA[props.k];
const { el, value, invalid, changed } = useField(props.k);
const on = value as Ref<boolean>, text = value as Ref<string>; // as its kind has it
// the note: short with its whole text, or whole; "{value}" picks the one for the saved value (what the AI does)
const note = computed(() => {
  const key = e.text.short ?? e.text.note;
  return key && t(key.replace('{value}', String(state.settings[props.k])));
});
const full = computed(() => (e.text.short && e.text.note ? t(e.text.note) : undefined));
const ph = e.text.ph && t(e.text.ph);
const hidden = computed(() => hiddenFor(e.ai));
const groups = computed(() => (e.kind === 'model' ? modelGroups(String(state.settings[props.k] ?? '')) : []));
const bad = computed(() => (invalid.value ? 'true' : undefined));
// typing stops at the limit, except where a pattern checks the text (an address): cut, it could pass and be saved wrong,
// so it goes whole and is refused in red
const max = e.kind === 'text' && !e.pattern ? e.max : undefined;
// a long text, folded (Fold.vue): its lines counted; none: the default phrases (quick replies) or «not set»
const COUNTED: Partial<Record<ScalarKey, [noun: string, none: string]>> = { quickReplies: ['phrase', 'set.quickDefault'], tones: ['person', 'set.notSet'] };
const summary = computed(() => {
  const [noun, none] = COUNTED[props.k] ?? ['', 'set.notSet'];
  const n = String(text.value ?? '').split('\n').filter(l => l.trim()).length;
  return !n ? t(none) : noun ? plural(n, noun) : String(n);
});
</script>

<template>
  <Row v-if="e.kind === 'switch'" tag="label" bare :name="t(e.text.name)" :note="e.text.whenOn ? undefined : note" :full="full" :hidden="hidden">
    <template v-if="e.text.whenOn" #notes><Note :text="note ?? ''" :hidden="!state.settings[k]" /></template>
    <input ref="el" type="checkbox" :name="k" v-model="on" :aria-invalid="bad" @change="changed">
  </Row>
  <Fold v-else-if="e.kind === 'text' && e.long" :name="t(e.text.name)" :note="note" :full="full" :summary="summary" :hidden="hidden">
    <textarea ref="el" :name="k" :maxlength="max" :placeholder="ph" v-model="text" :aria-invalid="bad" @change="changed"></textarea>
  </Fold>
  <!-- a one-line field holds names, words or an address: no red underlines under them; the long ones (prose) keep them -->
  <Row v-else :name="t(e.text.name)" :note="note" :full="full" :hidden="hidden">
    <input v-if="e.kind === 'text'" ref="el" class="wide" :name="k" :maxlength="max" :placeholder="ph" spellcheck="false" v-model="text" :aria-invalid="bad" @change="changed">
    <input v-else-if="e.kind === 'time'" ref="el" type="time" :name="k" v-model="text" :aria-invalid="bad" @change="changed">
    <select v-else-if="e.kind === 'choice'" ref="el" :name="k" v-model="text" :aria-invalid="bad" @change="changed">
      <option v-for="c in e.choices" :key="c.value" :value="c.value">{{ c.label ?? t(c.key ?? '') }}</option>
    </select>
    <select v-else ref="el" :name="k" v-model="text" :aria-invalid="bad" @change="changed">
      <optgroup v-for="g in groups" :key="g.label" :label="g.label">
        <option v-for="o in g.options" :key="o.id" :value="o.id" :disabled="o.bad" :title="o.why">{{ o.text }}</option>
      </optgroup>
    </select>
  </Row>
</template>
