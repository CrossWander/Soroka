<script setup lang="ts">
// The settings, as Teams' and Windows 11's own: the sections on the left, one of them on the right; a layer over the Teams
// page under the title bar (src/panel.ts showSettings), whose ⚙ closes it, as Esc does; ?at=<section> opens that one (the
// guide's "how to connect" → ai); the search at the top of the menu looks through them all.
import { computed, h, nextTick, ref, watch, type Component } from 'vue';
import { SCHEMA, writesItself, type Entry } from '../../src/shared/settings';
import { invoke } from '../shared/bridge';
import { t } from '../shared/i18n';
import SettingRow from './SettingRow.vue';
import { SECTIONS, type Custom } from './sections';
import { state, show, refresh, hiddenFor } from './store';
import JiraToken from './rows/JiraToken.vue';
import NotifyTest from './rows/NotifyTest.vue';
import QuietHours from './rows/QuietHours.vue';
import Style from './rows/Style.vue';
import Taken from './rows/Taken.vue';
import AiPrograms from './rows/AiPrograms.vue';
import ModelsCheck from './rows/ModelsCheck.vue';
import Agent from './rows/Agent.vue';
import AgentAccess from './rows/AgentAccess.vue';
import ProjectDir from './rows/ProjectDir.vue';
import TeamsState from './rows/TeamsState.vue';
import SelfCheck from './rows/SelfCheck.vue';
import Triage from './rows/Triage.vue';
import Takes from './rows/Takes.vue';
import Keys from './rows/Keys.vue';
import StatusSchedule from './rows/StatusSchedule.vue';
import Presence from './rows/Presence.vue';
import MailLogin from './rows/MailLogin.vue';

const CUSTOM: Record<Custom, Component> = { triage: Triage, takes: Takes, jiraToken: JiraToken, notifyTest: NotifyTest, quietHours: QuietHours, style: Style, workStyle: (_, { attrs }) => h(Style, { ...attrs, of: 'workStyle' }), takenText: Taken, aiPrograms: AiPrograms,
  modelsCheck: ModelsCheck, agent: Agent, agentAccess: AgentAccess, projectDir: ProjectDir, teamsState: TeamsState, selfCheck: SelfCheck, keys: Keys, statusSchedule: StatusSchedule, presence: Presence, mailLogin: MailLogin };

const at = new URLSearchParams(location.search).get('at');
state.section = SECTIONS.some(s => s.id === at) ? at! : 'general';
const current = computed(() => state.section);
const pane = ref<HTMLElement>();
const close = () => invoke('settings:close');
// The search, at the top of the menu: every section at once, the rows whose name, note or group heading has the text
// («Моделі» finds both model choices); the others marked data-miss (the <style> below hides them, and a group left empty), a
// section left empty too. Marked again after a refresh or a save, which may draw rows anew; a section opened clears it.
const query = ref('');
const searching = computed(() => !!query.value.trim());
const find = ref<HTMLInputElement>();
const found = ref(0);
// The AI programs are a row each; text hidden now (a note shown only with a switch on) is not searched; ’ ʼ ‘ ` as ', ё as е
const ITEMS = '.group > :not(#aiRows), #aiRows > *';
const norm = (s: string) => s.toLowerCase().replace(/[’ʼ‘`]/g, "'").replaceAll('ё', 'е');
const seen = (e: Element) => { const c = e.cloneNode(true) as Element; c.querySelectorAll('[hidden]').forEach(n => n.remove()); return c.textContent ?? ''; };
function mark() {
  const q = norm(query.value.trim());
  for (const c of document.querySelectorAll(ITEMS)) {
    const text = `${c.closest('.block')?.querySelector(':scope > h3')?.textContent ?? ''}\n${seen(c.querySelector('.text') ?? c)}`;
    c.toggleAttribute('data-miss', !!q && (c.matches('.note') || !norm(text).includes(q)));
  }
  const ai = document.getElementById('aiRows');
  ai?.toggleAttribute('data-miss', !!q && !ai.querySelector(':scope > .row:not([data-miss])'));
  for (const s of document.querySelectorAll('section[data-sec]')) s.toggleAttribute('data-miss', !!q && !s.querySelector('.group > :not([hidden], [data-miss], .note)'));
  found.value = [...document.querySelectorAll(ITEMS)].filter(c => c.checkVisibility()).length;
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
      <footer><span><span id="about">{{ about }}</span> · <button class="link" id="diagCopy" @click="copy">{{ t('set.diagCopy') }}</button></span><span id="status">{{ state.footer || t(writesItself(state.settings) ? 'set.footerItself' : 'set.footer') }}</span></footer>
    </div>
  </div>
</template>

<style>
/* The settings page's own layout: the sections on the left, one of them on the right, rows in groups (web/shared/styles.css
   has the colours and the controls). Imported here, not from main.ts: so its rules come first in this page's CSS, and a rule
   below wins a tie — imported from script by two pages, Vite put them in a file of their own linked after this one. */
@import '../shared/styles.css';
html, body { height: 100%; }
/* over the Teams page in a transparent view (src/panel.ts showSettings): fades in once filled (html.ready), out on closing.
   The background is a layer of the page, not the body's: a body's goes to the canvas, which the fade does not touch */
html { opacity: 0; }
html.ready { opacity: 1; transition: opacity .15s ease-out; }
html.ready.leaving { opacity: 0; transition: opacity .12s ease-in; }
html::before { content: ""; position: fixed; inset: 0; z-index: -1; background: var(--bg); }
@media (prefers-reduced-motion: reduce) { html.ready, html.ready.leaving { transition: none; } }
/* as Teams' and Windows 11's own settings: the sections on the left, one of them on the right */
.shell { height: 100%; display: flex; }
nav { width: 220px; flex: none; box-sizing: border-box; padding: 14px 8px; border-right: 1px solid var(--line); display: flex; flex-direction: column; gap: 2px; overflow-y: auto; }
nav h1 { font-size: 18px; font-weight: 600; margin: 0 0 8px 10px; }
nav button { border: 0; background: transparent; text-align: left; padding: 7px 10px; border-radius: 6px; position: relative; }
nav button:hover { background: var(--hover); }
nav button[aria-current="true"] { background: var(--sel); font-weight: 600; }
nav button[aria-current="true"]::before { content: ""; position: absolute; left: 0; top: 9px; bottom: 9px; width: 3px; border-radius: 2px; background: var(--accent); }
/* the right: one scroll area to the window's edge, its bar's room kept (a section taller than the window moves nothing
   sideways); the column by the menu, as wide as the window lets it, up to 1000 px */
.pane { flex: 1; min-width: 0; overflow-y: auto; scrollbar-gutter: stable; display: flex; flex-direction: column; }
.inner { max-width: 1000px; box-sizing: border-box; padding: 16px 22px 12px; flex: 1; }
header { display: flex; align-items: center; margin-bottom: 10px; }
h2 { font-size: 20px; font-weight: 600; margin: 0; }
.intro { color: var(--muted); font-size: 13px; margin: 0 0 10px; }
/* a row: the name and one line of explanation on the left, the control on the right */
.group { background: var(--card); border: 1px solid var(--line); border-radius: 8px; }
/* the rows in groups, a heading over each but the first; a group with no row left in sight (no AI) hides with its heading */
.block > h3 { font-size: 13px; font-weight: 600; color: var(--muted); margin: 16px 0 6px 2px; }
.block:not(:has(> .group > :not([hidden], [data-miss], .note))) { display: none; }
/* the search (App.vue): the field at the top of the menu; what it leaves out is marked, and hidden; the sections by name */
#find { margin: 0 2px 8px; padding: 6px 10px; border-radius: 5px; }
[data-miss] { display: none !important; }
section > h3.sec { font-size: 15px; font-weight: 600; margin: 18px 0 2px; }
/* a folded row (Fold.vue): its head a row that opens the editor under it */
.fold-head { width: 100%; border: 0; border-radius: 0; background: transparent; text-align: left; white-space: normal; } /* a row, not a button's look */
.fold-head:hover:not(:disabled) { background: transparent; }
.sum, .chev { flex: none; color: var(--muted); }
.fold-head[aria-expanded="true"] .chev { transform: rotate(180deg); }
.fold-body { display: flex; flex-direction: column; gap: 8px; padding: 0 14px 12px; }
.fold-body > .note { margin: 0; }
.fold-body > .link { align-self: flex-end; }
.group > * + *, #aiRows > * { border-top: 1px solid var(--line); }
.group > #aiRows { border-top: 0; }
.row { display: flex; align-items: center; gap: 16px; padding: 9px 14px; min-height: 42px; box-sizing: border-box; }
.text, .row > .name { flex: 1; min-width: 0; }
.text > span { display: block; }
.note { color: var(--muted); font-size: 12px; }
.group > .note { padding: 8px 14px; }
.note.leave { display: flex; gap: 8px; align-items: baseline; } /* an agent's leave for today and «Забрати дозвіл» (AgentAccess.vue) */
.note.leave .link { font: inherit; color: var(--accent); border: 0; padding: 0; background: none; cursor: pointer; }
.note.leave .link:hover { text-decoration: underline; } /* under the rows: the AIs found, the self-check */
.note:empty { display: none; }
.note.warn { color: var(--warn); }
.ctl { flex: none; display: flex; align-items: center; gap: 8px; max-width: 60%; min-width: 0; }
.ctl > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } /* a state: its title has it whole */
.row > .grow { flex: none; max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } /* an AI program's state */
.row.tall { flex-wrap: wrap; }
.row.tall .ctl { max-width: none; flex-basis: 100%; flex-wrap: wrap; justify-content: flex-end; }
#aiOthers { display: flex; flex-wrap: wrap; gap: 2px 10px; justify-content: flex-end; white-space: normal; }
input.wide { width: min(380px, calc(100vw - 150px)); } /* the longest hint whole: «… — через кому», the Jira one (2026-12-16); narrow: room for «Обрати…» */
textarea[name="quickReplies"] { height: 112px; } /* all five phrases in sight */
label.row { cursor: pointer; }
footer { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 4px 12px; color: var(--muted); font-size: 12px; padding: 8px 22px 14px; max-width: 1000px; box-sizing: border-box; }
/* a narrow window: the sections above, the controls under their names */
@media (max-width: 640px) {
  .shell { flex-direction: column; }
  nav { width: auto; flex-direction: row; flex-wrap: wrap; border-right: 0; border-bottom: 1px solid var(--line); padding: 8px; }
  nav h1 { display: none; }
  #find { flex: 1 0 100%; margin: 0 0 4px; } /* the search a line of its own over the sections */
  nav button[aria-current="true"]::before { display: none; }
  .row { flex-wrap: wrap; }
  /* the name a width of its own: a wide control goes under it, at the right, not the name squeezed beside it (flex: 1 has
     no width to wrap on) (2026-12-16) */
  .text { flex: 1 1 240px; }
  .ctl { max-width: none; margin-left: auto; }
}
/* a call's key (CallKey.vue): its keys as the other rows show them, a click away from new ones */
.callkey { display: inline-flex; gap: 4px; align-items: center; font: inherit; color: inherit; background: none; border: 1px dashed transparent; border-radius: 6px; padding: 0 4px; margin: -1px -5px -1px 0; cursor: pointer; } /* the margin: its keys where the other rows' are, the row as tall */
.callkey:hover, .callkey:focus-visible { border-color: var(--line); outline: none; }
</style>
