<script setup lang="ts">
// What goes into a channel post's thread at the press on «↗ Агент» (src/agentuse.ts writeMark): the user's own words, with a
// ready emoji at a click or any other from Windows' panel. Empty: Soroka's own words, in the language of the app.
import { computed, nextTick, type Ref } from 'vue';
import { invoke } from '../../shared/bridge';
import { t } from '../../shared/i18n';
import Fold from '../Fold.vue';
import { SCHEMA } from '../../../src/shared/settings';
import { useField } from '../store';

const EMOJI = ['👀', '👍', '💪', '🙌', '🤝', '🔍', '🛠️', '✍️', '⏳', '🚀']; // Windows 10 has them all
const LEAD = /^\p{Extended_Pictographic}[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D]*/u;
const e = SCHEMA.takenText, own = t('post.taken');
const { el, value, invalid, changed } = useField('takenText');
const text = value as Ref<string>;
const line = computed(() => text.value?.trim() || own); // undefined till the settings come
const split = (s: string) => { const lead = s.trim().match(LEAD)?.[0] ?? ''; return { lead, rest: s.trim().slice(lead.length).trim() }; };
const same = (a: string, b: string) => a.replace(/\uFE0F/g, '') === b.replace(/\uFE0F/g, '');
const lead = computed(() => split(line.value).lead);
// one space after the emoji; Soroka's own words are saved as empty
async function put(emoji: string, rest: string) {
  const s = [emoji, rest].filter(Boolean).join(' ');
  text.value = s === own ? '' : s;
  await nextTick();
  await changed();
}
const pick = (emoji: string) => put(emoji, split(line.value).rest);
const typed = () => { const s = split(text.value); return put(s.lead, s.rest); };
// the caret over the emoji there is, or first: what is chosen in the panel takes its place
async function more() {
  text.value = line.value;
  await nextTick();
  const f = el.value as HTMLInputElement;
  f.focus();
  f.setSelectionRange(0, lead.value.length);
  void invoke('emoji:panel');
}
</script>

<template>
  <Fold class="taken" :name="t(e.text.name)" :note="e.text.note && t(e.text.note)" :summary="line">
    <div class="emo">
      <button v-for="x in EMOJI" :key="x" type="button" class="e" :aria-pressed="same(x, lead)" @click="pick(x)">{{ x }}</button>
      <button type="button" :aria-pressed="!lead" @click="pick('')">{{ t('set.takenNone') }}</button>
      <button type="button" class="more" @click="more">{{ t('set.takenMore') }}</button>
    </div>
    <input ref="el" type="text" name="takenText" :maxlength="e.max" :placeholder="own" v-model="text" :aria-label="t(e.text.name)" :aria-invalid="invalid ? 'true' : undefined" @change="typed">
    <p v-if="text" class="note">{{ t('set.takenEmpty', { text: own }) }}</p>
  </Fold>
</template>

<style>
.taken .sum { max-width: 50%; margin-left: auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.taken input { width: 100%; box-sizing: border-box; }
.emo { display: flex; flex-wrap: wrap; gap: 4px; }
.emo button { height: 34px; padding: 0 8px; border: 1px solid transparent; background: none; }
.emo button:hover { background: var(--hover); }
.emo .e { width: 36px; padding: 0; font: 20px/1 "Segoe UI Emoji", sans-serif; }
.emo .more { border-color: var(--line); }
.emo button[aria-pressed="true"] { border-color: var(--accent); background: var(--sel); }
</style>
