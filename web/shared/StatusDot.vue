<script setup lang="ts">
// A state with its dot (ok, warn, or none: not known yet); the title has it whole where the row cuts it.
defineProps<{ text: string; tone?: '' | 'ok' | 'warn' }>();
</script>

<template><span :title="text"><span :class="['dot', tone]"></span>{{ text }}</span></template>
