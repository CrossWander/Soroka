<script setup lang="ts">
// A message's link: who wrote it and when; a press opens its chat in Teams there (a channel's: its post), the panel stays.
import { computed } from 'vue';
import { invoke } from '../shared/bridge';
import { t, plural, locale } from '../shared/i18n';
import { label, tip } from './cited';
import type { Ref } from '../../src/shared/drafts';

const { r } = defineProps<{ r: Omit<Ref, 'at'> }>();
const waits = computed(() => (r.wait ? ` · ${t('summary.waits', { days: plural(r.wait, 'days') })}` : '')); // an open question
const say = computed(() => t(r.who === undefined ? 'summary.openAtTime' : r.post ? 'summary.openAtPost' : 'summary.openAt', tip(r, t('dg.me'), locale())) + waits.value);
</script>

<template><button type="button" class="src" :title="say" :aria-label="say" @click="invoke('summary:open', r.chat, r.mid, ...(r.post ? [r.post] : []))">{{ label(r, t('dg.me'), locale()) }}{{ waits }}</button></template>
