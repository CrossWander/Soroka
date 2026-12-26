<script setup lang="ts">
// A summary's text, or an answer's, with a link after each point to the message it comes from: a press opens its chat in Teams there (a channel's: its post),
// the panel stays. The text is about Teams messages: text only, never HTML.
import { computed } from 'vue';
import { invoke } from '../shared/bridge';
import { t, plural, locale } from '../shared/i18n';
import { label, pieces, tip } from './cited';
import type { Ref } from '../../src/shared/drafts';

const props = defineProps<{ text: string; refs?: Ref[] }>();
const parts = computed(() => pieces(props.text, props.refs));
const waits = (r: Ref) => (r.wait ? ` · ${t('summary.waits', { days: plural(r.wait, 'days') })}` : ''); // an open question
const say = (r: Ref) => t(r.who === undefined ? 'summary.openAtTime' : r.post ? 'summary.openAtPost' : 'summary.openAt', tip(r, t('dg.me'), locale())) + waits(r);
</script>

<template><template v-for="(p, i) in parts" :key="i"><template v-if="typeof p === 'string'">{{ p }}</template><button v-else type="button" class="src" :title="say(p)" :aria-label="say(p)" @click="invoke('summary:open', p.chat, p.mid, ...(p.post ? [p.post] : []))">{{ label(p, t('dg.me'), locale()) }}{{ waits(p) }}</button></template></template>
