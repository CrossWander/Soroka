<script setup lang="ts">
// The mail's calendar, the second tab behind ✉: a month with a dot for each meeting, the picked day's meetings under it. The app
// reads a month as it is shown (src/calendar.ts); the page asks for it again when a read ends (read) and every 30 s, for the clock
// too: what is over, what goes on, where Join is.
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import { dayAfter, monthDays, onDay, SOON, type Meeting, type Month } from '../../src/shared/calendar';
import type { MailBox } from '../../src/shared/mail';
import { invoke } from '../shared/bridge';
import { dayLabel, dayOf, hm } from '../shared/day';
import { locale, plural, t } from '../shared/i18n';
import Foot from './Foot.vue';

const props = defineProps<{ read: number; boxes: MailBox[] }>(); // read: grows as the app has read a month; boxes: the ones with a calendar
const now = ref(Date.now());
const today = computed(() => new Date(now.value).setHours(0, 0, 0, 0));
const picked = ref(today.value);
const shown = ref({ year: new Date().getFullYear(), month: new Date().getMonth() });
const data = ref<Month>();
async function get() {
  const at = shown.value, got = await invoke('calendar:get', at.year, at.month);
  if (at === shown.value) data.value = got; // another month is on screen by now
}
watch(shown, () => { data.value = undefined; void get(); }, { immediate: true });
watch(() => props.read, get);
const clock = setInterval(() => { now.value = Date.now(); void get(); }, 30_000);
onUnmounted(() => clearInterval(clock));

function pick(day: number) {
  const d = new Date(day), year = d.getFullYear(), month = d.getMonth();
  picked.value = day;
  if (year !== shown.value.year || month !== shown.value.month) shown.value = { year, month };
}
watch(today, (day, before) => { if (picked.value === before) pick(day); }); // left open over midnight
function turn(by: number) {
  const first = new Date(shown.value.year, shown.value.month + by, 1), d = new Date(today.value);
  pick(first.getMonth() === d.getMonth() && first.getFullYear() === d.getFullYear() ? today.value : first.getTime());
}
const grid = ref<HTMLElement>();
async function move(e: KeyboardEvent) {
  const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
  if (!by) return;
  e.preventDefault();
  const d = new Date(picked.value);
  pick(d.setDate(d.getDate() + by));
  await nextTick();
  grid.value?.querySelector<HTMLElement>('.pick')?.focus();
}

const long = (day: number, o: Intl.DateTimeFormatOptions) => new Date(day).toLocaleDateString(locale(), o);
const week = monthDays(2026, 11).slice(0, 7).map(day => long(day, { weekday: 'short' }));
const title = computed(() => { // the month alone: with the year uk and ru add «р.», «г.»
  const { year, month } = shown.value, name = long(new Date(year, month, 1).getTime(), { month: 'long' });
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`;
});
const on = (day: number) => (data.value?.meetings ?? []).filter(m => onDay(m, day));
const days = computed(() => monthDays(shown.value.year, shown.value.month).map((at, i) => ({ at, count: on(at).length, read: data.value?.read[i] ?? 0, out: new Date(at).getMonth() !== shown.value.month })));
const read = computed(() => days.value.find(d => d.at === picked.value)?.read ?? 0); // when the picked day was, 0 never
const count = (n: number) => plural(n, 'meet');
const name = (d: { at: number; count: number; read: number }) => long(d.at, { day: 'numeric', month: 'long' }) + (!d.read ? `, ${t('cal.unread')}` : d.count ? `, ${count(d.count)}` : '');
const list = computed(() => on(picked.value).map(m => ({ ...m, ...hours(m, picked.value), past: m.end <= now.value && picked.value === today.value, on: !m.allDay && m.start <= now.value && now.value < m.end, soon: joins(m) })));
// Its hours on that day; of several days, only those the day has: «10:00 …», «… 18:00», all day between. One past midnight is
// told whole on the day it starts
function hours(m: Meeting, day: number) {
  const first = m.start >= day, ends = m.end < dayAfter(day) || first && m.end - m.start < 86_400_000;
  return m.allDay || !first && !ends ? {} : { from: first ? hm(m.start) : '…', to: ends ? hm(m.end) : '…' };
}
const joins = (m: Meeting) => m.join && !m.allDay && now.value >= m.start - SOON && now.value < m.end;
const heading = computed(() => `${dayLabel(picked.value)}, ${long(picked.value, { weekday: 'long' })}${read.value && list.value.length ? ` · ${count(list.value.length)}` : ''}`);
const note = computed(() => { // «no meetings» is said only of a day that was read
  const d = data.value;
  return !d ? '' : read.value ? (list.value.length ? '' : t('cal.none')) : d.failed === 'refused' ? t('mail.refused') : d.failed ? t('mail.notRead') : t('cal.reading');
});
const foot = computed(() => {
  const d = data.value;
  return !d ? '' : read.value ? t('cal.at', { t: (dayOf(read.value) === dayOf(now.value) ? '' : `${dayLabel(read.value)} `) + hm(read.value) }) : d.failed ? t('cal.old') : t('cal.reading');
});
</script>

<template>
  <div class="cal">
    <div class="nav">
      <button class="turn" :title="t('cal.prev')" :aria-label="t('cal.prev')" @click="turn(-1)">‹</button>
      <h2 aria-live="polite">{{ title }}</h2>
      <button class="turn" :title="t('cal.next')" :aria-label="t('cal.next')" @click="turn(1)">›</button>
      <button class="link" @click="pick(today)">{{ t('quick.today') }}</button>
    </div>
    <div ref="grid" class="grid" @keydown="move">
      <span v-for="w in week" :key="w" class="wd" aria-hidden="true">{{ w }}</span>
      <button v-for="d in days" :key="d.at" :class="['cell', { out: d.out, today: d.at === today, pick: d.at === picked }]" :tabindex="d.at === picked ? 0 : -1"
        :aria-label="name(d)" :aria-current="d.at === today ? 'date' : undefined" :aria-pressed="d.at === picked" @click="pick(d.at)">
        <b>{{ new Date(d.at).getDate() }}</b><span class="dots"><u v-for="i in Math.min(d.count, 3)" :key="i" /><s v-if="d.count > 3">+{{ d.count - 3 }}</s></span>
      </button>
    </div>
    <div class="meets">
      <h3 class="day">{{ heading }}</h3>
      <p class="none" role="status">{{ note }}</p>
      <div v-for="m in list" :key="m.id" :class="['meet', { past: m.past, on: m.on }]">
        <span class="tm"><template v-if="!m.from">{{ t('cal.allDay') }}</template><template v-else><b>{{ m.from }}</b> <i>{{ m.to }}</i></template></span>
        <span class="mt"><b>{{ m.title }}</b><i v-if="m.place || m.box || m.on">{{ [m.place, m.box, m.on && t('cal.on')].filter(Boolean).join(' · ') }}</i></span>
        <button v-if="m.soon" class="join" @click="invoke('calendar:join', m.id)">{{ t('mail.join') }}</button>
      </div>
    </div>
  </div>
  <Foot :text="foot" :boxes="boxes" />
</template>

<style>
.cal { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.cal button { font: inherit; border: 0; background: none; color: inherit; cursor: pointer; }
.nav { flex: none; display: flex; align-items: center; gap: 2px; padding: 8px 14px 4px 10px; }
.nav h2 { font-size: 14px; font-weight: 600; margin: 0 4px; }
.nav .turn { color: var(--muted); font-size: 18px; line-height: 24px; width: 28px; padding: 0 0 3px; border-radius: 4px; }
.nav .turn:hover { color: var(--fg); background: var(--chip); }
.nav .link { margin-left: auto; padding: 2px 0; color: var(--accent); font-size: 12px; }
.nav .link:hover { text-decoration: underline; }
.grid { flex: none; display: grid; grid-template-columns: repeat(7, 1fr); padding: 0 10px 6px; border-bottom: 1px solid var(--line); }
.wd { text-align: center; font-size: 11px; color: var(--muted); padding: 2px 0 4px; }
.cal .cell { height: 42px; padding: 0; display: flex; flex-direction: column; align-items: center; font-size: 13px; border-radius: 8px; }
.cell b { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; font-weight: 400; }
.cell:nth-child(7n) b, .cell:nth-child(7n - 1) b, .cell.out b { color: var(--muted); }
.cell.out { opacity: .55; }
.cell:hover b { background: var(--chip); }
.cell.pick b { box-shadow: inset 0 0 0 1.5px var(--accent); color: var(--fg); }
.cell.today b { background: var(--accent); color: var(--on-accent); font-weight: 700; }
.cell.today.pick b { box-shadow: none; }
.cell:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.dots { display: flex; gap: 3px; height: 5px; margin-top: 2px; }
.dots u { width: 5px; height: 5px; border-radius: 50%; background: var(--accent); }
.dots s { text-decoration: none; font-size: 10px; line-height: 5px; font-weight: 600; color: var(--accent); }
.meets { flex: 1; min-height: 0; overflow-y: auto; padding: 0 8px 6px; scrollbar-width: thin; }
.meets .day { margin: 10px 6px 6px; }
.none { color: var(--muted); margin: 6px; font-size: 13px; }
.none:empty { margin: 0; }
.meet { display: flex; align-items: center; gap: 10px; min-height: 34px; padding: 7px 8px; border-radius: 8px; }
.meet i { font-style: normal; color: var(--muted); font-size: 12px; }
.meet b { font-weight: 600; }
.tm { flex: none; width: 38px; display: flex; flex-direction: column; color: var(--muted); font-size: 12px; line-height: 1.35; }
.tm b { color: var(--fg); font-size: 13px; }
.mt { flex: 1; min-width: 0; align-self: stretch; display: flex; flex-direction: column; justify-content: center; border-left: 3px solid var(--accent); border-radius: 2px; padding-left: 10px; }
.mt b, .mt i { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.meet.past { opacity: .55; }
.meet.past .mt { border-color: var(--muted); }
.meet.on { background: var(--chip); }
.cal .join { flex: none; border-radius: 6px; background: var(--accent); color: var(--on-accent); font-size: 12.5px; font-weight: 600; padding: 6px 10px; }
.cal .join:hover { filter: brightness(1.08); }
/* too low for the month and a day's meetings: they scroll together */
@media (max-height: 520px) { .cal { display: block; overflow-y: auto; scrollbar-width: thin; } .meets { overflow: visible; } }
</style>
