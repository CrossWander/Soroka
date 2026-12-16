// The overlay page of the call window's motion: draws its frames (src/shared/motion.ts) on one card in the call screen's
// colour. Hidden till its first frame is drawn: that answer goes by a timer, as a hidden page gets
// no animation frames; the rest run on them once it shows (src/callMotion.ts playMotion).
import { invoke, on } from '../shared/bridge';
import { motionFrame, type Frame, type MotionMsg } from '../../src/shared/motion';

const card = document.getElementById('card') as HTMLDivElement;
let job: Extract<MotionMsg, { op: 'play' }> | null = null;

const draw = (f: Frame) => {
  const r = f.rect;
  Object.assign(card.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${Math.max(1, r.w)}px`, height: `${Math.max(1, r.h)}px`,
    opacity: String(f.opacity), borderRadius: `${f.radius}px` });
};
const frame = (t: number) => motionFrame(job!.kind, job!.open, t, job!.from, job!.to);

on('motion', m => {
  if (m.op === 'play') {
    job = m;
    card.style.transition = '';
    card.style.background = m.dark ? '#1f1f1f' : '#f5f5f5';
    draw(frame(0));
    card.hidden = false;
    setTimeout(() => void invoke('motion:state', 'ready'), 0);
  } else if (m.op === 'go' && job) {
    const t0 = performance.now();
    const step = (now: number) => {
      const f = frame((now - t0) / 1000);
      draw(f);
      if (f.done) requestAnimationFrame(() => void invoke('motion:state', 'done'));
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  } else if (m.op === 'fade') { // the real window is up under it: the card gives way
    card.style.transition = 'opacity 80ms linear';
    card.style.opacity = '0';
  } else if (m.op === 'clear') { card.hidden = true; job = null; }
});
