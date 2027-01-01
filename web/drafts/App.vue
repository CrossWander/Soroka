<script setup lang="ts">
// The panel's "Replies" tab: the cards waiting, refreshed whenever the app says they changed (the drafts event); a card per
// number, kept and updated in place (DraftCard), so what is typed in one stays.
import { computed, nextTick, ref } from 'vue';
import { invoke, on } from '../shared/bridge';
import { t } from '../shared/i18n';
import PanelHead from '../shared/PanelHead.vue';
import DraftCard from './DraftCard.vue';
import type { Card } from '../../src/shared/drafts';

const props = defineProps<{ jiraUrl: string }>();
const magpie = new URLSearchParams(location.search).get('magpie') ?? undefined; // the empty screen's picture, from main
const cards = ref<Card[] | null>(null); // null: not asked yet
const ready = ref(false), aiOff = ref(false), itself = ref(false), quick = ref<string[]>([]);
async function render() {
  const [list, s] = await Promise.all([invoke('drafts:get'), invoke('status:get')]);
  cards.value = list; ready.value = s.ready; aiOff.value = s.aiOff; itself.value = s.itself; quick.value = s.quick;
  const at = list.find(d => d.here);
  if (at) void lead(at);
}
// A toast led to this card: in view and lit for a moment. The panel may be only coming in, so again once it has its width.
const here = ref('');
async function lead(d: Card) {
  if (marked(d)) showMarked.value = true;
  here.value = d.n;
  await nextTick();
  const see = () => document.querySelector('article.here')?.scrollIntoView({ block: 'start' });
  see(); addEventListener('resize', see);
  setTimeout(() => { removeEventListener('resize', see); if (here.value === d.n) here.value = ''; }, 2000);
}
on('drafts', render);
void render();
// "AI marks…": at the bottom, under their own line. A card moved loses the focus of the field being typed in: typing does not
// move a marked one (2026-12-16), and one typed in gets no mark (src/triage.ts settle)
// Folded under that line until it is clicked (2026-12-17: «сворачивай помеченные внизу списка»): a chat's chatter is not
// a reply to write; kept in the page while folded, so what is typed in one stays
const marked = (d: Card) => d.triage?.answer === false;
const list = computed(() => [...(cards.value ?? [])].sort((a, b) => Number(marked(a)) - Number(marked(b))));
const firstMarked = computed(() => list.value.find(marked)?.n);
const markedCount = computed(() => list.value.filter(marked).length);
const showMarked = ref(false);
</script>

<template>
  <PanelHead tab="drafts" />
  <p class="hint">{{ t(itself ? 'drafts.hintItself' : 'drafts.hint') }}</p>
  <div id="list"><p class="empty" id="empty" :hidden="!cards || cards.length > 0"><img v-if="magpie" class="magpie" :src="magpie" alt=""><b>{{ t('teams.pickTitle') }}</b>{{ t('drafts.empty') }}</p><template v-for="d in list" :key="d.n"><p v-if="d.n === firstMarked" id="marked" class="group"><button type="button" class="fold" :aria-expanded="showMarked"
    @click="showMarked = !showMarked">{{ t('card.noAnswer') }} · {{ markedCount }} {{ showMarked ? '▾' : '▸' }}</button></p><DraftCard v-show="showMarked || !marked(d)" :class="{ here: d.n === here }" :d="d" :ready="ready" :ai-off="aiOff" :phrases="quick"
    :jira-url="props.jiraUrl" /></template></div>
</template>

<style>
/* The panel's "Replies" tab, on the right of the Teams page: its line on the left, its head (PanelHead.vue) on top */
html, body { height: 100%; }
body { margin: 0; display: flex; flex-direction: column; background: var(--bg); color: var(--fg); font: 14px/1.4 "Segoe UI", system-ui, sans-serif; border-left: 1px solid var(--line); box-sizing: border-box; }
.hint { color: var(--muted); font-size: 12px; margin: 8px 14px; }
.empty { color: var(--muted); text-align: center; margin: 40px 20px; }
.empty b { display: block; color: var(--fg); margin-bottom: 4px; }
.group { display: flex; align-items: center; gap: 8px; color: var(--accent); font-size: 12px; font-weight: 600; margin: 14px 4px 6px; } /* "AI marks…": the divider over the marked cards */
.group::before, .group::after { content: ''; flex: 1; border-top: 1px solid currentColor; opacity: .35; }
.group .fold { background: none; border: 0; padding: 2px 4px; color: inherit; font: inherit; cursor: pointer; border-radius: 4px; } /* folds the marked cards */
.group .fold:hover { background: var(--hover, var(--chip)); }
#list { flex: 1; overflow-y: auto; padding: 0 10px 10px; }
article { position: relative; overflow-wrap: anywhere; background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 10px 12px; margin-bottom: 10px; }
article.here { scroll-margin-top: 4px; animation: here 2s ease-out; } /* a toast led to it */
@keyframes here { from, 50% { box-shadow: 0 0 0 2px var(--accent); } }
.note { font-weight: 600; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 8px; }
.aside { font-size: 12px; color: var(--muted); }
.note .link { font: 400 12px "Segoe UI", system-ui, sans-serif; color: var(--accent); cursor: pointer; white-space: nowrap; border: 0; padding: 0; background: none; }
.note .link:hover { text-decoration: underline; }
.links { display: flex; gap: 10px; align-items: baseline; }
select.later { font: 12px "Segoe UI", system-ui, sans-serif; color: var(--accent); background: transparent; border: 0; padding: 0; cursor: pointer; field-sizing: content; } /* as wide as "⏰ Later": its arrow by it, not by the next link (2026-12-16) */
select.later option { color: var(--fg); background: var(--card); }
.jira { display: flex; flex-wrap: wrap; gap: 4px; margin: 4px 0; }
.jira:empty { display: none; }
.jira button { font-size: 12px; padding: 1px 8px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* what was written after the agent got the chat (src/later.ts): above its reply, amber — look before it goes, nothing failed */
.newer { margin: 6px 0; padding: 5px 8px; border-left: 3px solid #d4930f; border-radius: 0 6px 6px 0; background: color-mix(in srgb, #d4930f 13%, transparent); font-size: 13px; }
.newer b { display: block; font-weight: 600; margin-bottom: 2px; }
.newer p { margin: 2px 0; max-height: 4.2em; overflow: hidden; white-space: pre-wrap; overflow-wrap: anywhere; }
.newer .who { color: var(--muted); }
blockquote { margin: 6px 0; padding-left: 8px; border-left: 3px solid var(--line); color: var(--muted); max-height: 5.6em; overflow: hidden; }
.variants { display: flex; flex-direction: column; gap: 4px; margin: 6px 0; }
.variants button { text-align: left; background: var(--chip); border: 1px solid transparent; border-radius: 6px; padding: 5px 8px; font: inherit; color: var(--fg); cursor: pointer; }
.variants button.on { border-color: var(--accent); }
.quick { display: flex; flex-wrap: wrap; gap: 4px; margin: 6px 0; } /* quick replies: a click puts one into the field */
.quick:empty { display: none; }
.quick button { font-size: 12px; padding: 2px 9px; border-radius: 10px; }
.busy { color: var(--muted); font-size: 13px; margin: 6px 0; display: flex; align-items: center; gap: 8px; }
.files { list-style: none; margin: 6px 0; padding: 0; font-size: 13px; }
.files li { padding: 5px 8px; margin-bottom: 4px; border-radius: 6px; background: var(--chip); }
.files span { display: block; font-size: 12px; color: var(--muted); }
textarea { width: 100%; box-sizing: border-box; min-height: 64px; resize: vertical; font: inherit; padding: 6px 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--fg); }
.all { display: contents; } /* the whole card, locked while it goes (Sending.vue) */
article.whole textarea { field-sizing: content; height: auto; max-height: 50vh; } /* an agent's words: the whole of them in sight, a user sends what they read */
textarea:focus { outline: 2px solid var(--accent); outline-offset: -1px; }
.err { color: var(--error); font-size: 12px; }
.err:not(:empty) { margin-top: 4px; }
.err.ok { color: var(--muted); } /* a result, not an error */
.err.warn { color: #9a6500; } /* Send held for new messages: the strip's amber, readable on the card */
@media (prefers-color-scheme: dark) { .err.warn { color: #e0a63a; } }
footer { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
footer .react { padding: 5px 8px; }
footer .decide { display: flex; gap: 8px; margin-left: auto; } /* "Dismiss" and "Send" wrap together in the narrow panel */
.allow { display: flex; justify-content: flex-end; margin-top: 6px; } /* «Send and allow until the end of the day», under Send */
.allow .link { font-size: 12px; color: var(--accent); border: 0; padding: 0; background: none; cursor: pointer; }
.allow .link:hover:not(:disabled) { text-decoration: underline; }
.quoted { display: grid; grid-template-columns: auto 1fr auto; column-gap: 8px; align-items: baseline; margin: 6px 0; padding: 5px 8px; border-left: 3px solid var(--accent); border-radius: 0 6px 6px 0; background: color-mix(in srgb, var(--accent) 10%, transparent); font-size: 13px; }
.quoted time { color: var(--muted); font-size: 12px; }
.quoted p { grid-column: 1 / -1; margin: 2px 0 0; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; color: var(--muted); }
.quoted button { border: 0; padding: 0 4px; color: var(--muted); background: none; }
.quoted button:hover:not(:disabled) { color: inherit; }
.quote { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); margin-top: 4px; }
button { font: inherit; padding: 5px 12px; border-radius: 6px; border: 1px solid var(--line); background: transparent; color: var(--fg); cursor: pointer; }
button.send { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
button:disabled { opacity: .5; cursor: default; }
</style>
