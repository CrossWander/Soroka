<script setup lang="ts">
// Teams' full set of reactions (reactions.ts, taken from its picker); the one clicked goes on the other side's latest message.
// Teams' texts (the chat's name, the reactions' labels) are shown as text, never as HTML.
import { onMounted, ref, shallowRef } from 'vue';
import { errorText, invoke } from '../shared/bridge';
import { t } from '../shared/i18n';
import Picture from './Picture.vue';
import { REACTIONS } from './reactions';

const props = defineProps<{ n: string; title: string; recent: string[] }>();

type Item = { id: string; glyph: string; label: string; ru: string; tab: number };
const byId = new Map<string, Item>();
for (const [, tab, items] of REACTIONS) for (const [id, glyph, label] of items) if (!byId.has(id)) byId.set(id, { id, glyph, label: document.documentElement.lang === 'ru' ? label : id.replace(/^[0-9a-f]+(_[0-9a-f]+)*_/, '').replace(/[-_]+/g, ' '), ru: label, tab }); // Teams' labels are Russian: in another language its id says it
// Teams' quick reactions; its quick 👍 is the emoticon "yes" (the picker's "like" is another thumb)
const QUICK = ['yes', 'heart', 'laugh', 'surprised', 'sad', 'angry'];
const quick = [...new Set([...QUICK, ...props.recent])].map(id => byId.get(id)).filter((r): r is Item => !!r).slice(0, 18);
const tabs = REACTIONS.map(([cat, , items]) => ({ cat, icon: byId.get(items[0][0])! }));

// one category at a time: a few hundred buttons, not all 1600
const category = (i: number) => REACTIONS[i][2].map(([id]) => byId.get(id)!);
const shown = ref(0), list = shallowRef(category(0)); // shown: the category on show, -1 while the list is a search
const grid = ref<HTMLElement>(), box = ref<HTMLInputElement>();
function show(i: number) {
  shown.value = i; list.value = category(i);
  grid.value!.scrollTop = 0;
}
const open = (i: number) => { box.value!.value = ''; show(i); };
// by Teams' label (in its language) or the reaction's id, which is English: "heart", "party"; its words run together, so
// "big eyes" finds "grinningfacewithbigeyes", "man frowning" "man_frowning" (2026-12-16)
function search() {
  const q = box.value!.value.trim().toLowerCase();
  if (!q) return show(0);
  shown.value = -1;
  list.value = [...byId.values()].filter(r => r.ru.toLowerCase().includes(q) || r.id.replace(/_/g, '').includes(q.replace(/[\s_]+/g, ''))).slice(0, 300);
}

const status = ref(''), failed = ref(false);
let busy = false;
async function pick(r: Item) {
  if (busy) return;
  busy = true; document.body.style.cursor = 'progress'; failed.value = false; status.value = t('react.busy');
  try { await invoke('react:pick', props.n, r.id, r.tab); } // the window closes on success
  catch (e) { failed.value = true; status.value = errorText(e); }
  finally { busy = false; document.body.style.cursor = ''; }
}

const close = () => window.close();
addEventListener('keydown', e => { if (e.key === 'Escape') close(); }); // like a menu
onMounted(() => box.value!.focus());
</script>

<template>
  <div class="bar"><span id="head">{{ t('react.title', { title }) }}</span><button class="close" :title="t('toast.close')" @click="close">✕</button></div>
  <div id="quick"><button v-for="r in quick" :key="r.id" class="emoji" :title="r.label" @click="pick(r)"><Picture :id="r.id" :glyph="r.glyph" /></button></div>
  <input id="search" ref="box" :placeholder="t('react.search')" @input="search">
  <div id="tabs"><button v-for="({ cat, icon }, i) in tabs" :key="cat" :class="{ on: shown === i }" :title="t(`react.cat.${cat}`)" @click="open(i)"><Picture :id="icon.id" :glyph="icon.glyph" /></button></div>
  <div id="grid" ref="grid"><button v-for="r in list" :key="r.id" class="emoji" :title="r.label" @click="pick(r)"><Picture :id="r.id" :glyph="r.glyph" /></button></div>
  <div id="status" :class="{ error: failed }">{{ status || (shown === -1 && !list.length ? t('set.notFound') : '') }}</div>
</template>
