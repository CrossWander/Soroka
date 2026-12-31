// Teams web keeps its chats, messages, people and Activity feed in its own IndexedDB. storePage runs inside the Teams page
// (teams.ts run, or a harness over DevTools) and reads them: serialized as a whole, so it uses nothing from outside itself
// and returns plain data. Read only: databases are opened without a version (never created or upgraded), every
// transaction is readonly, and each is closed after the call. Only text and the addresses of pictures, links and files (the latter two when asked: `rich`) leave the page. Shapes seen on
// 2026-12-02 (Teams 26304); anything unexpected
// throws, and the app reads the screen instead (store.ts). Message HTML is never parsed into a document (see text below).

export type StoreChat = {
  id: string; type: string; title: string; preview: string; memberIds: string[];
  lastId: string; lastAt: number; lastFrom: string; lastFromName: string; lastText: string; lastKind: string; // lastKind: Teams' messagetype
  horizon: number; mentionsMe: boolean;
  meeting?: StoreMeeting; // a meeting chat's series, picked (calls.ts meeting card)
};
// what a meeting chat's series is read by (callTimes.ts meetingOn): no join link, no people leave the page
export type StoreMeeting = { startTime?: string; endTime?: string; isCancelled?: boolean; eventType?: string; endDate?: string; patternType?: string; interval?: number; days?: string[] };
// links: the message's own <a href> (http(s)) with their words; files: its attachments, name and https address — both only
// with rich (the nest): every other reader keeps today's messages, and nothing new runs for them
// subject: a channel post's own, when it has one; ai: it begins with Teams' own 🤖, Soroka's mark on what an AI wrote
// replyTo, quote: the first message it quotes; quotes: the further ones, which the text has not (filters.ts forAi)
export type StoreMessage = { id: string; at: number; author: string; from: string; mine: boolean; text: string; replyTo?: string; quote?: string; quotes?: { who: string; text: string }[]; images: string[];
  links?: { url: string; text: string }[]; files?: { name: string; url: string }[]; subject?: string; reactions?: StoreReaction[]; ai?: true };
// a reaction on a message: its kind (like, heart… or an emoji's code), who put it by their id, when
export type StoreReaction = { key: string; from: string; at: number };
// root: the reply chain the source message is in — in a channel, the post's id (its thread); '' when not found
// read: Teams' own mark, the same on every device: read here, on the phone or in a browser
export type StoreActivity = { id: string; type: string; subtype: string; at: number; thread: string; author: string; text: string; read: boolean; root?: string };
export type StoreArg =
  | { op: 'conversations'; manager?: string }
  | { op: 'messages'; suffix: string; id: string; since: number; max: number; rich?: boolean }
  | { op: 'activity'; suffix: string; max: number }
  | { op: 'calls'; suffix: string; id: string; since: number }
  | { op: 'callHistory'; suffix: string }
  | { op: 'thread'; suffix: string; id: string; root: string; rich?: boolean } // a channel post (root: its id) and its replies
  | { op: 'search'; suffix: string; ids: string[]; titles: string[]; since: number; any: string[][][]; by: 'pause' | 'post' } // the talks that have the words (words.ts, folded) of any of the queries
  | { op: 'people'; suffix: string; ids: string[] } // which of them are of the user's organisation
  | { op: 'threads'; suffix: string; id: string; since: number }; // a channel's posts with their replies, those with a message since then
// a channel post (root: its id, its time in ms) with its replies, oldest first; the post itself may be missing (deleted)
export type StoreThread = { root: string; msgs: StoreMessage[] };
// a chat's messages with no pause over 2 hours, or a channel post (root) with its replies; oldest first
export type StoreTalk = { id: string; root?: string; msgs: StoreMessage[] };
// a thread's last message, when and by whom: since when Teams keeps the channel (channelRead.ts)
export type StoreEnd = { at: number; author: string; from: string; mine: boolean };
// a call in a chat as Teams writes it there: started (someone joined) or ended; no one's name leaves the page
export type StoreCallEvent = { at: number; ended: boolean };
// a call in Teams' call history (its Calls view): at is Teams' ISO time; from, to: people's ids; thread: a group call's chat
export type StoreCall = { id: string; at: string; state: string; direction: string; kind: string; from: string; to: string; name: string; thread: string };
// reads: when each channel was read last, on any device
// threads: ends are those of every thread of the channel
export type StoreResult = { threads: StoreThread[]; ends: StoreEnd[] } | { known: string[] } | { found: StoreTalk[]; failed: string[] } | { suffix: string; me: string; chats: StoreChat[]; places: Record<string, string>; reads: Record<string, number>; newest: Record<string, number> } | { msgs: StoreMessage[]; oldest: number | null }
  | StoreActivity[] | StoreCallEvent[] | StoreCall[];

export const storePage = async (arg: StoreArg): Promise<StoreResult> => {
  const names = (await indexedDB.databases()).map(d => d.name ?? '');
  // the errors name a database up to its manager: its suffix (client, tenant, user) never reaches the log
  const open = (name: string) => new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open(name), manager = name.split(':', 2).join(':');
    r.onupgradeneeded = () => { r.transaction?.abort(); no(new Error(`no database ${manager}`)); }; // it did not exist: never create one
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error ?? new Error(`cannot open ${manager}`));
  });
  const getAll = <T>(db: IDBDatabase, store: string, index?: string, range?: IDBKeyRange) => new Promise<T[]>((ok, no) => {
    if (!db.objectStoreNames.contains(store)) return no(new Error(`no store ${store}`));
    const st = db.transaction(store, 'readonly').objectStore(store);
    const q = (index ? st.index(index) : st).getAll(range);
    q.onsuccess = () => ok(q.result as T[]);
    q.onerror = () => no(q.error);
  });
  // "Teams:<manager>:<suffix>": the suffix (client, tenant, user, UI language) chosen by the conversations; a manager kept
  // under another form of it (people's databases), any of its databases of the same language
  const dbOf = (manager: string, suffix: string) => names.find(n => n === `Teams:${manager}:${suffix}`)
    ?? names.find(n => n.startsWith(`Teams:${manager}:`) && n.endsWith(suffix.slice(suffix.lastIndexOf(':'))));
  const read = async <T>(name: string | undefined, store: string, index?: string, range?: IDBKeyRange) => {
    if (!name) throw new Error(`no database for ${store}`);
    const db = await open(name);
    try { return await getAll<T>(db, store, index, range); } finally { db.close(); }
  };
  // Teams' page enforces Trusted Types: no DOMParser or innerHTML for a string. Its message HTML is its own simple markup
  // (p, br, span, strong, a, img, blockquote), so it is read as text: tags out, entities decoded, pictures (emoji too) left
  // out of the text as the screen's innerText leaves them.
  const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ' };
  // a number past the last character stays as written: fromCodePoint throws on it, and one message turned the store off for every reader
  const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
    const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : m;
  });
  const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
  // The tags of a message's HTML, each from its "<" to the next ">", in one pass. Others write this HTML: a pattern with several open ends
  // (an anchor to its </a>, a quote to its end) takes minutes on a message made for it, and the page stands still meanwhile
  type Tag = { tag: string; at: number; end: number };
  const tagsOf = (html: string) => {
    const out: Tag[] = [];
    for (let at = html.indexOf('<'); at >= 0;) {
      const end = html.indexOf('>', at) + 1;
      if (!end) break;
      if (end - at > 2) out.push({ tag: html.slice(at, end), at, end });
      at = html.indexOf('<', end);
    }
    return out;
  };
  const text = (html: string) => {
    let out = '', at = 0;
    for (const { tag, at: from, end } of tagsOf(html || '')) { out += html.slice(at, from) + (/^<(?:br\s*\/?|\/(?:p|div|li|h\d|t[rdh]|pre))>$/i.test(tag) ? ' ' : ''); at = end; }
    return flat(decode(out + (html || '').slice(at)));
  };
  // what stands between the first tag that opens it and the next one that closes it
  const between = (html: string, open: RegExp, close: RegExp) => {
    const tags = tagsOf(html), i = tags.findIndex(x => open.test(x.tag)), j = i < 0 ? -1 : tags.findIndex((x, k) => k > i && close.test(x.tag));
    return j < 0 ? undefined : html.slice(tags[i]!.end, tags[j]!.at);
  };
  // a meeting chat's threadProperties.meeting (a JSON string of Teams' whole record): its series' fields only
  const meetingOf = (json: unknown): { meeting?: StoreMeeting } => {
    let m: any;
    try { m = typeof json === 'string' ? JSON.parse(json) : null; } catch { return {}; }
    if (!m || typeof m !== 'object') return {};
    const p = m.eventRecurrencePattern ?? {};
    return { meeting: { startTime: m.startTime, endTime: m.endTime, isCancelled: m.isCancelled, eventType: m.eventType, endDate: m.eventRecurrenceRange?.endDate,
      patternType: p.patternType, interval: p.weekly?.interval, days: p.weekly?.daysOfTheWeek } };
  };
  // A message without the messages it quotes ("Reply with quote", each a blockquote of its own) and those apart: all of them, or the second one's
  // words stay under the replier's name, past «Не в ШІ» too. One never closed goes on to the end, as a browser draws it
  const unquoted = (html: string) => {
    const boxes: string[] = [];
    let rest = '', at = 0, from = 0, depth = 0;
    for (const x of tagsOf(html)) {
      if (depth ? /^<blockquote\b/i.test(x.tag) : /^<blockquote\b[^>]*itemtype="[^"]*schema\.skype\.com\/Reply"/i.test(x.tag)) { if (!depth++) { rest += html.slice(at, x.at); from = x.end; } }
      else if (depth && /^<\/blockquote\b/i.test(x.tag) && !--depth) { boxes.push(html.slice(from, x.at)); at = x.end; }
    }
    if (depth) { boxes.push(html.slice(from)); at = html.length; }
    return { rest: rest + html.slice(at), boxes };
  };
  const pictures = (html: string) => tagsOf(html).filter(x => /^<img\b/i.test(x.tag)).map(({ tag }) => ({ tag, src: decode(/\bsrc="([^"]+)"/i.exec(tag)?.[1] ?? '') }))
    .filter(p => p.src && !/\/emoticons\//.test(p.src) && !/itemtype="[^"]*Emoji/i.test(p.tag)).map(p => p.src);
  const anchors = (html: string) => {
    const out: { url: string; text: string }[] = [];
    let open: { url: string; from: number } | undefined;
    for (const x of tagsOf(html)) {
      const href = open ? null : /^<a\b/i.test(x.tag) && /\bhref=(?:"([^"]*)"|'([^']*)')/i.exec(x.tag);
      if (href) open = { url: decode(href[1] ?? href[2] ?? ''), from: x.end };
      else if (open && /^<\/a>$/i.test(x.tag)) { out.push({ url: open.url, text: text(html.slice(open.from, x.at)) }); open = undefined; }
    }
    return out.filter(l => /^https?:\/\//i.test(l.url));
  };
  // a message's attachments (seen 2026-12-11, Teams 26304): properties.files, a JSON string of { fileName, title, objectUrl,
  // fileInfo: { shareUrl, … } }; the sharing link opens in Office's viewer, the file's own address may download it
  const attached = (m: any): { name: string; url: string }[] => {
    try {
      const raw = m.properties?.files, list = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return (Array.isArray(list) ? list : []).map((f: any) => ({ name: flat(String(f?.fileName || f?.title || '')),
        url: String(f?.fileInfo?.shareUrl || f?.shareUrl || f?.objectUrl || '') })).filter(f => f.name && /^https:\/\//i.test(f.url));
    } catch { return []; }
  };
  // a message's reactions (Teams' own code, 2026-12-16): properties.emotions, [{ key, users: [{ mri, time }] }], an array or its JSON
  const reacted = (m: any): StoreReaction[] => {
    try {
      const raw = m.properties?.emotions, list = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return (Array.isArray(list) ? list : []).flatMap((e: any) => (Array.isArray(e?.users) ? e.users : [])
        .map((u: any) => ({ key: String(e.key ?? ''), from: String(u?.mri ?? ''), at: Number(u?.time) || 0 }))).filter((r: StoreReaction) => r.key);
    } catch { return []; }
  };
  const SYSTEM = /^(ThreadActivity|Event)\//;
  const ROBOT = /^(?:\s|&nbsp;|<[^>]*>)*?<[^>]*(?:smilerobot|🤖)/i; // Teams keeps it as a picture: only tags before it, no text

  if (arg.op === 'conversations') {
    const manager = arg.manager ?? 'conversation-manager';
    const candidates = names.filter(n => n.startsWith(`Teams:${manager}:`));
    if (!candidates.length) throw new Error(`no database Teams:${manager}:*`);
    let best: { suffix: string; convs: any[]; newest: number } | undefined;
    for (const n of candidates) { // one set per UI language: the one Teams writes now has the newest message
      const convs = await read<any>(n, 'conversations');
      const newest = Math.max(0, ...convs.map(c => Number(c.lastMessageTimeUtc) || 0));
      if (!best || newest > best.newest) best = { suffix: n.slice(`Teams:${manager}:`.length), convs, newest };
    }
    if (!best?.convs.length) throw new Error('no conversations');
    const notes = best.convs.find(c => c.id === '48:notes'); // the self-chat: its last message is the user's own
    const me = String(notes?.lastMessage?.fromUserId ?? '');
    if (!me) throw new Error('the user\'s own id not found (no self-chat message)');
    const chats = best.convs.filter(c => c.id && c.lastMessage && ['Chat', 'Meeting', 'StreamOfNotes'].includes(c.type)).map((c): StoreChat => {
      const lm = c.lastMessage, tp = c.threadProperties ?? {};
      let mentionsMe = false;
      try { mentionsMe = JSON.parse(lm.properties?.mentions || '[]').some((m: { mri?: string }) => m.mri === me); } catch { /* no mentions */ }
      // title and preview are Teams' own, as its chat list draws them (topic, else chatTitle.shortTitle: "Name, +2" for a
      // group, "Name (вы)" for the self-chat; preview "Вы: …", a group's author by full name, "Отправлено изображение")
      return {
        id: c.id, type: c.type, title: flat(String(tp.topic || c.chatTitle?.shortTitle || '')), preview: text(String(lm.preview ?? '')),
        memberIds: (c.members ?? []).map((m: { id: string }) => m.id).filter(Boolean),
        lastId: String(lm.id ?? ''), lastAt: Number(c.lastMessageTimeUtc) || Date.parse(lm.originalarrivaltime) || 0,
        lastFrom: String(lm.fromUserId ?? ''), lastFromName: flat(String(lm.imdisplayname ?? '')),
        lastText: SYSTEM.test(lm.messagetype ?? '') ? '' : text(unquoted(String(lm.content ?? '')).rest), lastKind: String(lm.messagetype ?? ''),
        horizon: Number(String(c.properties?.consumptionhorizon ?? '').split(';')[0]) || 0, mentionsMe,
        ...(c.type === 'Meeting' ? meetingOf(tp.meeting) : {}),
      };
    });
    // where an Activity item in a channel happened, as the feed writes it: "Team · Channel". A channel (Topic) names its team
    // by teamId, the team's own record (Space, also its General channel) carries the team's name.
    const byId = new Map(best.convs.map(c => [c.id, c])), channels = best.convs.filter(c => c.type === 'Topic' || c.type === 'Space');
    const places = Object.fromEntries(channels.map(c => {
      const tp = c.threadProperties ?? {}, team = String((c.type === 'Space' ? tp : byId.get(c.teamId)?.threadProperties)?.spaceThreadTopic ?? '');
      const channel = String(tp.topic || tp.topicThreadTopic || '');
      return [c.id, team && channel ? `${team} · ${channel}` : team || channel];
    }));
    // consumptionhorizon: "<the last read message's time>;<when it was read>;<its client id>" (seen 2026-12-24)
    const reads = Object.fromEntries(channels.map(c => [c.id, Number(String(c.properties?.consumptionhorizon ?? '').split(';')[1]) || 0]));
    const last = Object.fromEntries(channels.map(c => [c.id, Number(c.lastMessageTimeUtc) || 0])); // 0: Teams gives none
    return { suffix: best.suffix, me, chats, places, reads, newest: last };
  }

  // a chain's messages as the readers take them: no system ones, no deleted, none empty (a file or a card alone kept with
  // rich), oldest first, one copy each; every: one with nothing to read too, as a bot's card
  const real = (m: any) => !SYSTEM.test(m.messageType ?? '') && !m.deletionInfo;
  const toStore = (all: any[], rich?: boolean, every?: boolean): StoreMessage[] => {
    const msgs = all.filter(m => real(m) && (!!every || (m.content ?? '') !== '' || (!!rich && attached(m).length > 0)))
      .map((m): StoreMessage => {
        // the quoted author (itemprop="mri", else the first strong) and the quoted text (itemprop="preview")
        const { rest, boxes } = unquoted(String(m.content ?? '')), quoted = boxes.map(box => ({
          who: text(between(box, /^<[a-z][^>]*itemprop="mri"/i, /^<\/[a-z]+>$/i) ?? between(box, /^<strong\b/i, /^<\/strong>$/i) ?? ''),
          text: text(between(box, /^<[a-z][^>]*itemprop="preview"/i, /^<\/[a-z]+>$/i) ?? between(box, /^<p\b/i, /^<\/p>$/i) ?? ''),
        }));
        const quote = quoted.length ? { replyTo: quoted[0]!.who, quote: quoted[0]!.text, ...(quoted.length > 1 ? { quotes: quoted.slice(1) } : {}) } : undefined;
        const subject = flat(String(m.properties?.subject ?? '')), reactions = reacted(m);
        return { id: String(m.id), at: Number(m.originalArrivalTime) || Number(m.id), author: flat(String(m.imDisplayName ?? '')), from: String(m.creator ?? ''),
          mine: !!m.isSentByCurrentUser, text: text(rest), ...quote, images: pictures(rest), ...(rich ? { links: anchors(rest), files: attached(m) } : {}),
          ...(subject ? { subject } : {}), ...(reactions.length ? { reactions } : {}), ...(ROBOT.test(rest) ? { ai: true as const } : {}) };
      })
      .filter(m => m.id) // a file or a card alone has no text: kept, as the screen keeps it (the user's own one counts as theirs)
      .sort((a, b) => a.at - b.at);
    const seen = new Set<string>(); // an edit can leave a message in two chains: the newest copy stays
    return msgs.reverse().filter(m => !seen.has(m.id) && seen.add(m.id)).reverse();
  };

  if (arg.op === 'people') { // seen 2026-12-31: ADUser and Member with no tenantId; others are Federated (with theirs), TflConsumer, BOT, or have no record
    const name = `Teams:profiles:${arg.suffix}`, own = arg.suffix.split(':')[1], known: string[] = []; // by the whole suffix, not dbOf: another account's people are not ours
    for (const id of new Set(arg.ids.filter(Boolean))) {
      const found = await read<any>(names.find(n => n === name), 'profiles', undefined, IDBKeyRange.only(id));
      if (found.some(p => p.mri === id && p.type === 'ADUser' && p.userType === 'Member' && (!p.tenantId || p.tenantId === own))) known.push(id);
    }
    return { known };
  }

  if (arg.op === 'thread') { // the post's own record only: the key, and the fields checked as well
    const chains = await read<any>(dbOf('replychain-manager', arg.suffix), 'replychains-2', undefined, IDBKeyRange.only([arg.id, arg.root]));
    const all = chains.filter(ch => ch.conversationId === arg.id && String(ch.replyChainId) === arg.root).flatMap(ch => Object.values(ch.messageMap ?? {}) as any[]);
    return { msgs: toStore(all, arg.rich, arg.rich), oldest: null }; // rich: an agent's (store.ts thread)
  }

  if (arg.op === 'threads') { // of the whole channel only the ends are looked at; read as text and out of the page go the threads asked for
    const chains = await read<any>(dbOf('replychain-manager', arg.suffix), 'replychains-2', 'latestDeliveryTimeByConversationId',
      IDBKeyRange.bound([arg.id, 0], [arg.id, Infinity]));
    const time = (m: any) => Number(m.originalArrivalTime) || Number(m.id);
    const all = chains.map(ch => ({ root: String(ch.replyChainId), msgs: (Object.values(ch.messageMap ?? {}) as any[]).filter(real) })).filter(t => t.msgs.length)
      .map(t => ({ ...t, last: t.msgs.reduce((a, b) => (time(b) > time(a) ? b : a)) }));
    return { threads: all.filter(t => time(t.last) >= arg.since).map(t => ({ root: t.root, msgs: toStore(t.msgs, true, true) })),
      ends: all.map(({ last }) => ({ at: time(last), author: flat(String(last.imDisplayName ?? '')), from: String(last.creator ?? ''), mine: !!last.isSentByCurrentUser })) };
  }

  if (arg.op === 'search') { // chat after chat: only what was found leaves the page, and one that fails is named, the others come
    const fold = (s: string) => s.toLocaleLowerCase().replace(/ё/g, 'е').replace(/[’ʼ‘`´]/g, "'"); // words.ts's: this function goes into the page alone
    const has = (msgs: StoreMessage[], title: string) => {
      const said = fold(msgs.flatMap(m => [m.mine ? 'Me' : m.author, m.subject ?? '', m.text, ...(m.files ?? []).map(f => f.name)]).join('\n'));
      return arg.any.some(words => words.some(w => w.some(v => said.includes(v))) && words.every(w => w.some(v => said.includes(v) || title.includes(v))));
    };
    const found: StoreTalk[] = [], failed: string[] = [], name = dbOf('replychain-manager', arg.suffix);
    if (!name) throw new Error('no database for replychains-2');
    const db = await open(name), end = Date.now() + 15_000; // a call into the page has 30 s: those not reached by then are named, what was found still comes
    const inTime = <T>(p: Promise<T>) => new Promise<T>((ok, no) => { const late = setTimeout(() => no(new Error('slow')), 3000); p.then(ok, no).finally(() => clearTimeout(late)); });
    try {
      for (const [i, id] of arg.ids.entries()) try {
        if (Date.now() > end) throw new Error('no time left');
        const chains = await inTime(getAll<any>(db, 'replychains-2', 'latestDeliveryTimeByConversationId', IDBKeyRange.bound([id, arg.since], [id, Infinity]))), title = fold(arg.titles[i] ?? '');
        const said = (ch: any) => Object.values(ch.messageMap ?? {}) as any[];
        const talks: StoreTalk[] = arg.by === 'post' ? chains.map(ch => ({ id, root: String(ch.replyChainId), msgs: toStore(said(ch), true) })) : [];
        if (arg.by === 'pause') for (const m of toStore(chains.flatMap(said), true).filter(m => m.at >= arg.since)) {
          const now = talks.at(-1), last = now?.msgs.at(-1);
          if (now && last && m.at - last.at <= 2 * 3_600_000) now.msgs.push(m); else talks.push({ id, msgs: [m] });
        }
        found.push(...talks.filter(x => x.msgs.length && has(x.msgs, title)));
      } catch { failed.push(id); }
    } finally { db.close(); }
    return { found, failed };
  }

  if (arg.op === 'messages' || arg.op === 'calls') {
    const chains = await read<any>(dbOf('replychain-manager', arg.suffix), 'replychains-2', 'latestDeliveryTimeByConversationId',
      IDBKeyRange.bound([arg.id, arg.since], [arg.id, Infinity]));
    const all = chains.flatMap(ch => Object.values(ch.messageMap ?? {}) as any[]);
    // Event/Call: "<partlist …>" when the first one joins, "<ended/><partlist …>" when it is over (2026-12-10); a chain newer
    // than since may hold older messages too
    if (arg.op === 'calls') return all.filter(m => m.messageType === 'Event/Call' && !m.deletionInfo)
      .map((m): StoreCallEvent => ({ at: Number(m.originalArrivalTime) || Number(m.id) || 0, ended: /^\s*<ended\b/.test(String(m.content ?? '')) }))
      .filter(e => e.at >= arg.since).sort((a, b) => a.at - b.at);
    const times = all.map(m => Number(m.originalArrivalTime) || Number(m.id) || 0).filter(Boolean);
    const unique = toStore(all, arg.rich);
    return { msgs: unique.slice(-arg.max), oldest: times.length ? Math.min(...times) : null };
  }

  if (arg.op === 'callHistory') { // the call history as Teams' Calls view lists it (seen 2026-12-05, 2026-12-11); deleted ones out
    const items = await read<any>(dbOf('call-history-manager', arg.suffix), 'call-history');
    return items.filter(c => !c.isDeleted).map((c): StoreCall => ({ id: String(c.callId ?? ''), at: String(c.startTime ?? ''),
      state: String(c.callState ?? ''), direction: String(c.callDirection ?? ''), kind: String(c.callType ?? ''),
      from: String(c.originatorParticipant?.id ?? ''), to: String(c.targetParticipant?.id ?? ''),
      name: flat(String(c.originatorParticipant?.displayName ?? '')), thread: String(c.groupChatThreadId ?? '') }));
  }

  {
    const items = (await read<any>(dbOf('activity-manager', arg.suffix), 'feed-items')).sort((a, b) => b.timestamp - a.timestamp).slice(0, arg.max);
    const out: StoreActivity[] = [];
    for (const a of items) { // the text and author are the source message's, read from the reply chains of its thread
      let author = '', body = '', root = '';
      if (a.sourceThreadId && a.sourceMessageId) {
        const chains = await read<any>(dbOf('replychain-manager', arg.suffix), 'replychains-2', 'latestDeliveryTimeByConversationId',
          IDBKeyRange.bound([a.sourceThreadId, Number(a.sourceMessageId) - 1], [a.sourceThreadId, Infinity])).catch(() => []);
        for (const ch of chains) {
          const m = (Object.values(ch.messageMap ?? {}) as any[]).find(x => String(x.id) === String(a.sourceMessageId));
          if (m) { author = flat(String(m.imDisplayName ?? '')); body = text(unquoted(String(m.content ?? '')).rest); root = String(ch.replyChainId ?? ''); break; }
        }
      }
      out.push({ id: String(a.activityId), type: String(a.activityType ?? ''), subtype: String(a.activitySubtype ?? ''), at: Number(a.timestamp) || 0,
        thread: String(a.sourceThreadId ?? ''), author, text: body, read: !!a.isRead, ...(root ? { root } : {}) });
    }
    return out;
  }
};
