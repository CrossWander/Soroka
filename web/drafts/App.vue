<script setup lang="ts">
// The panel's "Replies" tab: the cards waiting, refreshed whenever the app says they changed (the drafts event); a card per
// number, kept and updated in place (DraftCard), so what is typed in one stays.
import { computed, ref } from 'vue';
import { invoke, on } from '../shared/bridge';
import { t } from '../shared/i18n';
import PanelHead from '../shared/PanelHead.vue';
import DraftCard from './DraftCard.vue';
import type { Card } from '../../src/shared/drafts';

const props = defineProps<{ jiraUrl: string }>();
const magpie = new URLSearchParams(location.search).get('magpie') ?? undefined; // the empty screen's picture, from main
const cards = ref<Card[] | null>(null); // null: not asked yet
const ready = ref(false), aiOff = ref(false), quick = ref<string[]>([]);
async function render() {
  const [list, s] = await Promise.all([invoke('drafts:get'), invoke('status:get')]);
  cards.value = list; ready.value = s.ready; aiOff.value = s.aiOff; quick.value = s.quick;
}
on('drafts', render);
void render();
// "AI marks…": at the bottom, under their own line. A card moved loses the focus of the field being typed in: typing does not
// move a marked one (2026-12-16), and one typed in gets no mark (src/triage.ts settle)
// Folded under that line until it is clicked (2026-12-17: «сворачивай помеченные внизу списка»): a chat's chatter is not
// a reply to write; kept in the page while folded, so what is typed in one stays
const marked = (d: Card) => d.triage?.answer === false;
const list = computed(() => [...(cards.value ?? [])].sort((a, b) => Number(marked(a)) - Number(marked(b))));
const firstMarked = computed(() => list.value.find(marked)?.n);
const markedCount = computed(() => list.value.filter(marked).length);
const showMarked = ref(false);
</script>

<template>
  <PanelHead tab="drafts" />
  <p class="hint">{{ t('drafts.hint') }}</p>
  <div id="list"><p class="empty" id="empty" :hidden="!cards || cards.length > 0"><img v-if="magpie" class="magpie" :src="magpie" alt=""><b>{{ t('teams.pickTitle') }}</b>{{ t('drafts.empty') }}</p><template v-for="d in list" :key="d.n"><p v-if="d.n === firstMarked" id="marked" class="group"><button type="button" class="fold" :aria-expanded="showMarked"
    @click="showMarked = !showMarked">{{ t('card.noAnswer') }} · {{ markedCount }} {{ showMarked ? '▾' : '▸' }}</button></p><DraftCard v-show="showMarked || !marked(d)" :d="d" :ready="ready" :ai-off="aiOff" :phrases="quick"
    :jira-url="props.jiraUrl" /></template></div>
</template>
