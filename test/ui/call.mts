// electron test/ui/call.mts [page.html]: the incoming call card against a stand-in of the app (lib.mts), the built page by
// default. Its parts by their classes (.card, .kind, .title, .avatar, .buttons, .close); the ring is what main sends
// (src/calls.ts ringView), as an event at load (atLoad) or later (emit).
import { run } from './lib.mts';

run('dist/ui/call/index.html', `document.querySelectorAll('.buttons button').length > 0`, ({ T, sleep, js, load, called, emit, check }) => {
// Teams' own toast: its buttons by their number there, the order the user sees is the card's
const call = { kind: 'call', title: 'Олена Приклад', message: '', live: true, buttons: [
  { label: 'Прийняти', reject: false }, { label: 'Відхилити', reject: true }, { label: 'Прийняти з відео', reject: false }, { label: 'Повідомлення', reject: false }] };
const meeting = { kind: 'meeting', title: 'Планування', message: 'Іван Петренко', live: true, buttons: [{ label: 'Приєднатися', reject: false }, { label: 'Закрити', reject: true }] };
const at = (ring: object) => ({ atLoad: [['ring', ring]] });
// what the card shows: the lines, the avatar, the buttons (class, visible text, title)
type Card = { live: boolean; avatar: string; kind: string; kindTitle: string; error: boolean; title: string; titleTitle: string;
  buttons: [cls: string, text: string, title: string, disabled: boolean][] };
const card = (): Promise<Card> => js(`({ live: document.querySelector('.card').classList.contains('live'), avatar: document.querySelector('.avatar').textContent,
  kind: document.querySelector('.kind').textContent, kindTitle: document.querySelector('.kind').title, error: document.querySelector('.kind').classList.contains('error'),
  title: document.querySelector('.title').textContent, titleTitle: document.querySelector('.title').title,
  buttons: [...document.querySelectorAll('.buttons button')].map(b => [b.className, b.textContent.trim(), b.title, b.disabled]) })`);
const buttons = async () => (await card()).buttons.map(([cls, text, title]) => [cls, text, title]);
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

return {
  async order() {
    await load(undefined, at(call));
    const got = await buttons();
    const want = [['video', '', 'Прийняти з відео'], ['yes', T('call.accept'), 'Прийняти'], ['no', T('call.decline'), 'Відхилити'], ['other', 'Повідомлення', 'Повідомлення']];
    const c = await card();
    check('order: video (an icon), accept (green), decline (red), then Teams\' others; the call is incoming and pulses',
      eq(got, want) && c.live && c.kind === T('call.incoming') && c.title === 'Олена Приклад' && c.avatar === 'ОП', JSON.stringify({ got, c }));
  },
  async videoLabel() { // the icon button has no text: its label is what a screen reader reads
    await load(undefined, at(call));
    const label = await js(`document.querySelector('.buttons .video').getAttribute('aria-label')`);
    check('videoLabel: the video button is named by Teams\' label', label === 'Прийняти з відео', String(label));
  },
  async meetingLive() {
    await load(undefined, at(meeting));
    const c = await card();
    check('meetingLive: a started meeting: 📅, who started it, Join (green), decline',
      c.avatar === '📅' && c.live && c.kind === `${T('call.meeting')} · Іван Петренко` && c.kindTitle === c.kind && c.title === 'Планування' && c.titleTitle === 'Планування'
      && eq(c.buttons.map(b => b.slice(0, 2)), [['yes', T('call.join')], ['no', T('call.decline')]]), JSON.stringify(c));
  },
  async meetingGone() {
    await load(undefined, at({ ...meeting, live: false }));
    const c = await card();
    check('meetingGone: Teams\' toast gone: «Join» only, no pulse, the text says the meeting is on',
      !c.live && c.kind === `${T('call.meetingGone')} · Іван Петренко` && eq(c.buttons.map(b => b.slice(0, 2)), [['yes', T('call.join')]]), JSON.stringify(c));
  },
  async initials() {
    await load(undefined, at(call));
    const names = [['Олена Приклад', 'ОП'], ['ivan petrenko jr', 'IP'], ['Іван', 'І'], ['3 ivan', 'I'], ['123', '📞'], ['', '📞']];
    const got = [];
    for (const [title] of names) { await emit('ring', { ...call, title }); await sleep(100); got.push(await js(`document.querySelector('.avatar').textContent`)); }
    const empty = await js(`document.querySelector('.title').textContent`); // no name: the line says what it is
    check('initials: two words\' first letters, one word one letter, none: 📞; no name: «Incoming call»', eq(got, names.map(n => n[1])) && empty === T('call.incoming'), JSON.stringify({ got, empty }));
  },
  async started() {
    await load(undefined, at({ kind: 'meeting', title: 'Щоденна нарада', message: '', live: false, at: '09:30', buttons: [{ label: 'Приєднатися', reject: false }] }));
    const c = await card();
    check('started: the meeting card: 📅, «Started at 09:30», the meeting, Join only, no pulse',
      c.avatar === '📅' && !c.live && c.kind === T('call.started', { at: '09:30' }) && c.title === 'Щоденна нарада' && eq(c.buttons.map(b => b.slice(0, 2)), [['yes', T('call.join')]]), JSON.stringify(c));
  },
  async mailNow() { // a meeting of the work mail's calendar at its start (mail.ts): the card's own words, not Teams'
    const now = { kind: 'meeting', title: 'Звіт', message: '10:00–10:30 · Кімната 5', live: false, now: true, buttons: [{ label: 'Підключитися', reject: false }] };
    await load(undefined, at(now));
    const c = await card(), close = await js(`document.querySelector('.close').title`);
    check('mailNow: «Зараз», the time and the place, one green Join by its own label, no pulse, ✕ just closes',
      c.avatar === '📅' && !c.live && c.kind === `${T('mail.now')} · 10:00–10:30 · Кімната 5` && c.title === 'Звіт' && eq(c.buttons.map(b => b.slice(0, 2)), [['yes', 'Підключитися']])
      && close === T('toast.close'), JSON.stringify({ c, close }));
    await emit('ring', { ...now, message: `10:00–10:30 · https://example.test/${'x'.repeat(200)}`, buttons: [] });
    await sleep(100);
    const bare = await js(`({ rows: document.querySelectorAll('.buttons').length, wide: document.querySelector('.kind').scrollWidth <= document.querySelector('.kind').clientWidth })`);
    check('mailNow: no link: no buttons and no empty row; a long place breaks inside the card', eq(bare, { rows: 0, wide: true }), JSON.stringify(bare));
  },
  async nameless() {
    await load(undefined, at({ ...meeting, title: '' }));
    const title = await js(`document.querySelector('.title').textContent`);
    check('nameless: a meeting without a title says «A meeting started»', title === T('call.meeting'), title);
  },
  async click() {
    await load(undefined, at(call));
    await js(`document.querySelector('.buttons .video').click()`);
    await sleep(200);
    const c = await card();
    check('click: a button asks for Teams\' own button by its number, and every button waits', eq(await called('ring:click'), [[2, 'Олена Приклад']]) && c.buttons.every(b => b[3]) && !c.error, JSON.stringify(c.buttons));
  },
  async clickIndex() {
    await load(undefined, at(call));
    await js(`document.querySelector('.buttons .no').click()`);
    await sleep(100);
    check('clickIndex: decline is Teams\' button 1, wherever the card puts it', eq(await called('ring:click'), [[1, 'Олена Приклад']]));
  },
  async clickFails() {
    await load(undefined, { ...at(call), fail: ['ring:click'] });
    await js(`document.querySelector('.buttons .yes').click()`);
    await sleep(50);
    const waiting = (await card()).buttons.every(b => b[3]);
    await sleep(400);
    const c = await card();
    check('clickFails: a click that did not reach Teams enables the buttons and says so in red', waiting && c.buttons.every(b => !b[3]) && c.error && c.kind === 'stub: failed' && c.kindTitle === 'stub: failed',
      JSON.stringify({ waiting, c }));
    await emit('ring', call); // Teams rings on: the card is as new
    await sleep(100);
    const again = await card();
    check('clickFails: the next ring clears the error', !again.error && again.kind === T('call.incoming') && again.buttons.every(b => !b[3]), JSON.stringify(again));
  },
  async dismiss() {
    await load(undefined, at(call));
    const title = await js(`document.querySelector('.close').title`);
    await js(`document.querySelector('.close').click()`);
    await sleep(100);
    check('dismiss: ✕ hides the card (the call goes on in Teams)', title === T('call.hide') && eq(await called('ring:dismiss'), [['Олена Приклад']]), title);
  },
  async size() {
    await load(undefined, at(call));
    const first = await called('ring:size');
    const h = await js(`document.querySelector('.card').offsetHeight + 32`); // + margins left for the shadow
    const shown = await js(`document.querySelector('.card').classList.contains('shown')`);
    await emit('ring', { ...call, message: 'слово '.repeat(300) }); // two lines: taller (the page is wider than the card, so a long label would still fit one row)
    await sleep(200);
    const second = await called('ring:size');
    const h2 = await js(`document.querySelector('.card').offsetHeight + 32`);
    check('size: the window is asked for the card\'s height + 32, again when the card changes; then the card slides in',
      eq(first, [[h]]) && shown && second.length === 2 && second[1][0] === h2 && h2 > h, JSON.stringify({ first, h, shown, second, h2 }));
  },
  async atLoad() { // main sends the ring as the page loads: the card shows it, and a later one replaces it
    await load(undefined, at(meeting));
    const first = (await card()).title;
    await emit('ring', call);
    await sleep(100);
    check('atLoad: the ring sent as the page loads is shown; the next replaces it', first === 'Планування' && (await card()).title === 'Олена Приклад', first);
  },
  async atLoadBeforeTexts() { // the texts come late (the app is busy): the ring sent meanwhile is not lost
    await load(undefined, { ...at(meeting), slow: { 'i18n:get': 800 } });
    check('atLoadBeforeTexts: a ring that comes before the texts is shown once they are in', (await card()).title === 'Планування', (await card()).title);
  },
  async nullRing() { // main sends null for a card with nothing to show: the card keeps what it has
    await load(undefined, at(call));
    await emit('ring', null);
    await sleep(100);
    check('nullRing: no ring changes nothing', (await card()).title === 'Олена Приклад' && (await called('ring:size')).length === 1);
  },
  async text() { // a caller's name and Teams' own labels are Teams' texts: shown as they are, never as markup
    const evil = '<img src=x onerror="window.__pwn=1">';
    await load(undefined, at({ ...call, title: evil, message: '<b>x</b>', buttons: [
      { label: evil, reject: false }, { label: '<i>Відхилити</i>', reject: true }, { label: '<b>відео</b>', reject: false }, { label: evil + 'other', reject: false }] }));
    await sleep(300);
    const c = await card();
    const markup = await js(`document.querySelectorAll('.card img, .card b, .card i').length`);
    const pwn = await js(`window.__pwn === undefined`);
    check('text: names and Teams\' labels are text, not markup', c.title === evil && c.kind === `${T('call.incoming')} · <b>x</b>` && c.buttons.some(b => b[1] === evil + 'other')
      && c.buttons.some(b => b[2] === '<b>відео</b>') && markup === 0 && pwn, JSON.stringify({ c, markup, pwn }));
  },
};
});
