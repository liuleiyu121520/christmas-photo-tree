import { MathUtils, Vector3 } from 'three';

export const treeHeight = 8;
export const treeRadius = 3.65;
export const flightStart = 2.5;
export const tau = Math.PI * 2;
export const unit = value => MathUtils.clamp(value, 0, 1);
export const ease = value => {
  const n = unit(value);
  return n * n * (3 - 2 * n);
};
export const orbit = (time, start) => {
  const x = Math.max(0, time - start);
  return x < .7 ? x * x / 1.4 : x - .35;
};

export function spiral(progress, target) {
  const a = 1.18 - tau * 4.5 * progress;
  const radius = treeRadius * Math.pow(1 - progress, .91);
  const y = .26 + (treeHeight - .26) * progress;
  return target.set(Math.sin(a) * radius, y, Math.cos(a) * radius);
}

export const groundStart = 2.12;

export function flightProgress(time, landing) {
  if (time >= flightStart) return unit((time - flightStart) / (landing - flightStart));
  const length = flightStart - groundStart;
  const x = unit((time - groundStart) / length);
  const velocity = 4.5 * length / (landing - flightStart);
  const loop = x * x * ((3 - 2 * x) + velocity * (x - 1));
  return (loop - 1) / 4.5;
}

export function flight(time, landing, target) {
  const hover = 1.81 + .069 * Math.sin(time * Math.PI);
  if (time <= 2.05) return target.set(-.20, hover, .16);
  const progress = flightProgress(time, landing);
  if (time >= flightStart) return spiral(progress, target);
  const dive = ease((time - 2.05) / .28);
  const a = 1.18 - tau * 4.5 * progress;
  const r = treeRadius * ease((time - 2.065) / .30);
  const y = .26 - .14 * Math.sin(dive * Math.PI);
  return target.set(Math.sin(a) * r - .20 * (1 - dive), MathUtils.lerp(hover, y, dive), Math.cos(a) * r + .16 * (1 - dive));
}

export function createCameraPath(camera, portrait) {
  const aim = new Vector3();
  camera.fov = 35;
  camera.updateProjectionMatrix();
  return (time, landing, lead, interactionAngle, zoom) => {
    const build = ease((time - 2.05) / (landing - 2.05));
    const reverie = orbit(time, 8);
    const visiting = ease((time - 12) / 6) * (1 - ease((time - 18) / 2));
    const breath = Math.sin(reverie * tau / 6) * .020 * ease(reverie);
    const angle = -.35 + MathUtils.degToRad(40) * build + MathUtils.degToRad(4) * reverie + interactionAngle;
    const base = portrait ? MathUtils.lerp(19.9, 28.25, build) : MathUtils.lerp(12.7, 17.55, build);
    const distance = base * (1 + breath - .15 * visiting) * zoom;
    const height = MathUtils.lerp(1.82, 2.22, build) + .29 * visiting;
    camera.position.set(Math.sin(angle) * distance, height, Math.cos(angle) * distance);
    const follow = (portrait ? .60 : .28) * ease((time - 2.05) / .45) * (1 - ease((time - 6.4) / 1.1));
    const out = Math.sin(angle) * lead.x + Math.cos(angle) * lead.z;
    const side = Math.cos(angle) * lead.x - Math.sin(angle) * lead.z;
    const offset = side * follow + .29 * Math.sin(build * Math.PI);
    const tracing = ease((time - 2.05) / .55) * (1 - ease((time - 3.10) / 2.80));
    const tilt = (portrait ? .053 : .074) * distance - .20 * visiting - 1.04 * tracing;
    camera.fov = 35 + (portrait ? 2.1 : 3.5) * visiting;
    camera.updateProjectionMatrix();
    aim.set(Math.cos(angle) * offset, height + tilt + out * follow * .04, -Math.sin(angle) * offset);
    camera.lookAt(aim);
    camera.updateMatrixWorld();
  };
}
