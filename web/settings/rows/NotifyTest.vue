<script setup lang="ts">
// A test card in the screen's corner, to see how notifications look.
import { invoke } from '../../shared/bridge';
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
</script>

<template>
  <Row :name="t('set.notify')"><button id="notifyTest" @click="invoke('notify:test')">{{ t('set.notifyTest') }}</button></Row>
</template>
