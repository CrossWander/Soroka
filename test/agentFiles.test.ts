// The files an agent sends with its reply (agentFiles.ts): what is refused before the user is asked, and what the user is shown.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { lookAt } from '../src/agentFiles';
import { fileLine, withFiles } from '../src/shared/files';

const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'soroka-files-'))), own = path.join(dir, 'Soroka');
fs.mkdirSync(own);
const put = (name: string, text = 'звіт') => { const p = path.join(dir, name); fs.writeFileSync(p, text); return p; };
const report = put('звіт.txt'), key = put('Soroka/token.txt');
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const refused = async (files: unknown) => { try { await lookAt(files, own); return 'taken'; } catch (e) { return `${(e as { status?: number }).status} ${(e as Error).message}`; } };

test('a file: its path, size and time of change; the same one named twice goes once', async () => {
  const s = fs.statSync(report);
  expect(await lookAt([report, report.toUpperCase().replaceAll('\\', '/')], own)).toEqual([{ path: report, size: 8, at: s.mtimeMs }]);
});

test('refused, with the reason to the agent: not a list, none, over 5, not a full path, not there, a folder, empty, too big', async () => {
  const big = put('big.bin');
  fs.truncateSync(big, 50 * 1024 * 1024 + 1);
  for (const bad of ['x', {}, [], [1], ['']]) expect(await refused(bad)).toMatch(/^400 files: /);
  expect(await refused(Array(6).fill(report))).toMatch(/^400 .*at most 5/);
  for (const p of ['звіт.txt', '.\\звіт.txt', '\\звіт.txt', 'C:звіт.txt', '/c/звіт.txt', `file:///${report}`]) expect(await refused([p]), p).toMatch(/^400 .*full path/);
  expect(await refused([path.join(dir, 'нема.txt')])).toMatch(/^400 .*not there/);
  expect(await refused([dir])).toMatch(/^400 .*not a file/);
  expect(await refused([put('empty.txt', '')])).toMatch(/^400 .*empty/);
  expect(await refused([big])).toMatch(/^400 .*50 MB/);
  expect(await refused([report, dir]), 'one bad file holds them all').toMatch(/^400 /);
});

// A network path would hand the user's Windows sign-in to that server before anyone is asked: not even looked at
test('refused: a network path, a device path, a stream of a file, a name that draws as another', async () => {
  for (const p of ['\\\\server\\share\\a.txt', '//server/share/a.txt', `\\\\?\\${report}`, `${report}:hidden`, `${report}::$DATA`, `${dir}\\зв\u202Etxt.exe`, `${dir}\\зв\u200Bіт.txt`, `${dir}\\зв\u00ADіт.txt`, `${dir}\\a\n📎 b.txt`,
    ...['\u3164', '\u2800', '\u034f', '\ufe0f', '\u00a0', '\u3000', '   '].map(blank => `${dir}\\звіт.txt${blank}.exe`)])
    expect(await refused([p]), p).toMatch(/^400 .*full path/);
});

test('Soroka\'s own data is refused, whichever way it is named; a link is shown as the file it leads to', async () => {
  const link = path.join(dir, 'docs'), away = path.join(dir, 'away');
  fs.symlinkSync(own, link, 'junction');
  fs.mkdirSync(away); fs.symlinkSync(away, path.join(dir, 'other'), 'junction');
  const real = put('away/a.txt');
  for (const p of [key, key.toUpperCase(), path.join(link, 'token.txt'), `${dir}\\away\\..\\Soroka\\token.txt`]) expect(await refused([p]), p).toMatch(/^400 .*Soroka's own/);
  expect((await lookAt([path.join(dir, 'other', 'a.txt')], own)).map(f => f.path)).toEqual([real]);
  expect(await refused([put('Soroka-notes.txt')]), 'a name that only starts like the folder').toBe('taken');
});

test('what the user reads: the whole path and the size in their language; the name alone where there is little room', () => {
  const f = (size: number) => fileLine({ path: 'C:\\Звіти\\каса.log', size, at: 0 }, 'uk-UA').replace(/\s/g, ' ');
  expect([f(12), f(12_800), f(3_250_000)]).toEqual(['📎 C:\\Звіти\\каса.log · 12 Б', '📎 C:\\Звіти\\каса.log · 12,5 кБ', '📎 C:\\Звіти\\каса.log · 3,1 МБ']);
  expect(withFiles('Ось лог', [{ path: 'C:\\Звіти\\каса.log', size: 1, at: 0 }])).toBe('Ось лог\n📎 каса.log');
  expect([withFiles('', [{ path: 'C:\\a.txt', size: 1, at: 0 }]), withFiles('Так')]).toEqual(['📎 a.txt', 'Так']);
});
