import { MathUtils } from 'three';
import { cameraTurn, ease, maxAimHeight, maxPitch, minAimHeight, minPitch, orbitResumeIntegral } from './camera.js';

const pitchPerPixel = MathUtils.degToRad(.25);
const clickDistance = 4;
const doubleTapDelay = 320;

export function createInteraction(canvas, {
  onPick, onBlank, onSwipe, onReset, onDrag, anchorHeight, readView, enabled = () => true,
}) {
  const pointers = new Map();
  let yaw = 0, pitch = 0, zoom = 1, zoomTarget = 1;
  let pan = 0, zoomHeight = 0, zoomAnchor;
  let yawSpeed = 0, pitchSpeed = 0, yawImpulse = 0, pitchImpulse = 0;
  let mode = 'orbit', moved = false, pinching = false, locked = false;
  let orbitOffset = 0, lastOrbitTime, lastFrame, releasedAt, previousMove;
  let restoring, pendingBlank, lastHit, wheelAnchor, pinchAnchor;

  function viewInfo() {
    return readView?.() ?? { basePitch: 0, baseHeight: 2.4, worldPerPixel: .02 };
  }

  function cancelBlank() {
    if (!pendingBlank) return;
    clearTimeout(pendingBlank.timer);
    pendingBlank = undefined;
  }

  function cancelRestore() {
    if (!restoring) return;
    restoring = undefined;
    zoomTarget = zoom;
  }

  function currentHeight() {
    return MathUtils.clamp(viewInfo().baseHeight + pan + zoomHeight, minAimHeight, maxAimHeight);
  }

  function setZoom(value, anchor) {
    cancelRestore();
    const next = MathUtils.clamp(value, .35, 2.2);
    if (next < zoomTarget && anchor) {
      const height = anchorHeight?.(anchor.x, anchor.y);
      if (Number.isFinite(height)) zoomAnchor = MathUtils.clamp(height, minAimHeight, maxAimHeight);
    }
    zoomTarget = next;
  }

  function span() {
    const [a, b] = pointers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function midpoint() {
    const [a, b] = pointers.values();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  function startDrag() {
    if (moved) return;
    moved = true;
    cancelBlank();
    onDrag?.();
    if (!locked) canvas.classList.add('s0-grabbing');
  }

  function releasePointers() {
    const ids = [...pointers.keys()];
    pointers.clear();
    for (const id of ids) {
      if (canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
    }
    canvas.classList.remove('s0-grabbing');
    moved = pinching = false;
  }

  function restore() {
    if (!enabled()) return false;
    cancelBlank();
    releasePointers();
    yaw += orbitOffset;
    orbitOffset = 0;
    restoring = {
      start: lastFrame ?? performance.now() / 1000,
      yaw, pitch, zoom, pan, zoomHeight,
    };
    zoomTarget = zoom;
    yawSpeed = pitchSpeed = yawImpulse = pitchImpulse = 0;
    releasedAt = wheelAnchor = pinchAnchor = undefined;
    return true;
  }

  function click(event) {
    const handled = onPick?.(event) ?? false;
    if (handled) {
      cancelBlank();
      lastHit = { x: event.clientX, y: event.clientY, time: event.timeStamp };
      return;
    }
    if (lastHit && event.timeStamp - lastHit.time < doubleTapDelay
      && Math.hypot(event.clientX - lastHit.x, event.clientY - lastHit.y) < 25) {
      lastHit = undefined;
      return;
    }
    if (pendingBlank && event.timeStamp - pendingBlank.time < doubleTapDelay
      && Math.hypot(event.clientX - pendingBlank.x, event.clientY - pendingBlank.y) < 25) {
      cancelBlank();
      if (restore()) onReset?.();
      return;
    }
    cancelBlank();
    const blank = { x: event.clientX, y: event.clientY, time: event.timeStamp };
    blank.timer = setTimeout(() => {
      if (pendingBlank !== blank) return;
      pendingBlank = undefined;
      if (enabled()) onBlank?.(event);
    }, doubleTapDelay);
    pendingBlank = blank;
  }

  canvas.addEventListener('contextmenu', event => {
    if (enabled()) event.preventDefault();
  });
  canvas.addEventListener('dblclick', event => {
    if (enabled()) event.preventDefault();
  });
  canvas.addEventListener('pointerdown', event => {
    if (!enabled() || (event.button !== 0 && event.button !== 2)) return;
    if (pointers.size === 0) {
      cancelRestore();
      moved = pinching = false;
      wheelAnchor = pinchAnchor = undefined;
      mode = event.button === 2 || event.shiftKey ? 'pan' : 'orbit';
      yawSpeed = pitchSpeed = yawImpulse = pitchImpulse = 0;
      previousMove = event.timeStamp;
    } else {
      pinching = true;
      startDrag();
      yawSpeed = pitchSpeed = 0;
    }
    pointers.set(event.pointerId, {
      x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY,
    });
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!enabled()) return;
    const point = pointers.get(event.pointerId);
    if (!point) return;
    let dx = event.clientX - point.x;
    let dy = event.clientY - point.y;
    const before = pointers.size > 1 ? span() : 0;
    point.x = event.clientX;
    point.y = event.clientY;
    if (!moved && Math.hypot(point.x - point.startX, point.y - point.startY) >= clickDistance) {
      startDrag();
      dx = point.x - point.startX;
      dy = point.y - point.startY;
    }
    if (locked || !moved) return;
    if (pointers.size > 1) {
      const distance = span();
      const center = midpoint();
      if (before > 0 && distance > 0) {
        const next = zoomTarget * before / distance;
        const retarget = next < zoomTarget && (!pinchAnchor || Math.hypot(center.x - pinchAnchor.x, center.y - pinchAnchor.y) > 8);
        if (retarget) pinchAnchor = center;
        setZoom(next, retarget ? center : null);
      }
    } else if (!pinching && mode === 'pan') {
      const { baseHeight, worldPerPixel } = viewInfo();
      const next = MathUtils.clamp(currentHeight() - dy * worldPerPixel, minAimHeight, maxAimHeight);
      pan = next - baseHeight;
      zoomHeight = 0;
      zoomAnchor = undefined;
    } else if (!pinching) {
      const elapsed = Math.max(12, event.timeStamp - previousMove);
      const horizontal = -dx * .006;
      const vertical = dy * pitchPerPixel;
      yawImpulse += horizontal;
      pitchImpulse += vertical;
      yawSpeed = MathUtils.clamp(horizontal * 1000 / elapsed, -.55, .55);
      pitchSpeed = MathUtils.clamp(vertical * 1000 / elapsed, -.7, .7);
    }
    previousMove = event.timeStamp;
  });

  function release(event) {
    const point = pointers.get(event.pointerId);
    if (!point) return;
    pointers.delete(event.pointerId);
    if (pointers.size || event.timeStamp - previousMove > 120) yawSpeed = pitchSpeed = 0;
    if (pointers.size) return;
    canvas.classList.remove('s0-grabbing');
    if (moved && !locked) releasedAt = event.timeStamp / 1000;
    if (event.type === 'pointerup' && enabled()) {
      if (!moved && mode === 'orbit') click(event);
      else if (locked && event.pointerType === 'touch') {
        const dx = event.clientX - point.startX;
        if (Math.abs(dx) > 36 && Math.abs(dx) > 1.4 * Math.abs(event.clientY - point.startY)) {
          onSwipe?.(dx < 0 ? 1 : -1);
        }
      }
    }
    moved = pinching = false;
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('lostpointercapture', release);
  canvas.addEventListener('wheel', event => {
    if (!enabled()) return;
    event.preventDefault();
    if (locked) return;
    const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
    const point = { x: event.clientX, y: event.clientY, time: event.timeStamp };
    // Reuse the first ray during one wheel burst as the scene moves under the cursor.
    const retarget = event.deltaY < 0 && (!wheelAnchor || point.time - wheelAnchor.time > 340
      || Math.hypot(point.x - wheelAnchor.x, point.y - wheelAnchor.y) > 8);
    if (retarget) wheelAnchor = point;
    else if (event.deltaY >= 0) wheelAnchor = undefined;
    else wheelAnchor.time = point.time;
    setZoom(zoomTarget * Math.exp(event.deltaY * units * .0032), retarget ? point : null);
  }, { passive: false });

  return {
    get view() {
      const angle = yaw + orbitOffset;
      const heightOffset = pan + zoomHeight;
      if (angle === 0 && pitch === 0 && zoom === 1 && heightOffset === 0) return null;
      return { yaw: angle, pitch, zoom, heightOffset };
    },
    lock(value) {
      if (value && !locked) {
        yawSpeed = pitchSpeed = yawImpulse = pitchImpulse = 0;
        canvas.classList.remove('s0-grabbing');
      }
      locked = value;
    },
    update(dt, now, time) {
      let auto = 1;
      if (pointers.size && moved && !locked) auto = 0;
      else if (releasedAt !== undefined && lastFrame !== undefined && now > lastFrame) {
        const restart = releasedAt + 3;
        auto = (orbitResumeIntegral(now - restart) - orbitResumeIntegral(lastFrame - restart)) / (now - lastFrame);
        if (lastFrame >= restart + 1.5) releasedAt = undefined;
      }
      if (lastOrbitTime !== undefined && time >= lastOrbitTime) {
        orbitOffset -= (cameraTurn(time) - cameraTurn(lastOrbitTime)) * (1 - auto);
      }
      lastOrbitTime = time;
      lastFrame = now;
      if (!enabled()) return;
      if (restoring) {
        const progress = ease((now - restoring.start) / .6);
        yaw = MathUtils.lerp(restoring.yaw, 0, progress);
        pitch = MathUtils.lerp(restoring.pitch, 0, progress);
        zoom = MathUtils.lerp(restoring.zoom, 1, progress);
        pan = MathUtils.lerp(restoring.pan, 0, progress);
        zoomHeight = MathUtils.lerp(restoring.zoomHeight, 0, progress);
        if (progress >= 1) {
          zoomTarget = 1;
          zoomAnchor = undefined;
          restoring = undefined;
        }
        return;
      }
      if (locked) return;
      yaw += yawImpulse;
      let pitchChange = pitchImpulse;
      yawImpulse = pitchImpulse = 0;
      if (!pointers.size) {
        yaw += yawSpeed * dt;
        pitchChange += pitchSpeed * dt;
        yawSpeed *= Math.exp(-5.8 * dt);
        pitchSpeed *= Math.exp(-5.8 * dt);
        if (Math.abs(yawSpeed) < .0001) yawSpeed = 0;
        if (Math.abs(pitchSpeed) < .0001) pitchSpeed = 0;
      }
      if (pitchChange !== 0) {
        const { basePitch } = viewInfo();
        const previous = MathUtils.clamp(basePitch + pitch, minPitch, maxPitch);
        const angle = MathUtils.clamp(previous + pitchChange, minPitch, maxPitch);
        if ((angle === minPitch && pitchSpeed < 0) || (angle === maxPitch && pitchSpeed > 0)) pitchSpeed = 0;
        pitch = angle - basePitch;
      }
      zoom = MathUtils.damp(zoom, zoomTarget, 10, dt);
      const baseHeight = viewInfo().baseHeight;
      const influence = MathUtils.clamp((1 - zoomTarget) / .65, 0, 1);
      const targetHeight = zoomAnchor === undefined ? 0 : (zoomAnchor - baseHeight - pan) * influence;
      zoomHeight = MathUtils.damp(zoomHeight, targetHeight, 10, dt);
    },
    restore,
    reset() {
      cancelBlank();
      releasePointers();
      yaw = pitch = pan = zoomHeight = 0;
      zoom = zoomTarget = 1;
      yawSpeed = pitchSpeed = yawImpulse = pitchImpulse = 0;
      orbitOffset = 0;
      lastOrbitTime = lastFrame = releasedAt = zoomAnchor = restoring = lastHit = wheelAnchor = pinchAnchor = undefined;
    },
  };
}
