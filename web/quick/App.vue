<script setup lang="ts">
// The quick view: the chats on the left and one chat's latest messages, read-only, drawn as Teams draws them (picture А,
// docs/superpowers/specs/2026-12-18-quick-view-a.html). A click on a chat shows it and tells the loaded Teams to open it;
// a chat that cannot be read leaves the one shown, and Teams' target with it.
import { computed, nextTick, onMounted, ref } from 'vue';
import { invoke } from '../shared/bridge';
import { locale, t } from '../shared/i18n';
import type { QuickChat, QuickMsg } from '../../src/shared/quick';

const props = defineProps<{ chats: QuickChat[]; first: string }>();
const open = ref(props.first), msgs = ref<QuickMsg[]>([]), box = ref<HTMLElement>();
const cur = computed(() => props.chats.find(c => c.id === open.value));
let asked = 0; // the latest click wins: an earlier chat's answer coming late is dropped
async function show(id: string, pick: boolean) {
  const n = ++asked, got = await invoke('quick:messages', id).catch(() => null);
  if (n !== asked || !got) return;
  open.value = id; msgs.value = got;
  if (pick) void invoke('quick:pick', id, cur.value?.title ?? '');
  await nextTick();
  box.value?.scrollTo(0, box.value.scrollHeight);
}
onMounted(() => { if (open.value) void show(open.value, false); });

// an avatar: the first letters of the first two words (of one word, its first two), on a pastel picked by the name: a one-on-one chat and its person share it
const PALETTE = ['#9fc5e8', '#b6d7a8', '#f9cb9c', '#d5a6bd', '#a2c4c9', '#b4a7d6', '#ffe599', '#ea9999'];
const initials = (s: string) => { const [a = '', b] = s.match(/\p{L}+/gu) ?? []; return (b ? a.charAt(0) + b.charAt(0) : a.slice(0, 2)).toUpperCase(); };
const colour = (s: string) => PALETTE[Math.abs([...s].reduce((h, c) => (h * 31 + c.codePointAt(0)!) | 0, 0)) % PALETTE.length];
const two = (n: number) => String(n).padStart(2, '0');
const hm = (at: number) => { const d = new Date(at); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
const dayOf = (at: number) => new Date(at).toDateString();
const dayLabel = (at: number) => {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return dayOf(at) === dayOf(Date.now()) ? t('quick.today') : dayOf(at) === yesterday.toDateString() ? t('quick.yesterday')
    : new Date(at).toLocaleDateString(locale(), { day: 'numeric', month: 'long' });
};
// a quote: «Ви» for the user's own message, as Teams writes it
const me = computed(() => msgs.value.find(m => m.mine)?.author);
const you = () => { const s = t('nest.you'); return s.charAt(0).toUpperCase() + s.slice(1); };
const quoted = (m: QuickMsg) => (m.replyTo ? `${m.replyTo === me.value ? you() : m.replyTo}: ${m.quote}` : m.quote);
</script>

<template>
  <div class="body">
    <div class="list">
      <h3>{{ t('quick.chats') }}</h3>
      <div v-for="c in chats" :key="c.id" class="row" :class="{ sel: c.id === open, unread: c.unread }" @click="c.id !== open && show(c.id, true)">
        <div class="av" :style="{ background: colour(c.title) }">{{ initials(c.title) }}</div>
        <div class="t"><div class="n"><span>{{ c.title }}</span><time>{{ c.time }}</time></div><div class="p">{{ c.preview }}</div></div>
        <span v-if="c.mention" class="at">@</span><div v-else-if="c.unread" class="dot"></div>
      </div>
    </div>
    <div class="chat">
      <div class="head"><div v-if="cur" class="av" :style="{ background: colour(cur.title) }">{{ initials(cur.title) }}</div><b>{{ cur?.title }}</b></div>
      <div ref="box" class="msgs">
        <template v-for="(m, i) in msgs" :key="m.id">
          <div v-if="i === 0 || dayOf(m.at) !== dayOf(msgs[i - 1].at)" class="day">{{ dayLabel(m.at) }}</div>
          <div class="m" :class="{ mine: m.mine }">
            <div v-if="!m.mine" class="av" :style="{ background: colour(m.author) }">{{ initials(m.author) }}</div>
            <div>
              <div class="who"><b v-if="!m.mine">{{ m.author }}</b>{{ hm(m.at) }}</div>
              <div class="bub">
                <div v-if="m.quote !== undefined" class="q">{{ quoted(m) }}</div>{{ m.text }}<div v-if="m.images" class="img">{{ t('quick.image') }}</div>
                <div v-for="(f, k) in m.files" :key="k" class="file">📎 {{ f }}</div>
              </div>
              <span v-for="r in m.reactions" :key="r.emoji" class="react">{{ r.emoji }} {{ r.count }}</span>
            </div>
          </div>
        </template>
      </div>
      <div class="compose">{{ t('quick.loading') }}</div>
    </div>
  </div>
</template>
