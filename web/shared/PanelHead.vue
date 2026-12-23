<script setup lang="ts">
// The panel's head, the same on both of its tabs (the mail's list has a title of its own instead: beside Windows' buttons a third
// tab did not fit): the two tabs, "Replies" with its mark (src/badge.ts: red with the count of
// cards waiting on the user's click, a dot for a result they asked for), and ✕. The other tab asks the app for its page.
import { ref } from 'vue';
import { invoke, on } from './bridge';
import { t, plural } from './i18n';
import type { Badge } from '../../src/shared/drafts';

const props = defineProps<{ tab: 'drafts' | 'summary' | 'notices'; unread?: number }>(); // unread: the mail's, beside its title
const mark = ref<Badge>({ red: 0, dot: false });
const count = async () => { mark.value = await invoke('drafts:badge'); };
if (props.tab !== 'notices') { on('drafts', count); void count(); }
const go = (tab: 'drafts' | 'summary') => { if (tab !== props.tab) void invoke('panel:tab', tab); };
</script>

<template>
  <header v-if="tab === 'notices'" class="ptabs"><h1 class="ptab here">{{ t('notices.head') }}</h1><span v-if="unread" class="pcount">{{ plural(unread, 'unread') }}</span><button class="px" :title="t('drafts.hide')" :aria-label="t('drafts.hide')" @click="invoke('panel:close')">✕</button></header>
  <header v-else class="ptabs" role="tablist">
    <button class="ptab" role="tab" :aria-selected="tab === 'drafts'" @click="go('drafts')">{{ t('drafts.head') }}<span :class="mark.red ? 'pbadge' : 'pbadge dot'" :hidden="!mark.red && !mark.dot">{{ mark.red ? (mark.red > 9 ? '9+' : mark.red) : '' }}</span></button>
    <button class="ptab" role="tab" :aria-selected="tab === 'summary'" @click="go('summary')">{{ t('summary.tab') }}</button>
    <button class="px" :title="t('drafts.hide')" :aria-label="t('drafts.hide')" @click="invoke('panel:close')">✕</button>
  </header>
</template>

<style>
.ptabs { flex: none; display: flex; align-items: flex-end; gap: 2px; padding: 6px 6px 0 10px; border-bottom: 1px solid var(--line); }
.ptab { font: 600 13px "Segoe UI", system-ui, sans-serif; color: var(--muted); background: none; border: 0; border-bottom: 2px solid transparent; border-radius: 0;
  padding: 7px 8px; display: flex; gap: 6px; align-items: center; cursor: pointer; }
.ptab:hover, .ptab[aria-selected="true"], .ptab.here { color: var(--fg); }
.ptab[aria-selected="true"], .ptab.here { border-bottom-color: var(--accent); }
.ptab.here { margin: 0; cursor: default; }
.pcount { padding: 7px 4px 9px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted); font-size: 12px; }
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
