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
const clock = (from = since.value) => {
  if (!from) return '';
  const s = Math.max(0, Math.floor((now.value - from) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, two = (x: number) => String(x).padStart(2, '0');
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
// the user's own share (src/ownShare.ts): its picture, the time, a pause and the stop; its window minimized: the way back in the pause's place
const share = computed(() => view.value?.share);
// Chromium draws a title's tip in a window of its own, which the viewers of a share would see: none while the user shares
const tip = (text: string) => share.value ? undefined : text;
const shareWord = computed(() => t(share.value?.gone ? 'sharing.gone' : share.value?.paused ? 'sharing.isPaused' : 'sharing.short'));
const shareOther = computed(() => !share.value ? null : share.value.gone ? { act: 'shareShow' as const, tip: t('sharing.show'), icon: '#i-up' }
  : share.value.canPause ? { act: 'sharePause' as const, tip: t(share.value.paused ? 'sharing.resume' : 'sharing.pause'), icon: share.value.paused ? '#i-play' : '#i-pause' } : null);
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
    <symbol id="i-pause" viewBox="0 0 24 24"><path d="M8.5 5.5v13M15.5 5.5v13"/></symbol>
    <symbol id="i-play" viewBox="0 0 24 24"><path d="M7.5 4.75l11.5 7.25-11.5 7.25z"/></symbol>
    <symbol id="i-stop" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></symbol>
    <symbol id="i-up" viewBox="0 0 24 24"><path d="M5 19.25h14M12 15V4.75M7.5 9.25L12 4.75l4.5 4.5"/></symbol>
    <symbol id="i-left" viewBox="0 0 24 24"><path d="M14.5 6l-6 6 6 6"/></symbol>
    <symbol id="i-right" viewBox="0 0 24 24"><path d="M9.5 6l6 6-6 6"/></symbol>
  </svg>
  <div id="box" ref="box">
    <div class="card" :class="{ speaking: !!view?.speaker }" :hidden="folded">
      <div class="head">
        <div class="avatar">{{ avatar }}</div>
        <div class="lines"><div class="kind" :title="tip(kind ? `${kind} · ${clock()}` : clock())"><span v-if="kind">{{ kind }}</span><span class="clock">{{ kind ? ' · ' : '' }}{{ clock() }}</span></div><div class="name"><span class="dots" :hidden="!view?.speaker"><i></i><i></i><i></i></span><span :title="tip(who)">{{ who }}</span></div></div>
      </div>
      <div v-if="share" class="share" :class="{ warn: share.paused || share.gone }">
        <span class="pic"><img v-if="share.pic" :src="share.pic" alt=""></span>
        <span class="what">{{ shareWord }}<span class="clock"> · {{ clock(share.since) }}</span></span>
        <button v-if="shareOther" :data-act="shareOther.act" :aria-label="shareOther.tip" @click="act(shareOther.act)"><svg class="i"><use :href="shareOther.icon"/></svg></button>
        <button class="stop" data-act="shareStop" :aria-label="t('sharing.stop')" @click="act('shareStop')"><svg class="i f"><use href="#i-stop"/></svg></button>
      </div>
      <div class="btns">
        <button v-for="b in toggles" :key="b" :class="state(b)" :title="tip(t(`mini.${b}`))" :aria-label="t(`mini.${b}`)" @click="act(b)">
          <svg class="i"><use :href="`#i-${b}`"/><path v-if="b !== 'hand'" class="slash" d="M3.5 3.5l17 17"/></svg>
        </button>
        <button :title="tip(t('mini.people'))" :aria-label="t('mini.people')" @click="act('roster')"><svg class="i"><use href="#i-people"/></svg><span class="count">{{ view?.count || '' }}</span></button>
        <button data-act="others" :class="{ off: view?.others }" :title="tip(othersTip)" :aria-label="othersTip" @click="act('others')"><svg class="i"><use href="#i-others"/><path class="slash" d="M3.5 3.5l17 17"/></svg></button>
        <!-- without its word since others' video came into the row: six do not fit with it -->
        <button class="leave" :title="tip(t('mini.leave'))" :aria-label="t('mini.leave')" @click="act('leave')"><svg class="i f"><use href="#i-end"/></svg></button>
      </div>
      <!-- last in the card: the page lists its drag areas in this order, each part of the card a drag area of its own, and a
           later one covers an earlier no-drag button. First, the head's drag area took these two but for a sliver (2026-11-26) -->
      <div class="corner">
        <button :title="tip(t('mini.fold'))" :aria-label="t('mini.fold')" @click="act('fold')"><svg class="i"><use href="#i-fold"/></svg></button>
        <button :title="tip(t('mini.expand'))" :aria-label="t('mini.expand')" @click="act('expand')"><svg class="i"><use href="#i-expand"/></svg></button>
      </div>
    </div>
    <div class="bar" :hidden="!folded">
      <span class="grip" :title="tip(t('mini.drag'))"><i></i><i></i><i></i><i></i><i></i><i></i></span>
      <button v-for="b in toggles" :key="b" :class="state(b)" :title="tip(t(`mini.${b}`))" :aria-label="t(`mini.${b}`)" @click="act(b)">
        <svg class="i"><use :href="`#i-${b}`"/><path v-if="b !== 'hand'" class="slash" d="M3.5 3.5l17 17"/></svg>
      </button>
      <button data-act="others" :class="{ off: view?.others }" :title="tip(othersTip)" :aria-label="othersTip" @click="act('others')"><svg class="i"><use href="#i-others"/><path class="slash" d="M3.5 3.5l17 17"/></svg></button>
      <button class="end" :title="tip(t('mini.leave'))" :aria-label="t('mini.leave')" @click="act('leave')"><svg class="i f"><use href="#i-end"/></svg></button>
      <button class="unfold" :title="tip(t('mini.unfold'))" :aria-label="t('mini.unfold')" @click="act('unfold')"><svg class="i"><use href="#i-unfold"/></svg></button>
    </div>
    <!-- tucked at a screen edge (main, src/compact.ts): over the strip left on screen, all of it, so the strip is no drag area;
         the arrow points back onto the screen. Last in the box: a later no-drag area covers an earlier drag one -->
    <button v-if="view?.tucked" class="tab" :class="view.tucked" :title="tip(t('mini.tab'))" :aria-label="t('mini.tab')" @click="act('back')">
      <svg class="i"><use :href="view.tucked === 'right' ? '#i-left' : '#i-right'"/></svg>
    </button>
  </div>
</template>

<style>
/* The call's compact view in the look of the app's cards (the call card, the toast): who speaks, the meeting, how many are in
   and how long, then Teams' own buttons, red when off, and a wide red Leave. "—" folds it to the buttons alone, with a
   handle to drag it; the arrow there brings the card back. The window is transparent: the page draws the card with its
   shadow and asks for its size (mini:size). */
:root { color-scheme: light dark; --card: #ffffff; --fg: #1d1d1b; --muted: #616161; --line: rgba(0,0,0,.08); --accent: #5b5fc7; --btn: rgba(0,0,0,.05); --btn-hover: rgba(0,0,0,.1);
  --off: #c4314b; --no: #c4314b; }
@media (prefers-color-scheme: dark) { :root { --card: #2b2b2b; --fg: #f3f3f3; --muted: #b3b3b3; --line: rgba(255,255,255,.08); --accent: #9ea2ff; --btn: rgba(255,255,255,.07);
  --btn-hover: rgba(255,255,255,.13); --off: #e37d80; } }
html, body { margin: 0; background: transparent; overflow: hidden; font: 14px/1.4 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; color: var(--fg); user-select: none; }
[hidden] { display: none !important; }
#box { width: max-content; padding: 8px 12px 16px; position: relative; } /* room for the shadow; src/compact.ts PAD is this padding */
/* the tab of the view tucked at an edge: over the 32 px of the card or the bar left on screen (src/compact.ts STRIP) */
.tab { position: absolute; top: 8px; bottom: 16px; width: 32px; background: var(--card); color: var(--fg); box-shadow: inset 0 0 0 1px var(--line); }
.tab:hover { color: var(--accent); }
.tab.right { left: 12px; border-radius: 8px 0 0 8px; }
.tab.left { right: 12px; border-radius: 0 8px 8px 0; }
.card, .bar { background: var(--card); border: 1px solid var(--line); box-shadow: 0 4px 12px rgba(0,0,0,.18), 0 1px 3px rgba(0,0,0,.1); app-region: drag; }
button { all: unset; app-region: no-drag; display: inline-flex; align-items: center; justify-content: center; gap: 6px; cursor: pointer; color: inherit; border-radius: 6px; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
svg.i { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; flex: none; }
svg.f { fill: currentColor; stroke: none; }
.slash { display: none; }
.off .slash { display: inline; }
.off { color: var(--off); }
.on { color: var(--accent); background: color-mix(in srgb, var(--accent) 18%, transparent) !important; }

.card { width: 336px; box-sizing: border-box; border-radius: 8px; padding: 14px; display: grid; gap: 12px; position: relative; }
.corner { position: absolute; top: 8px; right: 8px; display: flex; gap: 2px; }
.corner button { padding: 3px; color: var(--muted); border-radius: 4px; }
.corner button:hover { color: var(--fg); background: var(--btn); }
.corner svg.i { width: 16px; height: 16px; }
.head { display: flex; gap: 12px; align-items: center; padding-right: 52px; min-width: 0; }
.avatar { width: 40px; height: 40px; flex: none; border-radius: 50%; display: grid; place-items: center; font-weight: 600; font-size: 15px;
  color: var(--accent); background: color-mix(in srgb, var(--accent) 18%, transparent); }
.speaking .avatar { box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 35%, transparent); }
.lines { min-width: 0; }
.kind { color: var(--muted); font-size: 12px; display: flex; white-space: nowrap; font-variant-numeric: tabular-nums; }
.kind span:first-child { overflow: hidden; text-overflow: ellipsis; } /* the name and the count are cut, the clock never */
.kind .clock { flex: none; white-space: pre; } /* its " · " kept */
.name { font-weight: 600; display: flex; align-items: center; gap: 6px; min-width: 0; }
.name span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dots { display: inline-flex; align-items: center; gap: 2px; height: 12px; flex: none; }
.dots i { width: 3px; height: 8px; border-radius: 2px; background: var(--accent); animation: talk .9s ease-in-out infinite; }
.dots i:nth-child(2) { animation-delay: .15s; } .dots i:nth-child(3) { animation-delay: .3s; }
@keyframes talk { 0%, 100% { height: 5px; } 50% { height: 12px; } }
@media (prefers-reduced-motion: reduce) { .dots i { animation: none; } }
.share { display: flex; align-items: center; gap: 8px; }
.share .pic { flex: none; width: 56px; aspect-ratio: 16 / 9; border-radius: 4px; overflow: hidden; background: #000; box-shadow: 0 0 0 2px #f22; }
.share.warn .pic { box-shadow: 0 0 0 2px #ffb900; }
.share img { width: 100%; height: 100%; object-fit: contain; display: block; }
.share .what { flex: 1; min-width: 0; padding-left: 2px; font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.share .clock { font-weight: 400; color: var(--muted); font-variant-numeric: tabular-nums; }
.share button { width: 34px; height: 30px; background: var(--btn); }
.share button:hover { background: var(--btn-hover); }
.share svg.i { width: 18px; height: 18px; }
.share .stop { background: var(--no) !important; color: #fff; }
.btns { display: flex; gap: 8px; }
.btns button { height: 34px; padding: 0 10px; background: var(--btn); font-weight: 600; font-size: 13px; }
.btns button:hover { background: var(--btn-hover); }
.btns .count { min-width: 2ch; font-variant-numeric: tabular-nums; } /* one width for 1–99 people and none: the row does not shift */
.leave, .bar .end { background: var(--no) !important; color: #fff; }
.leave:hover, .bar .end:hover { filter: brightness(1.1); }
.btns .leave { flex: 1; }
.btns .leave svg.i { width: 18px; height: 18px; }

.bar { width: max-content; display: flex; align-items: center; gap: 2px; padding: 6px 8px 6px 4px; border-radius: 12px; }
.grip { width: 14px; height: 24px; display: grid; grid-template-columns: repeat(2, 3px); gap: 3px; align-content: center; justify-content: center; margin-right: 4px; }
.grip i { width: 3px; height: 3px; border-radius: 50%; background: var(--muted); }
.bar button { width: 36px; height: 36px; border-radius: 8px; }
.bar button:hover { background: var(--btn); }
.bar .end { width: 44px; margin-left: 4px; }
.bar .unfold svg.i { width: 16px; height: 16px; color: var(--muted); }
</style>
