<script setup lang="ts">
// The decisions of the summaries in the tab (src/decisions.ts): the newest first, what each replaced struck through under it, a search by words.
// Without AI. Text only, never HTML.
import { computed, h, nextTick, onMounted, ref } from 'vue';
import { invoke, errorText } from '../shared/bridge';
import { t, plural, locale } from '../shared/i18n';
import { wordsOf } from '../../src/words';
import { tip } from './cited';
import { marked, search, tree } from './decided';
import Src from './Src.vue';
import type { Decision } from '../../src/shared/drafts';

const list = ref<Decision[]>(), query = ref(''), failed = ref(''), copyLabel = ref(t('summary.copy'));
const held = computed(() => tree(list.value ?? [])), words = computed(() => wordsOf(query.value)), found = computed(() => search(held.value, words.value));
const status = computed(() => failed.value || (!list.value ? t('dec.reading') : !held.value.length ? t('dec.empty') : words.value.length ? t('dec.found', { n: found.value.length, of: held.value.length })
  : `${plural(held.value.length, 'decision')} ${plural(new Set(held.value.map(d => d.chat)).size, 'ofChat')}`));
const take = async (got: Promise<Decision[]>) => { try { list.value = await got; failed.value = ''; } catch (e) { failed.value = errorText(e); } };
onMounted(() => take(invoke('decisions:get')));
// the button pressed is gone with its decision: the focus goes to the next one's, or to the field over them
async function remove(id: string, i: number) {
  await take(invoke('decisions:remove', id));
  await nextTick();
  const left = document.querySelectorAll<HTMLElement>('.dec .x');
  (left[Math.min(i, left.length - 1)] ?? document.getElementById('find') ?? document.getElementById('chat'))?.focus();
}
const Marked = ({ text }: { text: string }) => marked(text, words.value).map(p => (p.hit ? h('mark', p.s) : p.s)); // the words found
Marked.props = ['text'];

const from = (d: Decision) => { const { who, when } = tip(d.refs[0]!, t('dg.me'), locale()); return d.refs[0]!.who === undefined ? when : `${who}, ${when}`; };
async function copy() {
  await navigator.clipboard.writeText(found.value.map(d => [`• ${d.text} — ${from(d)}${d.title && ` · ${d.title}`}`, ...d.was.map(w => `  ${t('dec.was')} ${w.text} — ${from(w)}`)].join('\n')).join('\n'));
  copyLabel.value = t('summary.copied'); setTimeout(() => { copyLabel.value = t('summary.copy'); }, 1500);
}
</script>

<!-- ✕: not by the second press of a double click, the next decision is under the mouse by then -->
<template>
  <div class="row" v-if="held.length"><input id="find" maxlength="200" :placeholder="t('dec.find')" :aria-label="t('dec.find')" v-model="query"></div>
  <div class="statusline"><span class="spin" :hidden="!!list || !!failed"></span><span id="status" :class="{ error: failed }" role="status">{{ status }}</span></div>
  <div id="out" class="decs" v-if="found.length"><div v-for="(d, i) in found" :key="d.id" class="dec">
    <div class="t"><Marked :text="d.text" /></div>
    <Src v-for="r in d.refs" :key="r.mid" :r="r" /><span class="in"><Marked :text="d.title" /></span>
    <button type="button" class="x" :title="t('dec.remove')" :aria-label="`${t('dec.remove')}: ${d.text}`" @click="$event.detail < 2 && remove(d.id, i)">✕</button>
    <div v-for="w in d.was" :key="w.id" class="was">{{ t('dec.was') }} <s><Marked :text="w.text" /></s> <Src v-for="r in w.refs" :key="r.mid" :r="r" /></div>
  </div></div>
  <div class="row"><button id="copy" :hidden="!found.length" @click="copy">{{ copyLabel }}</button></div>
</template>

<style>
/* a decision: its text, its messages and the chat, and what it replaced on a line of its own; ✕ under the mouse or by Tab */
#out.decs { white-space: normal; }
.dec { position: relative; padding: 8px 0; border-top: 1px solid var(--line); }
.dec:first-child { border-top: 0; padding-top: 0; }
.dec .t { padding-right: 14px; }
.dec .src { margin: 0 4px 0 0; }
.dec .in { font-size: 12px; color: var(--muted); margin-left: 2px; }
.dec .was { margin: 4px 0 0 10px; padding-left: 8px; border-left: 2px solid var(--line); color: var(--muted); font-size: 13px; }
.dec .was s { text-decoration-thickness: 1px; }
.dec .x { position: absolute; right: -6px; top: 6px; border: 0; background: none; color: var(--muted); padding: 0 4px; cursor: pointer; opacity: 0; }
.dec:first-child .x { top: -2px; }
.dec:hover .x, .dec .x:focus-visible { opacity: 1; }
@media (hover: none) { .dec .x { opacity: 1; } }
.dec .x:hover { color: var(--fg); }
.dec mark { background: color-mix(in srgb, var(--accent) 28%, transparent); color: inherit; border-radius: 3px; }
</style>
