import { MathUtils, Vector3 } from 'three';

export const treeHeight = 8;
export const treeRadius = 3.65;
export const flightStart = 2.5;
export const filmDuration = 32;
export const greetingReturn = 29.6;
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
  const pickup = unit(time - 28);
  return MathUtils.degToRad(4 * Math.max(0, time - 8) + .5 * pickup ** 2 + Math.max(0, time - 29));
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
  return time - orbitResumeIntegral(time - 14.2) + orbitResumeIntegral(time - 21);
}

// [time, range (wide/portrait), screen pitch, aim height, lens (wide/portrait)]
const journeyViews = [
  [9.5, 17.55, 28.25, -4.2, 3.50, 35, 35],
  [10.8, 12.5, 14.8, -1.7, 2.90, 47, 66],
  [12.5, 6.82, 7.72, 4, 2.525, 88, 118],
  [13.58, 8.0, 10.2, 1.5, 3.74, 70, 88],
  [14.5, 15.8, 21.8, 7.5, 5.20, 49, 58],
  [15.38, 22, 26, 10, 6.72, 42, 61],
  [16.00, 22, 26, 10, 6.72, 42, 61],
  [18.0, 18.9, 24.2, 15, 5.12, 40, 48],
  [21.0, 17.8, 26.7, 15, 3.62, 35, 35],
  [28.0, 17.8, 26.7, 15, 3.62, 35, 35],
  [29.34, 27.5, 40, 38, 2.4, 35, 35],
];
const up = new Vector3(0, 1, 0);
export const minPitch = MathUtils.degToRad(-5);
export const maxPitch = MathUtils.degToRad(75);
export const minAimHeight = .5;
export const maxAimHeight = 7.8;

function applyFreeView(camera, aim, view, frame) {
  const { position } = camera;
  const dx = position.x - aim.x, dz = position.z - aim.z;
  const levelRange = Math.hypot(dx, dz), dy = position.y - aim.y;
  const basePitch = Math.atan2(dy, levelRange);
  const range = Math.hypot(levelRange, dy) * (view?.zoom ?? 1);
  if (frame) {
    frame.basePitch = basePitch;
    frame.baseHeight = aim.y;
    frame.worldSpan = 2 * Math.tan(MathUtils.degToRad(camera.fov / 2)) * range;
  }
  if (!view) return;

  const bearing = Math.atan2(dx, dz) + view.yaw;
  aim.applyAxisAngle(up, view.yaw);
  const pitch = MathUtils.clamp(basePitch + view.pitch, minPitch, maxPitch);
  const slope = Math.tan(pitch);
  const xDir = Math.sin(bearing), zDir = Math.cos(bearing);
  let radius = range * Math.cos(pitch);
  aim.y = MathUtils.clamp(aim.y + view.heightOffset, minAimHeight, maxAimHeight);

  // When looking up, pushing the eye outward also lowers it toward the wider base.
  const aimOffset = Math.hypot(aim.x, aim.z);
  const clearanceHeight = aim.y + slope * (slope < 0 ? Math.max(radius, treeRadius + .6 + aimOffset) : radius);
  const clearance = treeRadius * (1 - unit(clearanceHeight / treeHeight)) ** .91 + .6;
  if (Math.hypot(aim.x + xDir * radius, aim.z + zDir * radius) < clearance) {
    const along = aim.x * xDir + aim.z * zDir;
    const sideways = aim.x * zDir - aim.z * xDir;
    radius = Math.max(radius, Math.sqrt(Math.max(0, clearance ** 2 - sideways ** 2)) - along);
  }
  position.set(aim.x + xDir * radius, aim.y + slope * radius, aim.z + zDir * radius);
  if (frame) frame.worldSpan = 2 * Math.tan(MathUtils.degToRad(camera.fov / 2)) * radius / Math.cos(pitch);
}

export function glideRange(from, to) {
  return [
    unit((from.center[1] - .26) / (treeHeight - .26)),
    unit((to.center[1] - .26) / (treeHeight - .26)),
  ];
}

export function createCameraPath(camera, portrait, frameHeight = null) {
  const aim = new Vector3();
  const closeAim = new Vector3(), eye = new Vector3(), nextEye = new Vector3(), nextAim = new Vector3();
  const track = new Vector3(), ahead = new Vector3(), rail = new Vector3();
  const framePoint = new Vector3(), groundPoint = new Vector3();
  camera.fov = 35;
  camera.updateProjectionMatrix();
  return (time, landing, lead, interactionAngle, zoom, shot = null, view = null, frame = null) => {
    camera.fov = 35;
    const build = ease((time - 2.05) / (landing - 2.05));
    const reverie = orbit(time, 8);
    const breath = Math.sin(reverie * tau / 6) * .020 * ease(reverie);
    const journeyTurn = (portrait ? .52 : .16) * ease((time - 9.5) / 3) * (1 - ease((time - 16) / 12));
    const angle = -.35 + MathUtils.degToRad(38.6) * build + cameraTurn(time) + interactionAngle + journeyTurn;
    const base = portrait ? MathUtils.lerp(19.9, 28.25, build) : MathUtils.lerp(12.7, 17.55, build);
    const distance = base * (1 + breath) * zoom;
    const height = MathUtils.lerp(1.82, 2.22, build);
    camera.position.set(Math.sin(angle) * distance, height, Math.cos(angle) * distance);
    const follow = (portrait ? .60 : .28) * ease((time - 2.05) / .45) * (1 - ease((time - 6.4) / 1.1));
    const out = Math.sin(angle) * lead.x + Math.cos(angle) * lead.z;
    const side = Math.cos(angle) * lead.x - Math.sin(angle) * lead.z;
    const offset = side * follow + .29 * Math.sin(build * Math.PI);
    const tracing = ease((time - 2.05) / .55) * (1 - ease((time - 3.10) / 2.80));
    const tilt = (portrait ? .053 : .074) * distance - 1.04 * tracing;
    aim.set(Math.cos(angle) * offset, height + tilt + out * follow * .04, -Math.sin(angle) * offset);

    if (time > 9.5) {
      const index = journeyViews.findIndex(key => key[0] > time);
      const from = journeyViews[index < 0 ? journeyViews.length - 1 : index - 1];
      const to = journeyViews[index < 0 ? journeyViews.length - 1 : index];
      const eased = from === to ? 1 : ease((time - from[0]) / (to[0] - from[0]));
      const value = column => MathUtils.lerp(from[column], to[column], eased);
      const entrance = ease((time - 9.5) / 1.1);
      const pitch = MathUtils.degToRad(value(3));
      const range = zoom * value(portrait ? 2 : 1);
      const spiralView = ease((time - 10.8) / 1.7) * (1 - ease((time - 12.5) / 1.08));
      const level = value(4) + (portrait ? .24 : 0) * spiralView;
      eye.set(Math.sin(angle) * range * Math.cos(pitch), level + range * Math.sin(pitch),
        Math.cos(angle) * range * Math.cos(pitch));
      camera.position.lerp(eye, entrance);
      aim.lerp(closeAim.set(0, level, 0), entrance);
      camera.fov = value(portrait ? 6 : 5);
    }

    if (frameHeight && (shot?.amount ?? 0) < 1) {
      // Fit the automatic wide view before applying any user-controlled view.
      camera.lookAt(aim);
      camera.updateMatrixWorld();
      const height = Math.max(1, frameHeight());
      const topLimit = 1 - 2 * Math.min(98, height * .35) / height;
      const bottomLimit = 1 - 2 * Math.min(18, height * .1) / height;
      framePoint.copy(lead).applyMatrix4(camera.matrixWorldInverse);
      let requiredTangent = (framePoint.y + (portrait ? .65 : .55)) / -framePoint.z / topLimit;
      const forward = camera.matrixWorld.elements;
      const horizontal = Math.hypot(forward[8], forward[10]);
      if (horizontal > 0) {
        const x = forward[8] / horizontal * (treeRadius + .1);
        const z = forward[10] / horizontal * (treeRadius + .1);
        for (const side of [-1, 1]) {
          groundPoint.set(x * side, .20, z * side).applyMatrix4(camera.matrixWorldInverse);
          requiredTangent = Math.max(requiredTangent, -groundPoint.y / -groundPoint.z / bottomLimit);
        }
      }
      const fittedFov = MathUtils.radToDeg(2 * Math.atan(requiredTangent));
      camera.fov = MathUtils.lerp(camera.fov, Math.max(camera.fov, fittedFov), 1 - (shot?.amount ?? 0));
    }

    if (shot?.manual && (view || frame)) applyFreeView(camera, aim, view, frame);
    if (shot?.amount > 0) {
      const { first, second, amount, transition, glide, ribbonRotation, hero, top, holdTime } = shot;
      const tangent = Math.tan(MathUtils.degToRad(camera.fov / 2));
      function closePose(subject, position, target) {
        const { item, center, facing } = subject;
        const bearing = item === hero ? -.35 + MathUtils.degToRad(55 + 4 * orbit(13, 8)) : facing + .10;
        const scale = item === top ? .30 : item.kind === 'polaroid' ? .51 : .52;
        const radius = item.size / (scale * tangent) * (1 + .010 * Math.sin(holdTime * 2.2));
        position.set(center.x + Math.sin(bearing) * radius,
          center.y + radius * (item === hero ? .075 : -.15), center.z + Math.cos(bearing) * radius);
        target.copy(center);
        target.y += radius * tangent * (item === hero ? -.131 : item === top ? .46 : .19);
        return bearing;
      }
      const firstBearing = closePose(first, eye, closeAim);
      if (second) {
        closePose(second, nextEye, nextAim);
        eye.lerp(nextEye, transition);
        closeAim.lerp(nextAim, transition);
        if (glide) {
          const [start, end] = glide;
          const along = MathUtils.lerp(start, end, transition);
          spiral(along, track).applyAxisAngle(up, ribbonRotation);
          spiral(unit(along + Math.sign(end - start) * .085), ahead).applyAxisAngle(up, ribbonRotation);
          rail.set(track.x, 0, track.z).normalize();
          track.addScaledVector(rail, .60);
          track.y += .18;
          const nearRibbon = ease(transition / .32) * (1 - ease((transition - .68) / .32));
          eye.lerp(track, nearRibbon);
          closeAim.lerp(ahead, nearRibbon * .85);
          camera.fov += 17 * nearRibbon;
        }
      }
      if (amount < 1 && !second) {
        const dx = camera.position.x - first.center.x, dz = camera.position.z - first.center.z;
        const wideBearing = Math.atan2(dx, dz);
        const bearing = wideBearing + Math.atan2(Math.sin(firstBearing - wideBearing), Math.cos(firstBearing - wideBearing)) * amount;
        const near = Math.hypot(eye.x - first.center.x, eye.z - first.center.z);
        const radius = Math.exp(MathUtils.lerp(Math.log(Math.hypot(dx, dz)), Math.log(near), amount));
        camera.position.set(first.center.x + Math.sin(bearing) * radius,
          MathUtils.lerp(camera.position.y, eye.y, amount), first.center.z + Math.cos(bearing) * radius);
      } else {
        camera.position.lerp(eye, amount);
      }
      aim.lerp(closeAim, 1 - (1 - amount) ** 2.25);
    }
    if (!shot?.manual && (view || frame)) applyFreeView(camera, aim, view, frame);
    camera.updateProjectionMatrix();
    camera.lookAt(aim);
    camera.updateMatrixWorld();
  };
}
