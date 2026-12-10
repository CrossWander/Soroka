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
  const what = r.at ? t('call.started', { at: r.at }) : t(call.value ? 'call.incoming' : r.live ? 'call.meeting' : 'call.meetingGone');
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
  invoke('ring:click', i).catch(e => { busy.value = false; error.value = errorText(e); });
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
    <button class="close" :title="t('call.hide')" @click="invoke('ring:dismiss')">✕</button>
    <div class="head">
      <div class="avatar">{{ avatar }}</div>
      <div class="who"><div :class="['kind', { error }]" :title="line">{{ line }}</div><div class="title" :title="title">{{ title }}</div></div>
    </div>
    <div class="buttons">
      <button v-for="b in buttons" :key="b.i" :class="b.kind" :title="b.label" :aria-label="b.kind === 'video' ? b.label : undefined" :disabled="busy" @click="click(b.i)">
        <template v-if="b.kind === 'other'">{{ b.label }}</template>
        <template v-else>
          <svg><use :href="b.kind === 'video' ? '#i-video' : '#i-call'" /></svg>
          <span v-if="b.kind !== 'video'">{{ b.kind === 'no' ? t('call.decline') : t(call ? 'call.accept' : 'call.join') }}</span>
        </template>
      </button>
    </div>
  </div>
</template>
