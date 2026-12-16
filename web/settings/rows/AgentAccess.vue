<script setup lang="ts">
// «Доступ агентів до Сороки»: the switch, and under it each AI program found with its last result (access:state): «додано»,
// the error, or only its name before a run. No program found: the row hidden, not left out — its field must be there when the
// settings come (useField fills a field that exists).
import { computed, ref, type Ref } from 'vue';
import { invoke } from '../../shared/bridge';
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import { SCHEMA } from '../../../src/shared/settings';
import { useField } from '../store';

const NAMES: Record<string, string> = { claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini CLI', vscode: 'VS Code' };
const { text } = SCHEMA.agentAccess;
const { el, value, invalid, changed } = useField('agentAccess');
const on = value as Ref<boolean>;
const found = ref<Record<string, string | null> | null>(null);
const ask = () => invoke('access:state').then(r => { found.value = r; });
void ask();
// off: the name alone after a clean run — «додано» would be wrong; an error shows either way (2026-12-16: a VS Code mcp.json
// Soroka could not read keeps it there, unseen), in the page's warn colour
const lines = computed(() => Object.entries(found.value ?? {}).map(([id, e]) => ({ bad: !!e,
  text: `${NAMES[id] ?? id}${e === null || (!on.value && !e) ? '' : ` — ${e ? t('set.error', { text: e }) : t('set.accessDone')}`}` })));
async function toggled() { await changed(); await ask(); } // the app answers once the programs have run
</script>

<template>
  <Row v-show="lines.length" tag="label" bare :name="t(text.name)" :note="text.note && t(text.note)">
    <template #notes><span v-for="l in lines" :key="l.text" :class="['note', { warn: l.bad }]">{{ l.text }}</span></template>
    <input ref="el" type="checkbox" name="agentAccess" v-model="on" :aria-invalid="invalid ? 'true' : undefined" @change="toggled">
  </Row>
</template>
