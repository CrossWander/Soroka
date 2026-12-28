<script setup lang="ts">
// The panel's head: its two tabs and ✕. The answers' panel: "Replies" with its mark (src/badge.ts: red with the count of cards
// waiting on the user's click, a dot for a result they asked for) and the summary, a page each: the other tab asks the app for
// its page. The mail's: the letters, with the unread ones counted in red, and the calendar (when there is one), both on one page
// (event tab).
import { ref } from 'vue';
import { invoke, on } from './bridge';
import { t, plural } from './i18n';
import type { Badge } from '../../src/shared/drafts';

const props = defineProps<{ tab: 'drafts' | 'summary' | 'notices' | 'calendar'; unread?: number; calendar?: boolean }>();
const emit = defineEmits<{ tab: [tab: 'notices' | 'calendar']; again: [] }>(); // again: the tab on screen pressed
const mail = props.tab === 'notices' || props.tab === 'calendar';
const mark = ref<Badge>({ red: 0, dot: false });
const count = async () => { mark.value = await invoke('drafts:badge'); };
if (!mail) { on('drafts', count); void count(); }
const go = (tab: 'drafts' | 'summary') => { if (tab !== props.tab) void invoke('panel:tab', tab); else emit('again'); };
</script>

<template>
  <header class="ptabs" role="tablist">
    <template v-if="mail">
      <button class="ptab" role="tab" :aria-selected="tab === 'notices'" :aria-label="unread ? `${t('notices.head')}, ${plural(unread, 'unread')}` : undefined" @click="emit('tab', 'notices')">{{ t('notices.head') }}<span v-if="unread" class="pbadge">{{ unread > 99 ? '99+' : unread }}</span></button>
      <button v-if="calendar" class="ptab" role="tab" :aria-selected="tab === 'calendar'" @click="emit('tab', 'calendar')">{{ t('cal.tab') }}</button>
    </template>
    <template v-else>
      <button class="ptab" role="tab" :aria-selected="tab === 'drafts'" @click="go('drafts')">{{ t('drafts.head') }}<span :class="mark.red ? 'pbadge' : 'pbadge dot'" :hidden="!mark.red && !mark.dot">{{ mark.red ? (mark.red > 9 ? '9+' : mark.red) : '' }}</span></button>
      <button class="ptab" role="tab" :aria-selected="tab === 'summary'" @click="go('summary')">{{ t('summary.tab') }}</button>
    </template>
    <button class="px" :title="t('drafts.hide')" :aria-label="t('drafts.hide')" @click="invoke('panel:close')">✕</button>
  </header>
</template>

<style>
.ptabs { flex: none; display: flex; align-items: flex-end; gap: 2px; padding: 6px 6px 0 10px; border-bottom: 1px solid var(--line); }
.ptab { font: 600 13px "Segoe UI", system-ui, sans-serif; color: var(--muted); background: none; border: 0; border-bottom: 2px solid transparent; border-radius: 0;
  padding: 7px 8px; display: flex; gap: 6px; align-items: center; cursor: pointer; }
.ptab:hover, .ptab[aria-selected="true"] { color: var(--fg); }
.ptab[aria-selected="true"] { border-bottom-color: var(--accent); }
.pbadge { background: #c4314b; color: #fff; border-radius: 9px; font-size: 10px; line-height: 14px; padding: 0 5px; }
.pbadge.dot { width: 8px; height: 8px; padding: 0; background: var(--accent); }
.px { margin-left: auto; align-self: center; background: none; border: 0; color: var(--muted); font-size: 14px; padding: 4px 8px; border-radius: 4px; cursor: pointer; }
.px:hover { color: var(--fg); }
/* at the window's top (web/shared/frame.ts): the head is the title bar there — it moves the window, as high as Teams' header,
   in the strip's colours (the caption buttons over its right end take them), clear of — ☐ ✕ */
.framed .ptabs { min-height: var(--frame-top); box-sizing: border-box; padding-right: calc(var(--frame-right) + 6px); app-region: drag; background: #ebebeb; }
.framed .ptab, .framed .px { app-region: no-drag; }
@media (prefers-color-scheme: dark) { .framed .ptabs { background: #1f1f1f; } }
</style>
