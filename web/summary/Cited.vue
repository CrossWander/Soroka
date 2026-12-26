<script setup lang="ts">
// A summary's text, or an answer's, with a link after each point to the message it comes from (Src.vue). The text is about Teams
// messages: text only, never HTML.
import { computed } from 'vue';
import { pieces } from './cited';
import Src from './Src.vue';
import type { Ref } from '../../src/shared/drafts';

const props = defineProps<{ text: string; refs?: Ref[] }>();
const parts = computed(() => pieces(props.text, props.refs));
</script>

<template><template v-for="(p, i) in parts" :key="i"><template v-if="typeof p === 'string'">{{ p }}</template><Src v-else :r="p" /></template></template>
