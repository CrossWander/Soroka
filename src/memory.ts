// The page's memory: what a hidden Soroka gives back to Windows (trimRam), and the pages back to the user's (memoryBack)
import { app, BrowserWindow } from 'electron';
import { log, errorText, lowMemory } from './base';
import { ring, callWin, callPage } from './calls';
import { teamsPage } from './teamsWindow';
import { drawnIn } from './callWindow';

// the Teams page's private bytes, MB: what a trim leaves, and what grows over a day
export const pageMB = () => Math.round((app.getAppMetrics().find(m => m.pid === teamsPage.getOSProcessId())?.memory.privateBytes ?? 0) / 1024);
let win32: { empty(pid: number): void; lowPriority(pid: number, low: boolean): void } | null | undefined;
function kernel32() {
  if (win32 === undefined) try {
    if (process.platform !== 'win32') throw new Error('not Windows');
    const k32 = (require('koffi') as typeof import('koffi')).load('kernel32.dll');
    const open = k32.func('void *__stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)');
    const empty = k32.func('bool __stdcall K32EmptyWorkingSet(void *process)'), close = k32.func('bool __stdcall CloseHandle(void *handle)');
    const setInfo = k32.func('bool __stdcall SetProcessInformation(void *process, int infoClass, void *info, uint32_t size)');
    const withProcess = (pid: number, access: number, fn: (h: unknown) => void) => { const h = open(access, false, pid); if (h) { fn(h); close(h); } };
    win32 = {
      empty: pid => withProcess(pid, 0x0500, h => empty(h)), // PROCESS_SET_QUOTA | PROCESS_QUERY_INFORMATION
      // ProcessMemoryPriority (0): MEMORY_PRIORITY_LOW (2) or NORMAL (5); PROCESS_SET_INFORMATION
      lowPriority: (pid, low) => withProcess(pid, 0x0200, h => setInfo(h, 0, new Uint32Array([low ? 2 : 5]), 4)),
    };
  } catch (e) { win32 = null; if (process.platform === 'win32') log('trim:', errorText(e)); }
  return win32;
}
// What a hidden Soroka does not touch leaves RAM for the page file, as the Teams app does in the background (Windows only):
// measured 1.6 GB of RAM down to ~150 MB; the window opens a moment slower after. During a call only the other pages: the
// chats page is a second Teams, ~800 MB. A hidden page touches nearly all of it again within 10 min (the log: 5 MB → 700+),
// which on a computer short of memory means reading it back from the page file each time: there the pages only get a low
// memory priority instead, which Windows gives up first when memory runs short, and the user's own programs keep theirs.
export let trimmedAt = 0;
export const sounding = () => !!ring || !!teamsPage?.isCurrentlyAudible(); // a card with its ring up; a meeting's sound with its window shut, a voice message
export function trimRam() {
  if (process.platform !== 'win32' || sounding()) return;
  const k = kernel32();
  const ram = () => Math.round(app.getAppMetrics().reduce((s, m) => s + m.memory.workingSetSize, 0) / 1024); // MB
  const before = ram();
  // what is on screen (a card, "Replies") stays in RAM: paged out, it would stall under the user's eyes
  const shown = new Set([...BrowserWindow.getAllWindows().filter(w => w.isVisible()).map(w => w.webContents.getOSProcessId()), ...drawnIn()]);
  if (callPage && !callPage.isDestroyed()) shown.add(callPage.getOSProcessId());
  // in a call its sound, video and GPU processes stay too: paged out, they would stutter
  for (const m of app.getAppMetrics()) if (!shown.has(m.pid) && (!callWin || m.type === 'Tab')) lowMemory ? k?.lowPriority(m.pid, true) : k?.empty(m.pid);
  trimmedAt = Date.now();
  // a complaint about memory can be traced; the Teams page's private bytes, which a trim leaves, show whether it grows
  log(lowMemory ? `trim: memory priority low, RAM ${before} MB, Teams page ${pageMB()} MB private` : `trim: RAM ${before} → ${ram()} MB, Teams page ${pageMB()} MB private`);
}
// the window back in use: its pages are the user's again, not the first to go
export const memoryBack = () => { if (lowMemory) for (const m of app.getAppMetrics()) kernel32()?.lowPriority(m.pid, false); };
