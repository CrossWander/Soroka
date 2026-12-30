<script setup lang="ts">
// The tray icon's own panel (the user's pick of 2026-12-30): what cannot wait, the status in Teams, four tiles, the last notifications. The
// window is higher than the card, which stands at the taskbar's end of it; a press on the clear part closes it, as a press beside a menu does.
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { invoke } from '../shared/bridge';
import { t } from '../shared/i18n';
import { STATUSES, statusLook, type StatusPick } from '../../src/shared/status';
import type { TrayAct } from '../../src/shared/windows';
import { view } from './view';

const from = new URLSearchParams(location.search), icon = from.get('icon') ?? '', top = from.has('top');
const FEW = 3; // notifications in sight
const card = ref<HTMLElement>(), statusRow = ref<HTMLElement>();
const open = ref<'' | 'status' | 'recent'>(''); // one list at a time: with both the card is higher than a small screen
const picking = ref<StatusPick | ''>(''), failed = ref(false);
const status = computed(() => statusLook(view.value?.status ?? null));
const recent = computed(() => (open.value === 'recent' ? view.value!.recent : view.value!.recent.slice(0, FEW)));
const act = (what: TrayAct) => void invoke('tray:act', what).catch(() => {});

const tiles = computed(() => {
  const v = view.value!;
  return [
    { act: 'drafts', name: t('tray.drafts'), note: v.count ? t('tray.draftsN', { n: v.count }) : t('tray.draftsNone'), lit: v.count > 0, off: false },
    { act: v.quiet ? 'quietOff' : 'quiet', name: t('tray.quiet'), note: v.quiet ? t('tray.quietOn', { time: v.quiet }) : t('tray.quietHour'), lit: !!v.quiet, off: false },
    { act: 'summary', name: t('tray.summary'), note: t('tray.summaryOf'), lit: false, off: !v.ready },
    { act: 'nest', name: t('tray.nest'), note: t('tray.nestOf'), lit: false, off: !v.ready },
  ] satisfies { act: TrayAct; name: string; note: string; lit: boolean; off: boolean }[];
});

async function pick(what: StatusPick) {
  if (picking.value) return;
  picking.value = what; failed.value = false;
  try { await invoke('tray:status', what); fold(); } catch { failed.value = true; } finally { picking.value = ''; }
}
function fold() { open.value = ''; void nextTick(() => statusRow.value?.focus({ preventScroll: true })); }
function unfold() { open.value = 'recent'; void nextTick(() => card.value!.querySelector<HTMLElement>(`.recent button:nth-of-type(n + ${FEW + 1}):enabled`)?.focus()); } // the pressed button is gone
watch(open, () => { failed.value = false; });

function keys(e: KeyboardEvent) {
  if (e.key === 'Escape') return open.value ? fold() : act('close');
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  const all = [...card.value!.querySelectorAll<HTMLElement>('button:not(:disabled)')], at = all.indexOf(document.activeElement as HTMLElement);
  all[at < 0 ? (step > 0 ? 0 : all.length - 1) : (at + step + all.length) % all.length]?.focus();
}
onMounted(async () => {
  addEventListener('keydown', keys);
  addEventListener('pointerdown', e => { if (!card.value?.contains(e.target as Node)) act('close'); });
  await nextTick();
  void invoke('tray:ready');
});

// as Teams draws them: a colour and a mark in it
const MARKS: Record<(typeof STATUSES)[number], string> = { Available: 'M3.4 6.2l1.8 1.8 3.4-3.7', Busy: '', DoNotDisturb: 'M3.4 6h5.2', BeRightBack: 'M6 3.2V6l1.9 1.2', Away: 'M6 3.2V6l1.9 1.2', Offline: 'M4.3 4.3l3.4 3.4M7.7 4.3L4.3 7.7' };
</script>

<template>
  <div v-if="view" ref="card" class="card" :class="{ top }" role="dialog" aria-label="Soroka">
    <button class="head" @click="act('open')">
      <img :src="icon" alt=""><span class="words"><b>{{ view.head }}</b><small>{{ view.mode }}</small></span><span class="go">{{ t('tray.openShort') }}</span>
    </button>

    <button v-for="a in view.alerts" :key="a.act" class="alert" @click="act(a.act)">{{ a.label }}</button>

    <div v-if="view.ready" class="status">
      <button ref="statusRow" class="line" :aria-expanded="open === 'status'" :aria-label="`${t('tray.status')}: ${status ? t(status.key) : t('tray.statusNone')}`" @click="open = open === 'status' ? '' : 'status'">
        <svg v-if="status" class="mark" :class="status.dot" viewBox="0 0 12 12"><circle cx="6" cy="6" r="5.5" /><path :d="MARKS[status.dot]" /></svg>
        <span class="name">{{ status ? t(status.key) : t('tray.statusNone') }}</span>
        <svg class="turn" viewBox="0 0 12 12"><path d="M3 4.5l3 3 3-3" /></svg>
      </button>
      <template v-if="open === 'status'">
        <button v-for="s in STATUSES" :key="s" class="line" :aria-pressed="status?.dot === s" :data-status="s" @click="pick(s)">
          <svg class="mark" :class="s" viewBox="0 0 12 12"><circle cx="6" cy="6" r="5.5" /><path :d="MARKS[s]" /></svg>
          <span class="name">{{ t(`set.status.${s}`) }}</span>
          <span v-if="picking === s" class="spin"></span><svg v-else-if="status?.dot === s" class="turn" viewBox="0 0 12 12"><path d="M2.5 6.5l2.5 2.5 4.5-5.5" /></svg>
        </button>
        <button class="line reset" data-status="reset" @click="pick('reset')">
          <svg class="mark" viewBox="0 0 16 16"><path d="M2.5 8a5.5 5.5 0 1 0 1.7-4M2.5 1.5v3h3" /></svg><span class="name">{{ t('set.status.reset') }}</span><span v-if="picking === 'reset'" class="spin"></span>
        </button>
        <p v-if="failed" class="failed" role="alert">{{ t('tray.statusFailed') }}</p>
      </template>
    </div>

    <div class="tiles">
      <button v-for="x in tiles" :key="x.name" class="tile" :class="{ lit: x.lit }" :disabled="x.off" :data-act="x.act" @click="act(x.act)"><b>{{ x.name }}</b><small>{{ x.note }}</small></button>
    </div>

    <div class="recent">
      <h2>{{ t('tray.recent') }}</h2>
      <p v-if="!recent.length" class="none">{{ t('tray.none') }}</p>
      <button v-for="r in recent" :key="r.at" class="line" :disabled="!r.open" @click="invoke('tray:recent', r.at).catch(() => {})"><span class="time">{{ r.time }}</span><span class="name">{{ r.title }}</span></button>
      <button v-if="open !== 'recent' && view.recent.length > FEW" class="line more" @click="unfold">{{ t('tray.more', { n: view.recent.length - FEW }) }}</button>
    </div>

    <div class="foot">
      <button class="line name" @click="act('settings')">{{ t('tray.settings') }}</button>
      <button class="line" @click="act('guide')">{{ t('tray.guide') }}</button>
      <button class="line" :aria-label="t('tray.reload')" data-act="reload" @click="act('reload')"><svg class="mark" viewBox="0 0 16 16"><path d="M13.5 8a5.5 5.5 0 1 1-1.7-4M13.5 1.5v3h-3" /></svg></button>
      <button class="line" @click="act('quit')">{{ t('tray.quit') }}</button>
    </div>
  </div>
</template>

<style>
:root { --card: #f9f9f9; --edge: rgba(0, 0, 0, .14); --tile: #ececf0; --lit: #5b5fc7; --alert: #8a4b00; --alert-bg: #ffe9cc; }
@media (prefers-color-scheme: dark) { :root { --card: #2b2b2b; --edge: rgba(255, 255, 255, .16); --tile: #383838; --lit: #4f52b2; --alert: #ffb86b; --alert-bg: #4a3517; } }
html, body { height: 100%; background: transparent; overflow: hidden; user-select: none; font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; }
body { display: flex; flex-direction: column; justify-content: flex-end; }
/* the margin is the shadow's reach: wider, it is cut at the window's edge, a hard line on a light screen */
.card { margin: 12px 16px 14px; padding: 8px; min-height: 0; overflow-y: auto; scrollbar-width: thin; display: flex; flex-direction: column; gap: 8px; border-radius: 12px; background: var(--card); border: 1px solid var(--edge); box-shadow: 0 3px 10px rgba(0, 0, 0, .22); }
.card.top { margin: 6px 16px 20px; margin-bottom: auto; }
.card button { border: 0; background: none; border-radius: 6px; text-align: left; }
.card button:focus-visible { outline-offset: -2px; }
.card button:hover:not(:disabled) { background: var(--hover); }
b { font-weight: 600; } small { font-size: 12px; color: var(--muted); }
b, small, .name { display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
svg { flex: none; fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; }

.head { display: flex; align-items: center; gap: 10px; padding: 6px 8px; flex: none; }
.head img { width: 30px; height: 30px; }
.words { flex: 1; min-width: 0; line-height: 18px; } .words * { white-space: normal; }
.go { color: var(--accent); font-size: 13px; }
.card .alert { flex: none; height: 38px; padding: 0 12px; border-radius: 8px; background: var(--alert-bg); color: var(--alert); font-weight: 600; }
.card .alert:hover:not(:disabled), .card .tile:hover:not(:disabled) { filter: brightness(1.08); }
.card .alert:hover:not(:disabled) { background: var(--alert-bg); }

.line { display: flex; align-items: center; gap: 10px; width: 100%; height: 32px; padding: 0 8px; flex: none; }
.line .name { flex: 1; }
.line[disabled] { opacity: 1; color: var(--muted); }
.mark { width: 14px; height: 14px; }
.mark circle { stroke: none; }
.mark.Available circle { fill: #13a10e; } .mark.Busy circle, .mark.DoNotDisturb circle { fill: #d13438; } .mark.BeRightBack circle, .mark.Away circle { fill: #e19a00; }
.mark:not(.Offline) circle + path { stroke: #fff; } .mark.Offline { color: var(--muted); } .mark.Offline circle { stroke: currentColor; r: 5.2px; }
.turn { width: 12px; height: 12px; color: var(--muted); }
.status { flex: none; border: 1px solid var(--line); border-radius: 8px; }
.status [aria-expanded="true"] { border-radius: 6px 6px 0 0; box-shadow: 0 1px var(--line); margin-bottom: 1px; }
.status [aria-expanded="true"] .turn { transform: rotate(180deg); }
.status .reset { box-shadow: 0 -1px var(--line); margin-top: 1px; border-radius: 0 0 6px 6px; }
.failed { margin: 0; padding: 6px 8px 8px; font-size: 12px; color: var(--warn); }

.tiles { flex: none; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.card .tile, .card .tile:hover:not(:disabled) { height: 54px; padding: 0 12px; border-radius: 8px; background: var(--tile); line-height: 18px; }
.card .tile.lit, .card .tile.lit:hover:not(:disabled) { background: var(--lit); color: #fff; } .tile.lit small { color: inherit; }

.recent { min-height: 54px; overflow-y: auto; scrollbar-width: thin; }
.recent h2 { margin: 0; padding: 2px 8px; font-size: 12px; font-weight: 400; color: var(--muted); }
/* no title tip for a cut name: Chromium draws tips in a window of their own, which the viewers of a share see */
.recent .time ~ .name { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; line-height: 17px; }
.recent .line { height: auto; min-height: 32px; padding: 4px 8px; }
.recent .none { margin: 0; padding: 4px 8px; }
.time { font-variant-numeric: tabular-nums; color: var(--muted); }
.card .more { color: var(--accent); font-size: 13px; }
.foot { flex: none; display: flex; gap: 2px; border-top: 1px solid var(--line); padding-top: 6px; font-size: 13px; }
.foot .line { width: auto; } .foot .name { flex: 1; }
</style>
