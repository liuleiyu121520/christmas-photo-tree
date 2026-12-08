import { rng } from '../../engine/random.js';

export const STEP = 1 / 60;
export const COUNT = 160;
export const FLOOR = -1.64;
export const HERO_X = .96;
export const HERO_Z = 1.38;

const RADIUS = 2.75;
const GROUND_RADIUS = 2.07;

export function createSnow(seed) {
  const positions = new Float32Array(COUNT * 3);
  const homes = new Float32Array(COUNT * 3);
  const velocities = new Float32Array(COUNT * 3);
  const rotations = new Float32Array(COUNT);
  const spins = new Float32Array(COUNT);
  const phases = new Float32Array(COUNT);
  const settled = new Uint8Array(COUNT);
  let random;
  let time = 0;

  function reset() {
    random = rng(seed);
    time = 0;
    velocities.fill(0);
    settled.fill(1);
    for (let i = 0; i < COUNT; i++) {
      let x;
      let z;
      do {
        const angle = random() * Math.PI * 2;
        const radius = Math.sqrt(random()) * GROUND_RADIUS;
        x = Math.cos(angle) * radius;
        z = Math.sin(angle) * radius;
      } while (Math.hypot(x + .95, z + .22) < .75 || (x > .25 && x < 1.54 && z > -.78 && z < .64));
      if (i === 0) {
        x = HERO_X;
        z = HERO_Z;
      }
      positions.set([x, FLOOR, z], i * 3);
      homes.set([x, FLOOR, z], i * 3);
      rotations[i] = random() * Math.PI * 2;
      spins[i] = 0;
      phases[i] = random() * Math.PI * 2;
    }
  }

  function shake(strength = 1, direction = 1) {
    const force = Math.max(.5, Math.min(1.5, strength));
    const turn = direction < 0 ? -1 : 1;
    for (let i = 0; i < COUNT; i++) {
      const offset = i * 3;
      const x = positions[offset];
      const z = positions[offset + 2];
      const angle = Math.atan2(z, x);
      velocities[offset] = Math.max(-5, Math.min(5, velocities[offset] - Math.sin(angle) * 3 * force * turn));
      velocities[offset + 1] = Math.min(6, Math.max(0, velocities[offset + 1]) + (2 + random() * 3) * force);
      velocities[offset + 2] = Math.max(-5, Math.min(5, velocities[offset + 2] + Math.cos(angle) * 3 * force * turn));
      spins[i] = (random() * 2 - 1) * 1.5;
      settled[i] = 0;
    }
  }

  function step() {
    time += STEP;
    for (let i = 0; i < COUNT; i++) {
      if (settled[i]) continue;
      const offset = i * 3;
      let x = positions[offset];
      let y = positions[offset + 1];
      let z = positions[offset + 2];
      let vx = velocities[offset];
      let vy = velocities[offset + 1];
      let vz = velocities[offset + 2];
      const phase = phases[i];
      vx += Math.sin(time * 1.7 + phase) * .14 * STEP;
      vz += Math.cos(time * 1.3 + phase) * .14 * STEP;
      vy -= .6 * STEP;
      vx *= .98;
      vy *= .98;
      vz *= .98;
      // 下落时的缓慢回流让雪花落在雪地各处。
      if (vy < 0) {
        vx += (homes[offset] - x) * .8 * STEP;
        vz += (homes[offset + 2] - z) * .8 * STEP;
      }
      // 让主角照片沿下落轨迹抵达门前，避免落地时突然跳位。
      if (i === 0 && vy < 0 && y < .8) {
        const remaining = Math.max(STEP, (y - FLOOR) / Math.max(.1, -vy));
        vx = (HERO_X - x) / remaining;
        vz = (HERO_Z - z) / remaining;
      }
      x += vx * STEP;
      y += vy * STEP;
      z += vz * STEP;
      const distance = Math.hypot(x, y, z);
      if (distance > RADIUS) {
        const nx = x / distance;
        const ny = y / distance;
        const nz = z / distance;
        x = nx * RADIUS;
        y = ny * RADIUS;
        z = nz * RADIUS;
        const outward = vx * nx + vy * ny + vz * nz;
        if (outward > 0) {
          vx -= 1.3 * outward * nx;
          vy -= 1.3 * outward * ny;
          vz -= 1.3 * outward * nz;
        }
      }
      if (y <= FLOOR && vy <= 0) {
        y = FLOOR;
        vx = vy = vz = 0;
        settled[i] = 1;
        if (i === 0) {
          x = HERO_X;
          z = HERO_Z;
        }
      }
      positions.set([x, y, z], offset);
      velocities.set([vx, vy, vz], offset);
      rotations[i] += spins[i] * STEP;
      spins[i] *= .99;
    }
  }

  reset();
  return { positions, rotations, settled, reset, shake, step };
}
