import { MathUtils, Vector3 } from 'three';

export const treeHeight = 8;
export const treeRadius = 3.65;
export const flightStart = 2.5;
export const filmDuration = 30;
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

export function cameraTurn(time) {
  const pickup = unit(time - 27);
  return MathUtils.degToRad(4 * Math.max(0, time - 8) + .5 * pickup ** 2 + Math.max(0, time - 28));
}

export function orbitResumeIntegral(elapsed) {
  const progress = unit(elapsed / 1.5);
  return 1.5 * progress ** 3 * (1 - .5 * progress) + Math.max(0, elapsed - 1.5);
}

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

export function power2(value) {
  const x = unit(value);
  return x < .5 ? 4 * x ** 3 : 1 - 4 * (1 - x) ** 3;
}

export function treeTime(time) {
  time -= 7 * ease((time - 9.5) / 11.5);
  if (time < 16.1) return time;
  if (time < 16.5) {
    const slowdown = (time - 16.1) / .4;
    return 16.1 + .4 * (slowdown - .5 * slowdown ** 2);
  }
  const release = unit((time - 18) / .5);
  return 16.3 + .25 * release ** 2 + Math.max(0, time - 18.5);
}

export function createCameraPath(camera, portrait) {
  const aim = new Vector3();
  const closeAim = new Vector3();
  camera.fov = 35;
  camera.updateProjectionMatrix();
  return (time, landing, lead, interactionAngle, zoom, shot = null) => {
    const ringEmphasis = ease((time - 12.5) / 2) * (1 - ease((time - 16) / 1.5));
    camera.fov = MathUtils.lerp(35, portrait ? 80 : 60, ringEmphasis);
    camera.updateProjectionMatrix();
    const tangent = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const build = ease((time - 2.05) / (landing - 2.05));
    const reverie = orbit(time, 8);
    const breath = Math.sin(reverie * tau / 6) * .020 * ease(reverie);
    // Carry the original 1.4-degree lead-in in the build framing to preserve the 12s angle.
    const angle = -.35 + MathUtils.degToRad(38.6) * build + cameraTurn(time) + interactionAngle;
    const base = portrait ? MathUtils.lerp(19.9, 28.25, build) : MathUtils.lerp(12.7, 17.55, build);
    const distance = base * (1 + breath) * zoom;
    let height = MathUtils.lerp(1.82, 2.22, build);
    camera.position.set(Math.sin(angle) * distance, height, Math.cos(angle) * distance);
    const follow = (portrait ? .60 : .28) * ease((time - 2.05) / .45) * (1 - ease((time - 6.4) / 1.1));
    const out = Math.sin(angle) * lead.x + Math.cos(angle) * lead.z;
    const side = Math.cos(angle) * lead.x - Math.sin(angle) * lead.z;
    const offset = side * follow + .29 * Math.sin(build * Math.PI);
    const tracing = ease((time - 2.05) / .55) * (1 - ease((time - 3.10) / 2.80));
    const tilt = (portrait ? .053 : .074) * distance - 1.04 * tracing;
    aim.set(Math.cos(angle) * offset, height + tilt + out * follow * .04, -Math.sin(angle) * offset);

    const ringView = ease((time - 11) / 5);
    if (ringView > 0) {
      const outro = ease((time - 25.5) / 2.5);
      const cycle = Math.max(0, time - filmDuration) * tau / 40;
      const finalPitch = 35 + 10 * Math.sin(cycle + Math.PI - Math.asin(.30));
      const ringPitch = MathUtils.lerp(32, portrait ? 28 : 18, ringEmphasis);
      const pitch = MathUtils.degToRad(MathUtils.lerp(ringPitch, finalPitch, outro));
      const arc = (finalPitch - 38) * (portrait ? .13 : .23);
      const openingRange = MathUtils.lerp(portrait ? 46 : 23, portrait ? 16.8 : 13.6, ringEmphasis);
      const range = MathUtils.lerp(openingRange, (portrait ? 47 : 29.3) + arc, outro) * zoom;
      const ringRange = MathUtils.lerp(distance, Math.cos(pitch) * range, ringView);
      const openingAim = MathUtils.lerp(portrait ? 2.70 : 2.15, 2, ringEmphasis);
      const ringAim = MathUtils.lerp(openingAim, portrait ? 2.5 : 1.34, outro);
      height = MathUtils.lerp(height, ringAim + Math.sin(pitch) * range, ringView);
      camera.position.set(Math.sin(angle) * ringRange, height, Math.cos(angle) * ringRange);
      aim.y = MathUtils.lerp(aim.y, ringAim, ringView);
    }

    if (shot?.amount > 0) {
      const { center, size, amount, automatic, holdTime } = shot;
      const dx = camera.position.x - center.x, dz = camera.position.z - center.z;
      const wideBearing = Math.atan2(dx, dz);
      const exterior = Math.atan2(center.x, center.z);
      const arrivingBearing = automatic
        ? -.35 + MathUtils.degToRad(55 + 4 * orbit(13, 8)) + interactionAngle
        : exterior + .16;
      const yawChange = Math.atan2(Math.sin(arrivingBearing - wideBearing), Math.cos(arrivingBearing - wideBearing));
      const bearing = wideBearing + yawChange * amount;
      const closeDistance = size / (.52 * tangent) * (1 + .008 * Math.sin(holdTime * 2.2));
      const radius = Math.exp(MathUtils.lerp(Math.log(Math.hypot(dx, dz)), Math.log(closeDistance), amount));
      camera.position.set(center.x + Math.sin(bearing) * radius,
        MathUtils.lerp(height, center.y + closeDistance * .075, amount),
        center.z + Math.cos(bearing) * radius);
      closeAim.set(center.x, center.y - closeDistance * tangent * .131, center.z);
      aim.lerp(closeAim, 1 - (1 - amount) ** 2.25);
    }
    camera.lookAt(aim);
    camera.updateMatrixWorld();
  };
}
