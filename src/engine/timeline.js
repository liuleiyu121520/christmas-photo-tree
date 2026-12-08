import { gsap } from 'gsap';
import { readParams } from './params.js';

export function createSceneTimeline({ duration, build }) {
  const { record, t } = readParams();
  window.__ready = false;
  window.__seeked = false;
  const tl = gsap.timeline({ paused: true });
  tl.to({}, { duration }, 0);
  build?.(tl);
  window.__timeline = tl;

  if (t !== null) tl.pause(Math.min(t, duration), false);
  else if (record) tl.play(0);
  return tl;
}
