<script setup lang="ts">
// The keyboard shortcuts of the Teams window; the AI's two only with a ready AI; a call's two, the user's own (CallKey.vue).
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import { aiReady } from '../store';
import CallKey from './CallKey.vue';
</script>

<template>
  <Row :name="t('set.keySummary')"><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>S</kbd></Row>
  <Row :name="t('set.keyReply')" :hidden="!aiReady"><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>R</kbd></Row>
  <Row :name="t('set.keyImprove')" :hidden="!aiReady"><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>I</kbd></Row>
  <Row :name="t('set.keyRefresh')"><kbd>F5</kbd></Row>
  <Row :name="t('set.keyZoom')"><kbd>Ctrl</kbd><kbd>+</kbd><kbd>−</kbd><kbd>0</kbd></Row>
  <CallKey setting="micKey" :name="t('set.keyMic')" />
  <CallKey setting="cameraKey" :name="t('set.keyCamera')" />
  <div class="note">{{ t('set.keysNote') }}</div>
</template>
