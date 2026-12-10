// The top of a page that starts at the window's top (the panel, the settings) while Teams' header is the window's title
// bar (src/titleBar.ts frame()): --frame-top is the band that moves the window, --frame-right the width Windows' — ☐ ✕ take
// over its right end; html.framed while there is a band. With Soroka's own strip the page sits under it: no band.
import { invoke, on } from './bridge';
import type { Frame } from '../../src/shared/ipc';

export function watchFrame() {
  const set = (f: Frame) => {
    const root = document.documentElement;
    root.style.setProperty('--frame-top', `${f.top}px`);
    root.style.setProperty('--frame-right', `${f.right}px`);
    root.classList.toggle('framed', f.top > 0);
  };
  on('frame', set);
  void invoke('frame:get').then(set);
}
