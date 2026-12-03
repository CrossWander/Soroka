<script setup lang="ts">
// Teams' own picture of a reaction, by its id, so it looks as in Teams; offline, the font's glyph.
import { ref } from 'vue';

defineProps<{ id: string; glyph: string }>();
const failed = ref(false);
</script>

<template>
  <img v-if="!failed" :alt="glyph" loading="lazy" :src="`https://teams.public.onecdn.static.microsoft/evergreen-assets/personal-expressions/v2/assets/emoticons/${id}/default/30_f.png`" @error="failed = true">
  <template v-else>{{ glyph }}</template>
</template>
