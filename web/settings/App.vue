<script setup lang="ts">
// The settings, as Teams' and Windows 11's own: the sections on the left, one of them on the right; a layer over the Teams
// page (src/main.ts showSettings). Esc and ✕ close it; ?at=<section> opens that one (the guide's "how to connect" → ai).
import { computed, nextTick, ref, type Component } from 'vue';
import { SCHEMA, type Entry } from '../../src/shared/settings';
import { invoke } from '../shared/bridge';
import { t } from '../shared/i18n';
import SettingRow from './SettingRow.vue';
import { SECTIONS, type Custom } from './sections';
import { state, show, refresh, hiddenFor } from './store';
import JiraToken from './rows/JiraToken.vue';
import NotifyTest from './rows/NotifyTest.vue';
import QuietHours from './rows/QuietHours.vue';
import Style from './rows/Style.vue';
import AiPrograms from './rows/AiPrograms.vue';
import ModelsCheck from './rows/ModelsCheck.vue';
import Agent from './rows/Agent.vue';
import ProjectDir from './rows/ProjectDir.vue';
import TeamsState from './rows/TeamsState.vue';
import SelfCheck from './rows/SelfCheck.vue';
import Keys from './rows/Keys.vue';
import StatusSchedule from './rows/StatusSchedule.vue';
import Presence from './rows/Presence.vue';

const CUSTOM: Record<Custom, Component> = { jiraToken: JiraToken, notifyTest: NotifyTest, quietHours: QuietHours, style: Style, aiPrograms: AiPrograms,
  modelsCheck: ModelsCheck, agent: Agent, projectDir: ProjectDir, teamsState: TeamsState, selfCheck: SelfCheck, keys: Keys, statusSchedule: StatusSchedule, presence: Presence };

const at = new URLSearchParams(location.search).get('at');
state.section = SECTIONS.some(s => s.id === at) ? at! : 'general';
const current = computed(() => state.section);
const title = computed(() => t(SECTIONS.find(s => s.id === current.value)!.title));
const pane = ref<HTMLElement>();
const open = (id: string) => { state.section = id; pane.value!.scrollTop = 0; };
const close = () => invoke('settings:close');
addEventListener('keydown', e => { if (e.key === 'Escape') void close(); }); // as Teams' own dialogs
const about = computed(() => `Soroka${state.status ? ` ${state.status.version}` : ''} · created by Pavlo Dykalo`);
const copy = async () => { await invoke('report:copy'); state.footer = t('set.diagCopied'); };

// filled, then shown (html.ready fades it in)
void invoke('settings:get').then(s => show(s)).finally(() => nextTick(() => requestAnimationFrame(() => document.documentElement.classList.add('ready'))));
void invoke('models:get').then(m => { state.models = m; });
void refresh();
setInterval(refresh, 3000);
</script>

<template>
  <div class="shell">
    <nav id="nav"><h1>{{ t('set.nav') }}</h1><button v-for="s in SECTIONS" :key="s.id" :aria-current="s.id === current" @click="open(s.id)">{{ t(s.title) }}</button></nav>
    <div class="pane" id="pane" ref="pane">
      <div class="inner">
        <header><h2 id="secTitle">{{ title }}</h2><button id="close" :title="t('toast.close')" @click="close">✕</button></header>
        <section v-for="s in SECTIONS" :key="s.id" :data-sec="s.id" :hidden="s.id !== current">
          <p v-if="s.intro" class="intro">{{ t(s.intro) }}</p>
          <div v-for="(g, i) in s.groups" :key="i" class="block">
            <h3 v-if="g.title">{{ t(g.title) }}</h3>
            <div class="group">
              <template v-for="r in g.rows" :key="typeof r === 'string' ? r : r.custom">
                <SettingRow v-if="typeof r === 'string'" :k="r" />
                <component v-else :is="CUSTOM[r.custom]" :hidden="hiddenFor(r.ai ?? (SCHEMA as Record<string, Entry>)[r.custom]?.ai)" />
              </template>
            </div>
          </div>
        </section>
      </div>
      <footer><span><span id="about">{{ about }}</span> · <button class="link" id="diagCopy" @click="copy">{{ t('set.diagCopy') }}</button></span><span id="status">{{ state.footer }}</span></footer>
    </div>
  </div>
</template>
