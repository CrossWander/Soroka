<script setup lang="ts">
// The controls of the user's own share at the screen's edge, in the macOS look (the user's pick of 2026-12-30). Three of them: a tab with a
// narrow panel sliding out of it, a tab with a card, a panel always open. The window has the size of the open look all the time and is cut
// to what is on screen (hit), which this page tells main with its size. No title tips: Chromium draws them in a window of their own, which
// the viewers would see; the tip over a button is the page's.
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { invoke } from '../shared/bridge';
import { t } from '../shared/i18n';
import { view } from './view';
import type { SharingAct } from '../../src/shared/windows';

const SLIDE = 380, AWAY = 3000, IDLE = 2500; // ms of the slide (<style>); the narrow panel's after the mouse has left; the open one's to dim
const EDGE = { left: 13, top: 10, bottom: 16 }; // px kept around a tab: the reach of its shadow, cut there it is a hard line on a light screen
const look = computed(() => view.value?.look ?? 'tab');
const pressed = ref(false), idle = ref(false);
// a minimized window opens the controls by itself: the viewers see nothing new, and the way back is there
const open = computed(() => look.value === 'panel' || pressed.value || !!view.value?.gone);
const warn = computed(() => !!view.value && (view.value.paused || view.value.gone));

const now = ref(Date.now());
const time = computed(() => {
  const s = Math.max(0, Math.floor((now.value - (view.value?.since ?? now.value)) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, two = (x: number) => String(x).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
});
const title = computed(() => t(view.value?.gone ? 'sharing.gone' : view.value?.paused ? 'sharing.isPaused' : 'sharing.short'));
const note = computed(() => t(view.value?.gone ? 'sharing.goneText' : view.value?.paused ? 'sharing.pausedText' : 'sharing.liveText'));

type Button = { act: SharingAct; label: string; word: string; icon: string; cls: string };
const buttons = computed((): Button[] => {
  const v = view.value;
  if (!v) return [];
  const one = (act: SharingAct, label: string, icon: string, cls = ''): Button => ({ act, label, word: label, icon, cls });
  const mic = one('mic', t(v.mic === false ? 'sharing.micOff' : 'sharing.micOn'), v.mic === false ? 'mute' : 'mic', v.mic === false ? 'off' : '');
  return [mic, ...(v.gone ? [one('show', t('sharing.show'), 'up', 'go')] : v.canPause ? [v.paused ? one('pause', t('sharing.resume'), 'play', 'go') : one('pause', t('sharing.pause'), 'pause')] : []),
    one('stop', t('sharing.stop'), 'stop', 'stop')];
});
const ICONS: Record<string, string> = { mic: 'M6 4a2 2 0 0 1 4 0v3a2 2 0 0 1-4 0zM3.5 8a4.5 4.5 0 0 0 9 0M8 12.5V14', mute: 'M6 4a2 2 0 0 1 4 0v3a2 2 0 0 1-4 0zM3.5 8a4.5 4.5 0 0 0 9 0M8 12.5V14M2.5 2.5l11 11',
  pause: 'M5.5 3.5v9M10.5 3.5v9', play: 'M5 3l8 5-8 5z', stop: 'M5 5h6v6H5z', up: 'M3 13h10M8 10V3M5 6l3-3 3 3' };
const act = (what: SharingAct) => { tip.value = null; void invoke('sharing:act', what).catch(() => {}); };

// ---------- the window: the open size, and the part of it on screen ----------
const box = ref<HTMLElement>(), body = ref<HTMLElement>(), more = ref<HTMLElement>(), tab = ref<HTMLElement>();
let told = '', cutTimer = 0;
const slid = ref(0); // the width that slides out from beside the tab
async function fit() {
  await nextTick();
  if (!box.value) return;
  slid.value = more.value?.offsetWidth ?? 0;
  const all = box.value.getBoundingClientRect(), w = Math.ceil(all.width), h = box.value.offsetHeight;
  // the room for a tip, above and on the left, is of the window only while there is one: the mouse gets to what is under it
  const at = tip.value || look.value === 'card' ? null : body.value!.getBoundingClientRect(), free = at ? { x: Math.max(0, Math.floor(at.left - all.left) - EDGE.left), y: Math.max(0, Math.floor(at.top - all.top) - EDGE.top) } : { x: 0, y: 0 };
  const whole = { ...free, width: w - free.x, height: h - free.y };
  const small = () => { // the tab at the window's right edge, wherever the slide has it now
    const r = tab.value!, y = r.getBoundingClientRect().top, width = r.offsetWidth + EDGE.left;
    return { x: w - width, y: Math.max(0, Math.floor(y) - EDGE.top), width, height: Math.min(h, r.offsetHeight + EDGE.top + EDGE.bottom) };
  };
  const say = (hit: typeof whole) => {
    const next = { look: look.value, width: w, height: h, hit, open: open.value }, json = JSON.stringify(next);
    if (json !== told) { told = json; void invoke('sharing:box', next); }
  };
  clearTimeout(cutTimer);
  if (open.value || !tab.value) say(whole);
  else if (!told || JSON.parse(told).look !== look.value) say(small()); // the first time there is nothing to slide back
  else cutTimer = window.setTimeout(() => say(small()), SLIDE);
}

onMounted(() => { void fit(); setInterval(() => { now.value = Date.now(); }, 1000); rest(); });

// ---------- the mouse ----------
let awayTimer = 0;
function rest(ms = IDLE + 1500) { clearTimeout(awayTimer); if (look.value === 'panel') awayTimer = window.setTimeout(() => { idle.value = true; }, ms); }
watch(look, () => { pressed.value = idle.value = false; rest(); });
function enter() { clearTimeout(awayTimer); idle.value = false; }
function leave() {
  tip.value = null;
  if (look.value === 'panel') rest(IDLE);
  else if (look.value === 'tab') { clearTimeout(awayTimer); awayTimer = window.setTimeout(() => { pressed.value = false; }, AWAY); }
}
const tip = ref<{ text: string; x: number; y: number } | null>(null);
watch([look, open, buttons, title, time, tip], fit, { flush: 'post' }); // time: 9:59 → 10:00 is wider
function hint(e: Event, text: string) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  tip.value = { text, x: r.left + r.width / 2 - box.value!.getBoundingClientRect().left, y: r.top - 6 };
}
// dragged by any place of it, the tab too; a press that did not move is a press
let from: { x: number; y: number } | null = null, moved = false;
function down(e: PointerEvent) { const on = e.target as HTMLElement; if (e.button === 0 && on.closest('.body') && !on.closest('.b')) { from = { x: e.screenX, y: e.screenY }; moved = false; } }
function move(e: PointerEvent) {
  if (!from) return;
  if (!moved && Math.hypot(e.screenX - from.x, e.screenY - from.y) < 4) return;
  if (!moved) { moved = true; box.value!.setPointerCapture(e.pointerId); void invoke('sharing:drag', 'start'); }
  void invoke('sharing:drag', 'move');
}
function up() { if (from && moved) void invoke('sharing:drag', 'end'); from = null; }
function press() { if (moved) { moved = false; return; } pressed.value = !pressed.value; }
</script>

<template>
  <div v-if="view" id="box" ref="box" :class="[look, { open, warn, idle }]" :style="{ '--slid': `${slid}px` }"
    @pointerenter="enter" @pointerleave="leave" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up">
    <div ref="body" class="body">
      <button v-if="look === 'card'" ref="tab" class="tab" :aria-label="t('sharing.title')" :aria-expanded="open" @click="press"><i class="dot"></i><span class="time">{{ time }}</span></button>
      <div ref="more" class="more" :inert="!open">
        <template v-if="look === 'card'">
          <div class="pic"><img v-if="view.pic" :src="view.pic" alt=""><span v-if="warn" class="veil"><svg viewBox="0 0 16 16"><path :d="ICONS[view.gone ? 'up' : 'pause']" /></svg></span></div>
          <div class="name"><i class="dot"></i><span>{{ view.gone || view.paused ? title : view.name }}</span><span class="time">{{ time }}</span></div>
          <div class="note">{{ note }}</div>
        </template>
        <template v-else-if="look === 'panel'">
          <div class="pic"><img v-if="view.pic" :src="view.pic" alt=""></div>
          <i class="dot"></i><span class="words"><span class="time">{{ time }}</span><span v-if="warn" class="what">{{ title }}</span></span><i class="line"></i>
        </template>
        <span v-else-if="view.gone" class="words"><span>{{ title }}</span><span class="what">{{ note }}</span></span>
        <div class="row">
          <button v-for="b in buttons" :key="b.act" class="b" :class="b.cls" :data-act="b.act" :aria-label="b.label" @click="act(b.act)"
            @pointerenter="hint($event, b.label)" @pointerleave="tip = null">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path :d="ICONS[b.icon]" :fill="b.act === 'stop' ? 'currentColor' : undefined" /></svg><span v-if="look === 'card' && b.act !== 'mic'">{{ b.word }}</span>
          </button>
        </div>
        <div v-if="look === 'tab' && !view.gone" class="pic"><img v-if="view.pic" :src="view.pic" alt=""></div>
      </div>
      <button v-if="look === 'tab'" ref="tab" class="tab" :aria-label="t('sharing.title')" :aria-expanded="open" @click="press"><i class="dot"></i><span class="time">{{ time }}</span></button>
    </div>
    <span v-if="tip && look !== 'card'" class="tip" :style="{ left: `${tip.x}px`, top: `${tip.y}px` }">{{ tip.text }}</span>
  </div>
</template>

<style>
/* The macOS look: near-solid dark grey (Windows 10 has no frosted glass for such a window), a light hairline, round corners. The box is the
   window: room at the top for a tip, on the left for the shadow; a tab stands at its right edge, the screen's. */
:root { color-scheme: dark; --b: rgba(46, 46, 50, .96); --k: rgba(255, 255, 255, .15); --edge: rgba(255, 255, 255, .3); --stop: #e0382e; --go: #0a78e6; --red: #ff4040; --amber: #ffc02e; --ease: cubic-bezier(.25, 1, .35, 1); }
html, body { margin: 0; background: transparent; overflow: hidden; color: #fff; font: 13px/1.25 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; user-select: none; }
#box { width: max-content; position: absolute; top: 0; right: 0; box-sizing: border-box; filter: drop-shadow(0 0 .6px var(--edge)) drop-shadow(0 1px 1px rgba(0, 0, 0, .14)) drop-shadow(0 3px 5px rgba(0, 0, 0, .2)); }
button { all: unset; box-sizing: border-box; cursor: pointer; }
svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; flex: none; }
.time { font-variant-numeric: tabular-nums; }
.dot { width: 9px; height: 9px; border-radius: 50%; background: var(--red); flex: none; }
.warn .dot { background: var(--amber); }
.b { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; min-width: 32px; border-radius: 8px; background: var(--k); font-weight: 600; white-space: nowrap; }
.b:hover { filter: brightness(1.2); }
.b.stop { background: var(--stop); } .b.go { background: var(--go); } .b.off { color: #ff8d8d; }
.b:active { transform: scale(.95); }
.row { display: flex; gap: 6px; }
.pic { position: relative; flex: none; aspect-ratio: 16 / 9; overflow: hidden; background: #000; border-radius: 6px; }
.pic img { width: 100%; height: 100%; object-fit: contain; display: block; }
.words { display: grid; white-space: nowrap; font-weight: 600; } .what { font-weight: 400; font-size: 11.5px; opacity: .75; }
.tip { position: absolute; transform: translate(-50%, -100%); padding: 3px 8px; border-radius: 6px; background: #1c1c1f; font-size: 12px; white-space: nowrap; pointer-events: none; }

/* the tab with a narrow panel: laid out open all the time, the clip lets the tab alone through */
.tab#box { padding: 30px 0 16px 60px; } /* left: a tip over the first button is wider than it */
.tab .body { height: 48px; display: flex; align-items: center; background: var(--b); clip-path: inset(8px 0 8px var(--slid) round 12px 0 0 12px); transition: clip-path .36s var(--ease); }
.tab.open .body { clip-path: inset(0 0 0 0 round 13px 0 0 13px); }
.tab .more { display: flex; align-items: center; gap: 8px; padding-left: 9px; opacity: 0; transition: opacity .2s; }
.tab.open .more { opacity: 1; }
.tab .more .pic { width: 62px; }
.tab .tab { display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 11px; font-weight: 600; }

/* the tab with a card: the card stands past the screen's edge and slides in */
.card#box { padding: 14px 0 16px 14px; overflow: hidden; }
.card .body { display: flex; align-items: flex-start; transform: translateX(var(--slid)); transition: transform .38s var(--ease); }
.card.open .body { transform: none; }
.card .tab { width: 34px; height: 92px; margin-top: 16px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 9px; border-radius: 12px 0 0 12px; background: var(--b); font-weight: 600; }
.card .tab .time { writing-mode: vertical-rl; }
.card .more { width: 282px; box-sizing: border-box; padding: 9px; border-radius: 13px 0 0 13px; background: var(--b); }
.card .more .pic { border-radius: 8px; box-shadow: 0 0 0 2px #f22; } .card.warn .more .pic { box-shadow: 0 0 0 2px #ffb900; }
.veil { position: absolute; inset: 0; display: grid; place-items: center; background: rgba(0, 0, 0, .45); } .veil svg { width: 34px; height: 34px; }
.name { display: flex; align-items: center; gap: 7px; padding: 9px 3px 0; font-weight: 600; } .name > span:first-of-type { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.name .time { font-weight: 400; opacity: .75; }
.note { padding: 2px 3px 0; font-size: 12px; opacity: .75; }
.card .row { margin-top: 9px; } .card .b { flex: 1 1 auto; padding: 0 8px; } .card .b[data-act="mic"] { flex: 0 0 40px; }

/* the panel, always open: nearly out of sight while the mouse is elsewhere */
.panel#box { padding: 30px 16px 20px; transition: opacity .4s; }
.panel.idle:not(.warn) { opacity: .38; }
.panel .body { height: 60px; display: flex; align-items: center; border-radius: 16px; background: var(--b); }
.panel .more { display: flex; align-items: center; gap: 10px; padding: 0 12px 0 9px; }
.panel .more .pic { width: 78px; border-radius: 7px; }
.panel .words { min-width: 40px; }
.panel .line { width: 1px; height: 34px; background: var(--edge); }
.panel .b { width: 42px; height: 42px; }
@media (prefers-reduced-motion: reduce) { .body, .more, #box { transition: none !important; } }
</style>
