<script setup lang="ts">
// The call's compact window: the card (who speaks, the meeting, how many are in and how long, Teams' own buttons) or, folded,
// the bar of the buttons alone. The page tells main its box (mini:size) when it is first drawn and whenever a look changes it.
// Names come from Teams: text and titles only.
import { computed, onMounted, ref, watch } from 'vue';
import { invoke } from '../shared/bridge';
import { t } from '../shared/i18n';
import { folded, now, since, view } from './view';
import type { MiniAct } from '../../src/shared/windows';

const toggles = ['mic', 'video', 'hand'] as const;
const box = ref<HTMLElement>();
const rules = new Intl.PluralRules(document.documentElement.lang);
let size = '';
const fit = () => {
  const r = box.value!.getBoundingClientRect(), w = Math.ceil(r.width), h = Math.ceil(r.height);
  if (`${w}x${h}` !== size) { size = `${w}x${h}`; void invoke('mini:size', w, h); }
};
function act(what: MiniAct) {
  if (what === 'fold' || what === 'unfold') folded.value = what === 'fold';
  void invoke('mini:act', what).catch(() => {});
}
const people = (n: number) => t(`mini.n.${rules.select(n)}`, { n });
const clock = () => {
  if (!since.value) return '';
  const s = Math.max(0, Math.floor((now.value - since.value) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, two = (x: number) => String(x).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
};
const initials = (name: string) => name.split(/\s+/).filter(w => /^\p{L}/u.test(w)).slice(0, 2).map(w => w[0].toUpperCase()).join('');
// who speaks on the second line; nobody seen speaking: the meeting there, and the first line without it. The clock apart, after
// it: a long name is cut, never the time (2026-12-16: hidden under "…" while someone spoke)
const kind = computed(() => {
  const v = view.value;
  if (!v) return '';
  const parts = v.speaker ? [v.title] : [];
  if (v.count) parts.push(people(v.count));
  return parts.filter(Boolean).join(' · ');
});
const who = computed(() => view.value ? view.value.speaker || view.value.title : '');
const avatar = computed(() => view.value ? initials(who.value) || '📞' : '');
// mic and camera: null is not known, drawn as on
const state = (b: typeof toggles[number]) => b === 'hand' ? { on: view.value?.hand === true } : { off: view.value?.[b] === false };
// others' video (main calls.ts othersVideo): on, the button turns it off; off, red with a slash, it brings it back
const othersTip = computed(() => t(view.value?.others ? 'others.back' : 'others.off'));

watch([view, folded], fit, { flush: 'post' });
onMounted(() => {
  fit(); // shown at once, filled when the call's page answers
  setInterval(() => { now.value = Date.now(); }, 1000); // the call's time
});
</script>

<template>
  <svg width="0" height="0" style="position:absolute" aria-hidden="true">
    <symbol id="i-mic" viewBox="0 0 24 24"><rect x="9" y="2.75" width="6" height="11.5" rx="3"/><path d="M5.75 11.25a6.25 6.25 0 0 0 12.5 0M12 17.5v3.75"/></symbol>
    <symbol id="i-video" viewBox="0 0 24 24"><rect x="2.75" y="6.25" width="13" height="11.5" rx="2.5"/><path d="M15.75 10.25l4.4-2.6a.7.7 0 0 1 1.1.6v7.5a.7.7 0 0 1-1.1.6l-4.4-2.6"/></symbol>
    <symbol id="i-hand" viewBox="0 0 24 24"><path d="M8 13V6.5a1.25 1.25 0 0 1 2.5 0V12M10.5 11.5V4.75a1.25 1.25 0 0 1 2.5 0v6.75M13 11.5V5.75a1.25 1.25 0 0 1 2.5 0v6.75M15.5 12.5V8.75a1.25 1.25 0 0 1 2.5 0V14a7 7 0 0 1-7 7h-.5a6 6 0 0 1-4.9-2.6L3.9 15.3a1.3 1.3 0 0 1 2-1.6L8 16"/></symbol>
    <symbol id="i-others" viewBox="0 0 24 24"><rect x="2.75" y="4.75" width="18.5" height="14.5" rx="2.5"/><circle cx="12" cy="10.25" r="2.5"/><path d="M7.25 17.25c.9-1.9 2.6-2.9 4.75-2.9s3.85 1 4.75 2.9"/></symbol>
    <symbol id="i-people" viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.75"/><path d="M4.75 20.25c0-3.4 3.2-5.75 7.25-5.75s7.25 2.35 7.25 5.75"/></symbol>
    <symbol id="i-end" viewBox="0 0 24 24"><path d="M2.6 13.1c5.2-5 13.6-5 18.8 0 .5.5.5 1.2.1 1.7l-1.6 1.9c-.4.5-1.1.6-1.6.3l-2.6-1.4c-.4-.2-.6-.7-.6-1.1v-1.8a11.6 11.6 0 0 0-5.8 0v1.8c0 .5-.2.9-.6 1.1l-2.6 1.4c-.5.3-1.2.2-1.6-.3l-1.6-1.9c-.4-.5-.4-1.2.1-1.7z"/></symbol>
    <symbol id="i-expand" viewBox="0 0 24 24"><path d="M10 4.75H6.75a2 2 0 0 0-2 2v10.5a2 2 0 0 0 2 2h10.5a2 2 0 0 0 2-2V14M14 4.75h5.25V10M19.25 4.75L12 12"/></symbol>
    <symbol id="i-fold" viewBox="0 0 24 24"><path d="M5 12h14"/></symbol>
    <symbol id="i-unfold" viewBox="0 0 24 24"><path d="M6 9.5l6 6 6-6"/></symbol>
    <symbol id="i-left" viewBox="0 0 24 24"><path d="M14.5 6l-6 6 6 6"/></symbol>
    <symbol id="i-right" viewBox="0 0 24 24"><path d="M9.5 6l6 6-6 6"/></symbol>
  </svg>
  <div id="box" ref="box">
    <div class="card" :class="{ speaking: !!view?.speaker }" :hidden="folded">
      <div class="head">
        <div class="avatar">{{ avatar }}</div>
        <div class="lines"><div class="kind" :title="kind ? `${kind} · ${clock()}` : clock()"><span v-if="kind">{{ kind }}</span><span class="clock">{{ kind ? ' · ' : '' }}{{ clock() }}</span></div><div class="name"><span class="dots" :hidden="!view?.speaker"><i></i><i></i><i></i></span><span :title="who">{{ who }}</span></div></div>
      </div>
      <div class="btns">
        <button v-for="b in toggles" :key="b" :class="state(b)" :title="t(`mini.${b}`)" :aria-label="t(`mini.${b}`)" @click="act(b)">
          <svg class="i"><use :href="`#i-${b}`"/><path v-if="b !== 'hand'" class="slash" d="M3.5 3.5l17 17"/></svg>
        </button>
        <button :title="t('mini.people')" :aria-label="t('mini.people')" @click="act('roster')"><svg class="i"><use href="#i-people"/></svg><span class="count">{{ view?.count || '' }}</span></button>
        <button data-act="others" :class="{ off: view?.others }" :title="othersTip" :aria-label="othersTip" @click="act('others')"><svg class="i"><use href="#i-others"/><path class="slash" d="M3.5 3.5l17 17"/></svg></button>
        <!-- without its word since others' video came into the row: six do not fit with it -->
        <button class="leave" :title="t('mini.leave')" :aria-label="t('mini.leave')" @click="act('leave')"><svg class="i f"><use href="#i-end"/></svg></button>
      </div>
      <!-- last in the card: the page lists its drag areas in this order, each part of the card a drag area of its own, and a
           later one covers an earlier no-drag button. First, the head's drag area took these two but for a sliver (2026-11-26) -->
      <div class="corner">
        <button :title="t('mini.fold')" :aria-label="t('mini.fold')" @click="act('fold')"><svg class="i"><use href="#i-fold"/></svg></button>
        <button :title="t('mini.expand')" :aria-label="t('mini.expand')" @click="act('expand')"><svg class="i"><use href="#i-expand"/></svg></button>
      </div>
    </div>
    <div class="bar" :hidden="!folded">
      <span class="grip" :title="t('mini.drag')"><i></i><i></i><i></i><i></i><i></i><i></i></span>
      <button v-for="b in toggles" :key="b" :class="state(b)" :title="t(`mini.${b}`)" :aria-label="t(`mini.${b}`)" @click="act(b)">
        <svg class="i"><use :href="`#i-${b}`"/><path v-if="b !== 'hand'" class="slash" d="M3.5 3.5l17 17"/></svg>
      </button>
      <button data-act="others" :class="{ off: view?.others }" :title="othersTip" :aria-label="othersTip" @click="act('others')"><svg class="i"><use href="#i-others"/><path class="slash" d="M3.5 3.5l17 17"/></svg></button>
      <button class="end" :title="t('mini.leave')" :aria-label="t('mini.leave')" @click="act('leave')"><svg class="i f"><use href="#i-end"/></svg></button>
      <button class="unfold" :title="t('mini.unfold')" :aria-label="t('mini.unfold')" @click="act('unfold')"><svg class="i"><use href="#i-unfold"/></svg></button>
    </div>
    <!-- tucked at a screen edge (main, src/compact.ts): over the strip left on screen, all of it, so the strip is no drag area;
         the arrow points back onto the screen. Last in the box: a later no-drag area covers an earlier drag one -->
    <button v-if="view?.tucked" class="tab" :class="view.tucked" :title="t('mini.tab')" :aria-label="t('mini.tab')" @click="act('back')">
      <svg class="i"><use :href="view.tucked === 'right' ? '#i-left' : '#i-right'"/></svg>
    </button>
  </div>
</template>
