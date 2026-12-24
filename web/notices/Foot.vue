<script setup lang="ts">
// The foot of the letters and of the calendar: a word on the left, on the right the mailboxes that have a page to open, by their
// names when several are connected.
import type { MailBox } from '../../src/shared/mail';
import { invoke } from '../shared/bridge';
import { t } from '../shared/i18n';

defineProps<{ text: string; boxes: MailBox[] }>();
</script>

<template>
  <footer class="foot">
    <span>{{ text }}</span>
    <button v-for="b in boxes.filter(b => b.page)" :key="b.id" :title="boxes.length > 1 ? `${t('mail.openBox')}: ${b.name}` : undefined" @click="invoke('mail:open', b.id)">{{ boxes.length > 1 ? b.name : t('mail.openBox') }}</button>
  </footer>
</template>

<style>
.foot { flex: none; display: flex; flex-wrap: wrap; gap: 4px 16px; border-top: 1px solid var(--line); padding: 8px 14px; color: var(--muted); font-size: 12px; }
.foot span { flex: 1 0 auto; }
.foot button { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border: 0; padding: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; }
.foot button:hover { text-decoration: underline; }
</style>
