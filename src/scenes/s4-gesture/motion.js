import { gsap } from 'gsap';
import { cone, sphereScatter } from '../../engine/layouts.js';
import { rng } from '../../engine/random.js';

export const count = 800;
export const duration = 20;
export const gripTime = .65;
export const releaseTime = .6;
export const assemble = gsap.parseEase('power3.inOut');
export const explode = gsap.parseEase('expo.out');
export const photoEase = gsap.parseEase('power2.inOut');
const clamp = value => Math.max(0, Math.min(1, value));

export function recordFrame(time) {
  const gathering = (time >= 3 && time < 5) || (time >= 15 && time < 17);
  const boom = time >= 13 && time < 14.2;
  const progress = gathering ? assemble((time - (time < 5 ? 3 : 15)) / 2)
    : boom ? explode((time - 13) / 1.2) : 1;
  const spread = gathering ? 1 - progress : boom ? progress : Number(time < 3 || (time >= 14.2 && time < 15));
  const yaw = time >= 6 && time < 9 ? .87 * Math.sin((time - 6) * Math.PI * 2 / 3) : 0;
  const grip = time < 12 ? photoEase(clamp((time - 9) / gripTime))
    : 1 - photoEase(clamp((time - 12) / releaseTime));
  const pulse = boom ? Math.sin(Math.PI * Math.min(1, (time - 13) / .75)) : 0;
  return { spread, progress, gathering, yaw, grip, pulse };
}

export function createMotion(seed) {
  const random = rng(seed + 57);
  const tree = cone({ count, height: 7.6, radius: 2.76, seed });
  const sphere = sphereScatter({ count, radius: 9, seed: seed + 19 });
  const phase = Float32Array.from({ length: count }, () => random() * Math.PI * 2);
  const speed = Float32Array.from({ length: count }, () => .43 + random() * .66);
  const scatter = new Float32Array(tree.length);
  const positions = new Float32Array(tree.length);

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

  return { tree, positions, phase, drifting, between };
}
