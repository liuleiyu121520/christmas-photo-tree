import { gsap } from 'gsap';
import { cone, sphereScatter } from '../../engine/layouts.js';
import { rng } from '../../engine/random.js';

export const count = 800;
export const duration = 30;
export const gripTime = .65;
export const releaseTime = .6;
export const assemble = gsap.parseEase('power3.inOut');
export const explode = gsap.parseEase('expo.out');
export const photoEase = gsap.parseEase('power2.inOut');
const clamp = value => Math.max(0, Math.min(1, value));

const cues = [
  [0, 'open'], [3, 'fist'], [6, 'wand'], [9, 'pinch'], [12, 'peace'],
  [14.5, 'thumb'], [17, 'heart'], [21, 'stretch'], [24, 'open'], [27, 'fist'],
];

export function cueAt(time) {
  for (let i = cues.length - 1; i >= 0; i--) {
    const [at, id] = cues[i];
    if (time >= at) return { id, age: time - at, at };
  }
  return { id: 'open', age: 0, at: 0 };
}

export function recordFrame(time) {
  const cue = cueAt(time);
  const { id, age } = cue;
  const gathering = id === 'fist';
  const spread = gathering ? 1 - assemble(clamp(age / 2.2))
    : id === 'open' ? (time < 3 ? 1 : explode(clamp(age / 1.25))) : 0;
  const heart = id === 'heart' ? photoEase(clamp(age / 1.3))
    : id === 'stretch' ? 1 - photoEase(clamp(age / .95)) : 0;
  const stretch = id === 'stretch' ? Math.sin(Math.PI * clamp(age / 3)) ** 2 : 0;
  const grip = id === 'pinch'
    ? photoEase(clamp(age / gripTime)) * (1 - photoEase(clamp((age - 2.38) / releaseTime))) : 0;
  return {
    ...cue, spread, gathering, heart, grip,
    scale: 1 + .46 * stretch, roll: .12 * stretch, yaw: 0,
    pulse: time >= 24 && time < 24.75 ? Math.sin(Math.PI * age / .75) : 0,
    fireAge: time >= 14.5 ? time - 14.5 : Infinity,
    shots: time >= 12 ? [{ serial: -1, age: time - 12 }] : [],
    greeting: time, time,
  };
}

export function createMotion(seed) {
  const random = rng(seed + 57);
  const tree = cone({ count, height: 7.6, radius: 2.76, seed });
  const sphere = sphereScatter({ count, radius: 9, seed: seed + 19 });
  const phase = Float32Array.from({ length: count }, () => random() * Math.PI * 2);
  const speed = Float32Array.from({ length: count }, () => .43 + random() * .66);
  const scatter = new Float32Array(tree.length);
  const positions = new Float32Array(tree.length);
  const heartLayout = new Float32Array(tree.length);

  // Sample concentric heart contours with front and back surfaces. Extra points on
  // the rim keep the notch and the tip legible when the volume turns.
  for (let i = 0; i < count; i++) {
    const a = i * 2.399963229728653;
    const radius = i % 4 === 0 ? 1 : Math.sqrt(random());
    const x = 16 * Math.sin(a) ** 3;
    const y = 13 * Math.cos(a) - 5 * Math.cos(2*a) - 2 * Math.cos(3*a) - Math.cos(4*a);
    heartLayout.set([
      .184 * x * radius, .18 * (y + 2) * radius + .55,
      (i % 2 ? 1 : -1) * 1.18 * Math.sqrt(1 - radius * radius),
    ], i * 3);
  }

  for (let i = 0; i < count; i++) {
    const j = i * 3;
    const taper = .5 - tree[j + 1] / 7.6;
    // 将均匀体积采样改成近似均匀高度，让尖部也有照片形成清晰轮廓。
    const branch = .085 + .915 * taper ** 3;
    const stem = i < 22;
    const scale = stem ? .1 : branch / taper * (i % 3 === 0 ? 1.08 : 1);
    tree[j] *= scale;
    tree[j + 1] = stem ? -4.08 + random() * .34 : 3.98 - branch * 7.6;
    tree[j + 2] *= scale;
    if (stem) {
      tree[j] *= .7;
      tree[j + 2] *= .7;
    }
  }
  positions.set(tree);

  function drifting(time) {
    for (let i = 0; i < count; i++) {
      const j = i * 3;
      const wave = phase[i] + time * speed[i];
      scatter[j] = sphere[j] + .28 * Math.sin(wave);
      scatter[j + 1] = sphere[j + 1] + .32 * Math.sin(wave * .71 + i);
      scatter[j + 2] = sphere[j + 2] + .25 * Math.cos(wave);
    }
    return scatter;
  }

  function between(from, to, progress, spiral) {
    const align = Math.min(1, progress * 3);
    for (let j = 0; j < positions.length; j += 3) {
      const x = from[j], y = from[j + 1], z = from[j + 2];
      positions[j + 1] = y + (to[j + 1] - y) * progress;
      if (spiral) {
        const a = Math.atan2(z, x);
        // 一圈半会转到对侧，因此先向落点的对侧校正角度。
        const difference = Math.atan2(to[j + 2], to[j]) - Math.PI - a;
        const shortest = Math.atan2(Math.sin(difference), Math.cos(difference));
        const angle = a + shortest * align * align * (3 - 2 * align) + 3 * Math.PI * progress;
        const r = Math.hypot(x, z);
        const radius = r + (Math.hypot(to[j], to[j + 2]) - r) * progress;
        positions[j] = radius * Math.cos(angle);
        positions[j + 2] = radius * Math.sin(angle);
      } else {
        positions[j] = x + (to[j] - x) * progress;
        positions[j + 2] = z + (to[j + 2] - z) * progress;
      }
    }
  }

  function layout({ time, spread, gathering, heart }) {
    if (spread === 0) positions.set(tree);
    else if (spread === 1) positions.set(drifting(time));
    else if (gathering) between(drifting(time), tree, 1 - spread, true);
    else between(tree, drifting(time), spread, false);

    if (heart > 0) {
      const angle = .28 * Math.sin(time * .62);
      const c = Math.cos(angle), s = Math.sin(angle);
      for (let j = 0; j < positions.length; j += 3) {
        const x = heartLayout[j], z = heartLayout[j + 2];
        positions[j] += (x * c + z * s - positions[j]) * heart;
        positions[j+1] += (heartLayout[j+1] - positions[j+1]) * heart;
        positions[j+2] += (z * c - x * s - positions[j+2]) * heart;
      }
    }
    return positions;
  }

  return { tree, positions, phase, layout };
}
