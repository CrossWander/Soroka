// The Teams page's preload: runs what callMode.ts has for it before the page's own scripts. A preload and not the debugger: that
// one misses the first load. Nothing of Soroka's is handed to the page.
import { ipcRenderer, webFrame } from 'electron';
void webFrame.executeJavaScript(ipcRenderer.sendSync('teams:start') as string);
