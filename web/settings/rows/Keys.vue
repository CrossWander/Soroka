<script setup lang="ts">
// The keyboard shortcuts of the Teams window; the AI's two only with a ready AI.
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import { aiReady } from '../store';
</script>

<template>
  <Row :name="t('set.keySummary')"><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>S</kbd></Row>
  <Row :name="t('set.keyReply')" :hidden="!aiReady"><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>R</kbd></Row>
  <Row :name="t('set.keyImprove')" :hidden="!aiReady"><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>I</kbd></Row>
  <Row :name="t('set.keyRefresh')"><kbd>F5</kbd></Row>
  <Row :name="t('set.keyMic')"><kbd>Win</kbd><kbd>Alt</kbd><kbd>K</kbd></Row>
  <div class="note">{{ t('set.keysNote') }}</div>
</template>
