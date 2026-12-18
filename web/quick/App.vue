<script setup lang="ts">
// The quick view: the chats and one chat's latest messages, read-only, drawn as Teams draws them — its left rail, the chat
// list, the chat's header and messages, the compose box — so Teams taking over moves nothing (2026-12-18: «должно все
// выглядеть так же»; sizes and colours measured on the user's Teams). A click on a chat shows it and tells the loaded Teams to
// open it; a chat that cannot be read leaves the one shown, and Teams' target with it. Nothing else takes a click.
import { computed, nextTick, onMounted, ref } from 'vue';
import { invoke } from '../shared/bridge';
import { locale, t } from '../shared/i18n';
import type { QuickChat, QuickLook, QuickMsg } from '../../src/shared/quick';

const props = defineProps<{ chats: QuickChat[]; first: string; look?: QuickLook; band: number }>();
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
// where the user stopped in the messages: the first one whose bubble is in sight and how far down it sits, as Teams' own
// place is read (src/teams.ts leftOff), for Teams to open the chat there; none at the newest
let spotTimer = 0;
function scrolled() {
  clearTimeout(spotTimer);
  spotTimer = window.setTimeout(() => {
    const b = box.value;
    if (!b) return;
    const top = b.getBoundingClientRect().top, bub = (m: Element) => m.querySelector('.bub')!.getBoundingClientRect().top;
    const m = b.scrollHeight - b.scrollTop - b.clientHeight < 50 ? undefined : [...b.querySelectorAll<HTMLElement>('.m[data-mid]')].find(e => bub(e) >= top);
    void invoke('quick:spot', open.value, m ? { mid: m.dataset.mid!, at: Math.round(bub(m) - top) } : null);
  }, 150);
}

// an avatar: the first letters of the first two words (of one word, its first two), picked by the name (a one-on-one chat
// and its person share it) from Teams' own: a light shade with its dark letters (the first three measured on the user's Teams)
const PALETTE = [['#e9ddd7', '#4d291c'], ['#fdefca', '#7c5e13'], ['#cfdae0', '#182e34'], ['#e5e0f4', '#3b2e7a'], ['#f6dbe7', '#6d1f45'],
  ['#d6efe6', '#0b5a3c'], ['#fbe0d2', '#7a3a1b'], ['#dce4f5', '#24396b']] as const;
const initials = (s: string) => { const [a = '', b] = s.match(/\p{L}+/gu) ?? []; return (b ? a.charAt(0) + b.charAt(0) : a.slice(0, 2)).toUpperCase(); };
const colour = (s: string) => { const [background, color] = PALETTE[Math.abs([...s].reduce((h, c) => (h * 31 + c.codePointAt(0)!) | 0, 0)) % PALETTE.length]!; return { background, color }; };
const two = (n: number) => String(n).padStart(2, '0');
const hm = (at: number) => { const d = new Date(at); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
const dayOf = (at: number) => new Date(at).toDateString();
const dayLabel = (at: number) => {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return dayOf(at) === dayOf(Date.now()) ? t('quick.today') : dayOf(at) === yesterday.toDateString() ? t('quick.yesterday')
    : new Date(at).toLocaleDateString(locale(), { day: 'numeric', month: 'long' });
};
// as Teams groups them: one author's messages within 5 minutes on a day under one name and time, 2 px apart
const newDay = (i: number) => i === 0 || dayOf(msgs.value[i]!.at) !== dayOf(msgs.value[i - 1]!.at);
const starts = (i: number) => {
  const m = msgs.value[i]!, p = msgs.value[i - 1];
  return newDay(i) || !p || p.author !== m.author || p.mine !== m.mine || m.at - p.at > 5 * 60_000;
};
// a quote: «Ви» for the user's own message, as Teams writes it
const me = computed(() => msgs.value.find(m => m.mine)?.author);
const you = () => { const s = t('nest.you'); return s.charAt(0).toUpperCase() + s.slice(1); };
const quotedBy = (m: QuickMsg) => (m.replyTo === me.value ? you() : m.replyTo);
</script>

<template>
  <div class="body">
    <div class="band" :style="{ height: `${band}px` }"></div><!-- with the strip above: Teams' header's height, so nothing moves when Teams comes; none under Teams' header itself -->
    <div class="main">
      <!-- the user's own rail, as Teams drew it at its last load (quickView.ts keepLook); none yet: empty, its width -->
      <nav class="rail" :class="{ pic: !!look?.rail }" :style="{ width: `${look?.width || 68}px` }" aria-hidden="true"><img v-if="look?.rail" :src="look.rail" :style="{ width: `${look.width}px` }" alt=""></nav>
      <div class="list" :style="look?.list ? { width: `${look.list}px` } : undefined">
        <h1>{{ t('quick.title') }}</h1>
        <div class="sec"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" /></svg>{{ t('quick.chats') }}</div>
        <div v-for="c in chats" :key="c.id" class="row" :class="{ sel: c.id === open, unread: c.unread }" @click="c.id !== open && show(c.id, true)">
          <div class="av" :style="colour(c.title)">{{ initials(c.title) }}</div>
          <div class="t"><div class="n"><span>{{ c.title }}</span><time>{{ c.time }}</time></div><div class="p">{{ c.preview }}</div></div>
          <span v-if="c.mention" class="at">@</span>
        </div>
      </div>
      <div class="chat">
        <div class="head"><div v-if="cur" class="av" :style="colour(cur.title)">{{ initials(cur.title) }}</div><b>{{ cur?.title }}</b><span class="tab">{{ t('quick.title') }}</span></div>
        <!-- picture C (2026-12-18): as Teams' own bar under the chat's header, over the messages: nothing moves when it goes -->
        <div class="note" role="status"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" /><path d="M8 7.2v4M8 4.9v.1" /></svg>{{ t('quick.note') }}</div>
        <div ref="box" class="msgs" @scroll.passive="scrolled">
          <template v-for="(m, i) in msgs" :key="m.id">
            <div v-if="newDay(i)" class="day"><span>{{ dayLabel(m.at) }}</span></div>
            <div class="m" :class="{ mine: m.mine, first: starts(i) }" :data-mid="m.id">
              <div v-if="starts(i) && !m.mine" class="av" :style="colour(m.author)">{{ initials(m.author) }}</div>
              <div v-if="starts(i)" class="who"><span v-if="!m.mine">{{ m.author }}</span>{{ hm(m.at) }}</div>
              <div class="bub">
                <div v-if="m.quote !== undefined" class="q"><b v-if="m.replyTo">{{ quotedBy(m) }}</b><span>{{ m.quote }}</span></div>{{ m.text }}<div v-if="m.images" class="img">{{ t('quick.image') }}</div>
                <div v-for="(f, k) in m.files" :key="k" class="file">📎 {{ f }}</div>
              </div>
              <div v-if="m.reactions.length" class="reacts"><span v-for="r in m.reactions" :key="r.emoji" class="react">{{ r.emoji }} {{ r.count }}</span></div>
            </div>
          </template>
        </div>
        <div class="compose">{{ t('quick.loading') }}</div>
      </div>
    </div>
  </div>
</template>
