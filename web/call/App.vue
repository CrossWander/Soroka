<script setup lang="ts">
// Teams' ringing toast: who calls (or which meeting started), then Teams' own buttons — video, accept, decline, the others —
// each pressing the one in Teams. The caller's name and Teams' labels come from Teams: text only, never HTML.
import { computed, nextTick, ref, watch } from 'vue';
import { invoke, errorText } from '../shared/bridge';
import { t } from '../shared/i18n';
import { ring } from './ring';

// ponytail: "accept with video" is told by Teams' label in a ru/uk/en Teams; in another language it stays a plain button
const VIDEO = /відео|видео|video/i;
const initials = (name: string) => name.split(/\s+/).filter(w => /^\p{L}/u.test(w)).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '📞';

const card = ref<HTMLElement>();
const shown = ref(false), busy = ref(false), error = ref('');

const call = computed(() => ring.value?.kind === 'call');
const avatar = computed(() => (call.value ? initials(ring.value?.title ?? '') : '📅'));
const kind = computed(() => {
  const r = ring.value;
  if (!r) return '';
  const what = r.now ? t('mail.now') : r.at ? t('call.started', { at: r.at }) : t(call.value ? 'call.incoming' : r.live ? 'call.meeting' : 'call.meetingGone');
  return r.message ? `${what} · ${r.message}` : what;
});
const line = computed(() => error.value || kind.value); // a click that did not reach Teams says so where the kind was
const title = computed(() => ring.value?.title || t(call.value ? 'call.incoming' : 'call.meeting'));
// video first (an icon), then the first other accept/join (green), decline (red), Teams' other buttons last: they are what
// goes to a second row when one does not hold them; once Teams' own meeting toast is gone only "Join" is left
const buttons = computed(() => {
  const r = ring.value;
  if (!r) return [];
  const all = r.buttons.map((b, i) => ({ ...b, i })).filter(b => r.live || !b.reject);
  const video = all.filter(b => !b.reject && VIDEO.test(b.label));
  const rest = all.filter(b => !b.reject && !video.includes(b));
  const as = (list: typeof all, kind: 'video' | 'yes' | 'no' | 'other') => list.map(b => ({ ...b, kind }));
  return [...as(video, 'video'), ...as(rest.slice(0, 1), 'yes'), ...as(all.filter(b => b.reject), 'no'), ...as(rest.slice(1), 'other')];
});

// a click that did not reach Teams leaves the card up, saying so: Teams' window comes up with its own buttons
function click(i: number) {
  busy.value = true;
  invoke('ring:click', i, ring.value!.title).catch(e => { busy.value = false; error.value = errorText(e); });
}
// every ring is a card as new: the window is fitted to it (+ the margins left for the shadow), then it slides in
watch(ring, async r => {
  if (!r) return;
  busy.value = false; error.value = '';
  await nextTick();
  await invoke('ring:size', card.value!.offsetHeight + 32);
  requestAnimationFrame(() => { shown.value = true; });
}, { immediate: true });
</script>

<template>
  <svg width="0" height="0" style="position:absolute" aria-hidden="true">
    <symbol id="i-call" viewBox="0 0 24 24"><path fill="currentColor" d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1-9.4 0-17-7.6-17-17 0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1L6.6 10.8z"/></symbol>
    <symbol id="i-video" viewBox="0 0 24 24"><path fill="currentColor" d="M17 10.5V7c0-.6-.4-1-1-1H4c-.6 0-1 .4-1 1v10c0 .6.4 1 1 1h12c.6 0 1-.4 1-1v-3.5l4 4v-11l-4 4z"/></symbol>
  </svg>
  <div v-if="ring" ref="card" :class="['card', { live: ring.live, shown }]">
    <button class="close" :title="t(ring.now ? 'toast.close' : 'call.hide')" @click="invoke('ring:dismiss', ring.title)">✕</button>
    <!-- no native tips with the caller's name: viewers of a running share see them (web/sharing/App.vue) -->
    <div class="head">
      <div class="avatar">{{ avatar }}</div>
      <div class="who"><div :class="['kind', { error }]">{{ line }}</div><div class="title">{{ title }}</div></div>
    </div>
    <div v-if="buttons.length" class="buttons">
      <button v-for="b in buttons" :key="b.i" :class="b.kind" :title="b.label" :aria-label="b.kind === 'video' ? b.label : undefined" :disabled="busy" @click="click(b.i)">
        <template v-if="b.kind === 'other'">{{ b.label }}</template>
        <template v-else>
          <svg><use :href="b.kind === 'video' ? '#i-video' : '#i-call'" /></svg>
          <span v-if="b.kind !== 'video'">{{ b.kind === 'no' ? t('call.decline') : ring.now ? b.label : t(call ? 'call.accept' : 'call.join') }}</span>
        </template>
      </button>
    </div>
  </div>
</template>

<style>
/* Teams' ringing toast, mirrored in the look of the app's own cards (web/toast): who calls, then big buttons —
   video (an icon), accept (green) and decline (red), each pressing Teams' own button. Slides down in the top right
   corner and stays while Teams rings. */
:root { color-scheme: light dark; --card: #ffffff; --fg: #1d1d1b; --muted: #616161; --line: rgba(0,0,0,.08); --accent: #5b5fc7; --btn: rgba(0,0,0,.05); --btn-hover: rgba(0,0,0,.1);
  --yes: #0e7a0b; --no: #c4314b; --error: #c4314b; } /* white text on them at 4.5:1 or more */
/* --error: an error's text, light on the dark card as in the other windows (--no stays the Decline button's fill) */
@media (prefers-color-scheme: dark) { :root { --card: #2b2b2b; --fg: #f3f3f3; --muted: #b3b3b3; --line: rgba(255,255,255,.08); --accent: #9ea2ff; --btn: rgba(255,255,255,.07); --btn-hover: rgba(255,255,255,.13); --error: #ff8a9e; } }
html, body { margin: 0; background: transparent; overflow: hidden; font: 14px/1.4 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; color: var(--fg); user-select: none; }
[hidden] { display: none !important; }
.card { margin: 12px 16px 20px; padding: 14px; display: grid; gap: 12px; position: relative;
  background: var(--card); border: 1px solid var(--line); border-radius: 8px; box-shadow: 0 4px 16px rgba(0,0,0,.18), 0 1px 3px rgba(0,0,0,.1);
  opacity: 0; transform: translateY(-110%); transition: opacity .38s cubic-bezier(.215,.61,.355,1), transform .38s cubic-bezier(.215,.61,.355,1); }
.card.shown { opacity: 1; transform: none; }
.head { display: flex; gap: 12px; align-items: center; padding-right: 18px; min-width: 0; }
.who { min-width: 0; }
.avatar { width: 40px; height: 40px; flex: none; border-radius: 50%; display: grid; place-items: center; font-weight: 600; font-size: 15px;
  color: var(--accent); background: color-mix(in srgb, var(--accent) 18%, transparent); }
.live .avatar { animation: halo 1.6s ease-out infinite; } /* ringing: a soft pulse, like Teams' own */
@keyframes halo { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--accent) 45%, transparent); } 100% { box-shadow: 0 0 0 10px transparent; } }
@media (prefers-reduced-motion: reduce) { .live .avatar { animation: none; } }
.kind { color: var(--muted); font-size: 12px; overflow: hidden; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; } /* who started it: two lines */
.kind.error { color: var(--error); }
.title { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Teams' labels are whole, however long: what does not fit in one row goes to the next (Join, Decline, Message did not fit) */
.buttons { display: flex; flex-wrap: wrap; gap: 8px; }
.buttons button { font: 600 13px/1 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; border: 0; border-radius: 6px; padding: 8px 12px; cursor: pointer; color: #fff;
  display: flex; gap: 6px; align-items: center; justify-content: center; flex: 1 0 auto; white-space: nowrap; }
.buttons .video, .buttons .other { flex: none; background: var(--btn); color: var(--fg); }
.buttons .video:hover, .buttons .other:hover { background: var(--btn-hover); }
.buttons .yes { background: var(--yes); } .buttons .no { background: var(--no); }
.buttons .yes:hover, .buttons .no:hover { filter: brightness(1.1); }
.buttons svg { width: 18px; height: 18px; flex: none; }
.no svg { transform: rotate(135deg); }
.buttons button:disabled { opacity: .6; cursor: default; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.close { position: absolute; top: 8px; right: 10px; border: 0; background: transparent; color: var(--muted); font-size: 16px; line-height: 1; padding: 0 2px; cursor: pointer; }
.close:hover { color: var(--fg); }
</style>
