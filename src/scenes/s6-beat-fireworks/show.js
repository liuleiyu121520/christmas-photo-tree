import { Color } from 'three';
import { rng } from '../../engine/random.js';

export const duration = 28;
export const ascent = .6;
export const lifetime = 2.55;
export const capacity = 1500;
export const finaleCount = 600;
export const headlineCount = 468;
export const height = 16;
export const lakeY = -5.42;
const palette = ['#ffbd45', '#ff4960', '#55bdff', '#e0efff', '#d58aff'].map(hex => new Color(hex));
const goldenAngle = Math.PI * (3 - Math.sqrt(5));

export function repeatBeats(beats, length) {
  const gap = length - beats.at(-1) + beats[0];
  return beats.length > 1 && gap < .25 - 1e-6 ? beats.slice(0, -1) : beats;
}

export function makeBurst(time, kind, seed, x, y, depth = 0) {
  const random = rng(seed);
  x ??= (random() - .5) * (kind === 'heart' ? .29 : .56);
  y ??= .5 + random() * .22;
  const color = kind === 'final' ? palette[2] : palette[Math.floor(random() * palette.length)];
  const angle = random() * Math.PI * 2;
  const count = kind === 'final' ? finaleCount : kind === 'heart' ? 150 : 60;
  const sparks = Array.from({ length: count }, (_, i) => {
    const vy = 1 - 2 * (i + .5) / count;
    const horizontal = Math.sqrt(1 - vy * vy);
    const azimuth = angle + i * goldenAngle;
    const speed = 4 + 2 * random();
    const vx = Math.cos(azimuth) * horizontal * speed;
    const vz = Math.sin(azimuth) * horizontal * speed;
    const t = (i * .61803398875 % 1) * Math.PI * 2;
    const fill = kind === 'heart' && i >= 105 ? .48 + .43 * random() : .97 + .06 * random();
    const hx = Math.sin(t) ** 3 * fill;
    const hy = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2.5) * fill / 16;
    return {
      vx, vy: vy * speed, vz, hx, hy,
      scale: .79 + random() * .37, spin: (random() - .5) * 2,
      phase: random() * Math.PI * 2, delay: random() * .25,
    };
  });
  return { time, kind, x, y, depth, color, sparks, bend: (random() - .5) * 1.1 };
}

export function burstsForBeat(time, ordinal, seed, climax = false) {
  const kind = ordinal % 8 === 0 ? 'heart' : 'normal';
  const eventSeed = seed + ordinal * 893;
  if (!climax) {
    const random = rng(eventSeed + 1);
    const x = kind === 'normal' ? (ordinal % 2 ? 1 : -1) * (.162 + .09 * random()) : undefined;
    return [makeBurst(time, kind, eventSeed, x)];
  }
  const random = rng(eventSeed + 1);
  const positions = [[-.32, .62], [0, .72], [.32, .57]];
  const colors = [palette[1], palette[2], palette[0]];
  return positions.map(([x, y], i) => {
    const burst = makeBurst(time, i === 1 ? kind : 'normal', eventSeed + i * 161,
      x + (random() - .5) * .024, y + (random() - .5) * .024);
    burst.color = colors[i];
    burst.climax = true;
    return burst;
  });
}

export function makeShow(beats, length, seed) {
  const track = length < duration ? repeatBeats(beats, length) : beats;
  const events = [];
  let finale = 24.6;
  for (let cycle = 0; track.length && cycle * length < 25; cycle++) {
    for (const [i, beat] of track.entries()) {
      const time = cycle * length + beat;
      if (time >= 24 && time < 25) finale = time;
      if (time < 2 + ascent || time >= 24) continue;
      events.push(...burstsForBeat(time, cycle * track.length + i + 1, seed, time >= 20));
    }
  }
  events.push(makeBurst(finale, 'final', seed + 28619, 0, .5));
  return events;
}

export function rocketPosition(burst, x, y, progress) {
  const start = Math.min(lakeY + .05, y - .6);
  return [x + burst.bend * (1 - progress) * (.75 + progress), start + (y - start) * progress ** 1.26,
    burst.depth];
}

export function flight(age) {
  const drag = -Math.log(.35);
  const travel = -Math.expm1(-drag * age) / drag;
  return { travel, fall: -2.5 * (age - travel) / drag };
}
