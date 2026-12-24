<script setup lang="ts">
// The mail's list (src/notices.ts) in Gmail's way: the letters and meetings of the last 7 days, newest first under their day; a
// letter not read yet is bold, as in the mailbox. A click opens the letter or the meeting. The app sends the lines without their
// links and gets an id back. Its second tab is the mail's calendar (Calendar.vue), while a mailbox with one is connected; it is the
// first to be seen while none has letters.
import { computed, ref } from 'vue';
import type { MailBox } from '../../src/shared/mail';
import type { Notice } from '../../src/shared/notices';
import { initials, colour } from '../shared/avatar';
import { invoke, on } from '../shared/bridge';
import { dayLabel, dayOf, hm } from '../shared/day';
import { t } from '../shared/i18n';
import PanelHead from '../shared/PanelHead.vue';
import Calendar from './Calendar.vue';
import Foot from './Foot.vue';

const tab = ref<'notices' | 'calendar'>(); // the one picked; none yet: the letters, where there are any
const read = ref(0); // the app has read a month: the calendar asks again
on('calendar', () => { read.value++; });
const magpie = new URLSearchParams(location.search).get('magpie');
const list = ref<Notice[]>(), boxes = ref<MailBox[]>([]), known = ref(false); // known: which mailboxes there are
const load = async () => { [list.value, boxes.value] = await Promise.all([invoke('notices:get'), invoke('mail:login')]); known.value = true; };
on('notices', what => { if (what === 'open') tab.value = undefined; void load(); }); // ✉ always brings the letters
void load();
const calendar = computed(() => known.value && (!boxes.value.length || boxes.value.some(b => b.calendar))); // none: its own words say why
const letters = computed(() => !boxes.value.length || boxes.value.some(b => b.letters));
const view = computed(() => (!calendar.value ? 'notices' : tab.value ?? (letters.value ? 'notices' : 'calendar')));
const days = computed(() => {
  const by: Notice[][] = [];
  for (const n of list.value ?? []) { if (by.length && dayOf(by.at(-1)![0]!.at) === dayOf(n.at)) by.at(-1)!.push(n); else by.push([n]); }
  return by;
});
const unread = computed(() => (list.value ?? []).filter(n => n.unread).length);
const label = (n: Notice) => (n.unread ? `${t('notices.unread')}: ${[n.title, n.text, n.box, hm(n.at)].filter(Boolean).join(', ')}` : undefined);
</script>

<template>
  <PanelHead :tab="view" :unread="unread" :calendar="calendar" @tab="tab = $event" />
  <Calendar v-if="view === 'calendar'" :read="read" :boxes="boxes.filter(b => b.calendar)" />
  <template v-else>
  <div class="scroll">
    <p v-if="list && !list.length" class="empty"><img v-if="magpie" class="magpie" :src="magpie" alt="">{{ t('notices.empty') }}</p>
    <section v-for="day in days" :key="dayOf(day[0]!.at)">
      <h2 class="day">{{ dayLabel(day[0]!.at) }}</h2>
      <component :is="n.opens ? 'button' : 'div'" v-for="n in day" :key="n.id" :class="['line', { unread: n.unread }]" :aria-label="label(n)" @click="n.opens && invoke('notices:open', n.id)">
        <span v-if="n.kind === 'letter'" class="av" :style="colour(n.title)" aria-hidden="true">{{ initials(n.title) }}</span>
        <span v-else class="av cal"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg></span>
        <span class="row"><span class="who">{{ n.title }}</span><span class="when"><span v-if="n.box">{{ n.box }}</span><time>{{ n.box ? ' · ' : '' }}{{ hm(n.at) }}</time></span></span>
        <span v-if="n.text" class="what">{{ n.text }}</span>
        <span v-if="n.words" class="what words">{{ n.words }}</span>
      </component>
    </section>
  </div>
  <Foot :text="t(boxes.length > 1 && boxes.some(b => b.page) ? 'mail.openIn' : 'notices.days')" :boxes="boxes" />
  </template>
</template>

<style>
/* The mail's list, on the right of the Teams page: its line on the left, its head (PanelHead.vue) on top */
html, body { height: 100%; }
body { margin: 0; display: flex; flex-direction: column; background: var(--bg); color: var(--fg); font: 14px/1.4 "Segoe UI", system-ui, sans-serif; border-left: 1px solid var(--line); box-sizing: border-box; }
.scroll { flex: 1; overflow-y: auto; padding: 0 6px 6px; scrollbar-width: thin; }
.empty { color: var(--muted); text-align: center; margin: 40px 20px; }
.day { color: var(--muted); font-size: 12px; font-weight: 600; margin: 10px 8px 4px; }
.line { display: block; width: 100%; box-sizing: border-box; position: relative; min-height: 50px; padding: 7px 8px 8px 53px; border: 0; border-radius: 8px; background: none; color: var(--muted); font: inherit; text-align: left; }
button.line { cursor: pointer; }
button.line:hover { background: var(--chip); }
.av { position: absolute; left: 8px; top: 9px; width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; font-size: 12.5px; font-weight: 600; } /* its colours: web/shared/avatar.ts */
.av.cal { background: var(--chip); color: var(--accent); }
.av svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linejoin: round; stroke-linecap: round; }
.row { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.when { flex: none; max-width: 55%; display: flex; font-size: 12px; } /* whose, when there are several mailboxes, and the time, always whole */
.when span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.when time { flex: none; white-space: pre; }
.who, .what { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.what { display: block; font-size: 13px; }
.line.unread .who { color: var(--fg); font-weight: 700; } /* in the mailbox itself */
.line.unread .what:not(.words) { color: var(--fg); font-weight: 600; }
.line.unread .when { color: var(--accent); font-weight: 600; }
</style>
