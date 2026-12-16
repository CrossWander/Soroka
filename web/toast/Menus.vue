<script setup lang="ts">
// The row's menus: "↗" (the agent; its name in the tooltip) with its ▾ for another period, and "⋯" (a question about the one
// message, all of Teams' reactions, the card's own actions, "later"). An open one holds the card and the window grows for it.
import { computed } from 'vue';
import { invoke } from '../shared/bridge';
import { t } from '../shared/i18n';
import { act, askOne, busy, cardKey, fit, hold, leave, marks, menu, n, openAsk, request, say, view } from './card';

const PERIODS = ['q', 'd0', 'd7', 'n50'];
// it stands out when the messages carry ray-ids, stack traces, issue keys, file names
const agentTip = computed(() => [t('card.agentTip'), ...(marks.value.length ? [t('card.agentFound', { what: marks.value.map(k => t(`mark.${k}`)).join(', ') })] : [])].join('\n'));
function toggle(which: 'more' | 'agent') { menu.value = menu.value === which ? '' : which; hold(); void fit(); }
// "Look into it in the agent": the chat, by question or the period under ▾, goes to the user's AI agent in the project folder
async function toAgent(period: string) {
  if (menu.value === 'agent') menu.value = '';
  const mine = cardKey();
  let name: string | undefined;
  await request('card.reading', () => invoke('draft:agent', n.value, period), r => { name = r; });
  if (name && cardKey() === mine) void say(t('card.agentDone', { name }));
}
function ask() { menu.value = ''; void openAsk(); }
</script>

<template>
  <span id="agent-pick" class="pick" :hidden="!view?.reply?.agent"><button id="agent" :class="{ hot: marks.length }" :title="agentTip" :aria-label="t('card.agent')" :disabled="busy"
    @click.stop="toAgent('q')">↗</button><button id="agent-more" :title="t('card.agentPeriod')" :disabled="busy" @click.stop="toggle('agent')">▾</button>
    <span id="agent-menu" class="menu" :hidden="menu !== 'agent'"><button v-for="p in PERIODS" :key="p" :data-period="p" :disabled="busy" @click.stop="toAgent(p)">{{ t(`summary.${p}`) }}</button></span></span>
  <span class="more"><button id="more" :title="t('card.more')" :disabled="busy" @click.stop="toggle('more')">⋯</button>
    <span id="menu" class="menu" :hidden="menu !== 'more'"><button id="m-ask" :hidden="!askOne" :disabled="busy" @click.stop="ask">💬 {{ t('card.ask') }}</button><button id="m-react"
      :disabled="busy" @click.stop="invoke('react:open', n); leave()">{{ t('card.reactions') }}</button><span id="m-actions"><button v-for="(a, i) in view?.actions" :key="i"
      :disabled="busy" @click.stop="act(i)">{{ a }}</button></span><button id="m-later" :disabled="busy" @click.stop="invoke('draft:snooze', n, 60); leave()">{{ t('card.later') }}</button></span></span>
</template>
