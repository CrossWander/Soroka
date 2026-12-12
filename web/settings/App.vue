<script setup lang="ts">
// The settings, as Teams' and Windows 11's own: the sections on the left, one of them on the right; a layer over the Teams
// page under the title bar (src/panel.ts showSettings), whose ⚙ closes it, as Esc does; ?at=<section> opens that one (the
// guide's "how to connect" → ai); the search at the top of the menu looks through them all.
import { computed, nextTick, ref, watch, type Component } from 'vue';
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
import AgentAccess from './rows/AgentAccess.vue';
import ProjectDir from './rows/ProjectDir.vue';
import TeamsState from './rows/TeamsState.vue';
import SelfCheck from './rows/SelfCheck.vue';
import Triage from './rows/Triage.vue';
import Keys from './rows/Keys.vue';
import StatusSchedule from './rows/StatusSchedule.vue';
import Presence from './rows/Presence.vue';

const CUSTOM: Record<Custom, Component> = { triage: Triage, jiraToken: JiraToken, notifyTest: NotifyTest, quietHours: QuietHours, style: Style, aiPrograms: AiPrograms,
  modelsCheck: ModelsCheck, agent: Agent, agentAccess: AgentAccess, projectDir: ProjectDir, teamsState: TeamsState, selfCheck: SelfCheck, keys: Keys, statusSchedule: StatusSchedule, presence: Presence };

const at = new URLSearchParams(location.search).get('at');
state.section = SECTIONS.some(s => s.id === at) ? at! : 'general';
const current = computed(() => state.section);
const pane = ref<HTMLElement>();
const close = () => invoke('settings:close');
// The search, at the top of the menu: every section at once, the rows whose name, note or group heading has the text
// («Моделі» finds both model choices); the others marked data-miss (settings.css hides them, and a group left empty), a
// section left empty too. Marked again after a refresh or a save, which may draw rows anew; a section opened clears it.
const query = ref('');
const searching = computed(() => !!query.value.trim());
const find = ref<HTMLInputElement>();
const found = ref(0);
function mark() {
  const q = query.value.trim().toLowerCase();
  for (const c of document.querySelectorAll('.group > *')) {
    const text = `${c.closest('.block')?.querySelector(':scope > h3')?.textContent ?? ''}\n${(c.querySelector('.text') ?? c).textContent}`;
    c.toggleAttribute('data-miss', !!q && (c.matches('.note') || !text.toLowerCase().includes(q)));
  }
  for (const s of document.querySelectorAll('section[data-sec]')) s.toggleAttribute('data-miss', !!q && !s.querySelector('.group > :not([hidden], [data-miss], .note)'));
  found.value = [...document.querySelectorAll('.group > *')].filter(c => c.checkVisibility()).length;
}
watch([query, () => state.shown, () => state.status], () => nextTick(mark));
const title = computed(() => (searching.value ? t('set.found', { n: found.value }) : t(SECTIONS.find(s => s.id === current.value)!.title)));
const open = (id: string) => { query.value = ''; state.section = id; pane.value!.scrollTop = 0; };
// Esc in the search with text clears it; anywhere else it closes, as Teams' own dialogs. Ctrl+F: to the search.
const clear = (e: KeyboardEvent) => { if (query.value) { e.stopPropagation(); query.value = ''; } };
addEventListener('keydown', e => {
  if (e.key === 'Escape') void close();
  else if (e.ctrlKey && (e.code === 'KeyF' || e.key.toLowerCase() === 'f')) { e.preventDefault(); find.value!.focus(); find.value!.select(); }
});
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
    <nav id="nav"><h1>{{ t('set.nav') }}</h1>
      <input ref="find" id="find" type="search" name="find" :placeholder="t('set.find')" :aria-label="t('set.find')" v-model="query" @keydown.esc="clear">
      <button v-for="s in SECTIONS" :key="s.id" :aria-current="s.id === current && !searching" @click="open(s.id)">{{ t(s.title) }}</button></nav>
    <div class="pane" id="pane" ref="pane">
      <div class="inner">
        <header><h2 id="secTitle">{{ title }}</h2></header>
        <p v-if="searching && !found" class="intro">{{ t('set.notFound') }}</p>
        <section v-for="s in SECTIONS" :key="s.id" :data-sec="s.id" :hidden="!searching && s.id !== current">
          <h3 v-if="searching" class="sec">{{ t(s.title) }}</h3>
          <p v-if="s.intro && !searching" class="intro">{{ t(s.intro) }}</p>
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
