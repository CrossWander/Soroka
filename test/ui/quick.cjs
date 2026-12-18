// electron test/ui/quick.cjs [page.html]: the quick view of the chats during a call (web/quick) against a stand-in of the app
// (lib.cjs), the built page by default. Rows are the list's .row, found by their title; the open chat by its header.
const { run } = require('./lib.cjs');

run('dist/ui/quick/index.html', "!!document.querySelector('.row')", ({ T, sleep, js, load, shown, click, called, emit, check }) => {
const row = title => `[...document.querySelectorAll('.row')].find(r => r.querySelector('.n span').textContent === ${JSON.stringify(title)})`;
const head = () => js(`document.querySelector('.head b').textContent`);
const texts = () => js(`[...document.querySelectorAll('.msgs .bub')].map(b => b.innerText)`);
const pick = async title => { await js(`${row(title)}.click()`); await sleep(300); };

return {
  async list() {
    await load();
    const titles = await js(`[...document.querySelectorAll('.row .n span')].map(s => s.textContent)`);
    const weight = await js(`+getComputedStyle(${row('Олена Приклад')}.querySelector('.n span')).fontWeight`);
    const dot = await js(`!!${row('Олена Приклад')}.querySelector('.dot')`);
    const at = await js(`${row('Дейлі команди')}.querySelector('.at')?.textContent`);
    const sel = await js(`${row('Проєкт · Каса')}.classList.contains('sel')`);
    check('the list, newest first, as drawn: unread bold with a dot, a mention with @, the open chat marked',
      titles.join('|') === 'Олена Приклад|Проєкт · Каса|Дейлі команди|Іван Петренко|Марія Коваль|(ви)|Підтримка POS' && weight >= 600 && dot && at === '@' && sel,
      JSON.stringify({ titles, weight, dot, at, sel }));
  },
  async open() {
    await load();
    const all = await texts();
    const mine = await js(`(m => getComputedStyle(m).alignSelf)(document.querySelector('.m.mine'))`);
    const seen = [await shown('Ви: Звіт допишу після дейлі'), await shown('👍 2'), await shown(T('quick.image')), await shown(T('quick.loading')), await shown(T('quick.today'))];
    check('the open chat: its title, the 4 messages, the user\'s on the right, a quote, a reaction, a picture, the loading line, the day',
      (await head()) === 'Проєкт · Каса' && all.length === 4 && all[0].includes('Тести на препроді зелені') && all[1].includes('Звіт допишу після дейлі 👍')
      && all[3].includes('Ок. Тоді реліз переносимо на четвер.') && mine === 'flex-end' && seen.every(Boolean), JSON.stringify({ all, mine, seen }));
  },
  async another() {
    await load();
    await pick('Олена Приклад');
    const asked = await called('quick:messages'), picked = await called('quick:pick');
    const all = await texts();
    check('another chat clicked: its messages are asked for, Teams is told to open it, it shows with its file',
      asked.some(a => a[0] === 'c1') && JSON.stringify(picked) === JSON.stringify([['c1', 'Олена Приклад']]) && (await head()) === 'Олена Приклад'
      && all.length === 1 && all[0].includes('Глянь, будь ласка, оновлений макет') && (await shown('📎 макет-v3.pdf'))
      && (await js(`${row('Олена Приклад')}.classList.contains('sel')`)), JSON.stringify({ asked, picked, all }));
  },
  async empty() { // Review Focus 2: no messages saved, the compose line still at the bottom
    await load();
    await pick('Марія Коваль');
    const n = await js(`document.querySelectorAll('.msgs .m').length`);
    const low = await js(`(c => c.getBoundingClientRect().bottom > innerHeight - 40)(document.querySelector('.compose'))`);
    check('a chat with no messages: an empty message area, the loading line at the bottom',
      (await head()) === 'Марія Коваль' && n === 0 && (await shown(T('quick.loading'))) && low, JSON.stringify({ n, low }));
  },
  async unread() { // Review Focus 1: a chat not read keeps what was shown, and Teams' target with it
    await load();
    await pick('Іван Петренко');
    const all = await texts(), picked = await called('quick:pick');
    check('a chat not read keeps what was shown',
      (await head()) === 'Проєкт · Каса' && all.length === 4 && picked.length === 0 && (await js(`${row('Проєкт · Каса')}.classList.contains('sel')`)),
      JSON.stringify({ all, picked }));
  },
  async long() { // Review Focus 5: very long titles and previews cut on one line
    const chats = require('./fixture.json').quick.chats.map(c => (c.id === 'c4' ? { ...c, title: 'Д'.repeat(200), preview: 'П'.repeat(300) } : c));
    await load(undefined, { quick: { chats } });
    const [tall, short, cut] = await js(`(rows => [rows[3].offsetHeight, rows[4].offsetHeight, rows[3].querySelector('.n span').scrollWidth > rows[3].querySelector('.n span').clientWidth])([...document.querySelectorAll('.row')])`);
    check('long titles cut on one line', tall === short && cut, JSON.stringify({ tall, short, cut }));
  },
  async going() {
    await load();
    await emit('quick:going');
    const [going, events] = await js(`[document.documentElement.classList.contains('going'), getComputedStyle(document.documentElement).pointerEvents]`);
    check('going: the page fades out and takes no clicks', going && events === 'none', JSON.stringify({ going, events }));
  },
};
});
