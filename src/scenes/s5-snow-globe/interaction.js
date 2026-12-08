const MAX_TILT = Math.PI / 15;
const MOTION_COOLDOWN = 1400;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function createInteraction({ viewport, canvas, available, hitGlobe, onShake, onTap, status }) {
  const actions = document.createElement('div');
  actions.className = 'globe-actions';
  const shakeButton = document.createElement('button');
  shakeButton.type = 'button';
  shakeButton.textContent = '摇一摇';
  actions.append(shakeButton);
  viewport.append(actions);

  let drag = null;
  let tap = null;
  let targetTilt = 0;
  let tilt = 0;
  let tiltVelocity = 0;
  let nextDirection = 1;
  let lastMotion = -Infinity;
  let gravity = null;

  function shake(strength, direction) {
    if (!available()) return;
    tiltVelocity += direction * .9;
    onShake(strength, direction);
  }

  shakeButton.addEventListener('click', () => {
    shake(1, nextDirection);
    nextDirection *= -1;
  });

  function addSample(event) {
    const sample = { x: event.clientX, time: event.timeStamp };
    drag.samples.push(sample);
    while (drag.samples.length > 2 && drag.samples[1].time < sample.time - 140) {
      drag.samples.shift();
    }
    drag.moved ||= Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 6;
    targetTilt = clamp(-(event.clientX - drag.x) / canvas.clientWidth * .7, -MAX_TILT, MAX_TILT);
  }

  canvas.addEventListener('pointerdown', event => {
    if (!available() || !event.isPrimary || event.button !== 0 || !hitGlobe(event)) return;
    tap = null;
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      moved: false,
      samples: [{ x: event.clientX, time: event.timeStamp }],
    };
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    if (!available()) {
      drag = null;
      targetTilt = 0;
      return;
    }
    addSample(event);
  });

  canvas.addEventListener('pointerup', event => {
    if (!drag || drag.id !== event.pointerId) return;
    addSample(event);
    const currentDrag = drag;
    drag = null;
    targetTilt = 0;
    if (!available()) return;
    if (!currentDrag.moved) {
      tap = event;
      return;
    }
    const first = currentDrag.samples[0];
    const last = currentDrag.samples[currentDrag.samples.length - 1];
    const speed = (last.x - first.x) * 1000 / Math.max(16, last.time - first.time);
    const threshold = Math.max(180, canvas.clientWidth * .65);
    if (Math.abs(speed) >= threshold) {
      shake(clamp(Math.abs(speed) / threshold, .6, 1.7), Math.sign(speed));
    }
  });

  canvas.addEventListener('click', () => {
    const event = tap;
    tap = null;
    if (event && available()) onTap(event);
  });

  function cancelPointer(event) {
    if (drag?.id !== event.pointerId) return;
    drag = null;
    targetTilt = 0;
  }
  canvas.addEventListener('pointercancel', cancelPointer);
  canvas.addEventListener('lostpointercapture', cancelPointer);

  function motionVector(acceleration) {
    if (!acceleration) return null;
    const { x, y, z } = acceleration;
    if (![x, y, z].some(Number.isFinite)) return null;
    return [x, y, z].map(value => Number.isFinite(value) ? value : 0);
  }

  function onMotion(event) {
    if (!available()) return;
    let acceleration = motionVector(event.acceleration);
    if (!acceleration) {
      const measured = motionVector(event.accelerationIncludingGravity);
      if (!measured) return;
      gravity ??= [...measured];
      acceleration = measured.map((value, i) => {
        gravity[i] += (value - gravity[i]) * .08;
        return value - gravity[i];
      });
    }
    const force = Math.hypot(...acceleration);
    const now = performance.now();
    if (force < 14 || now - lastMotion < MOTION_COOLDOWN) return;
    lastMotion = now;
    const direction = acceleration[0] < 0 ? -1 : 1;
    shake(clamp(force / 20, .7, 1.7), direction);
  }

  const MotionEvent = window.DeviceMotionEvent;
  if (MotionEvent && typeof MotionEvent.requestPermission === 'function' && navigator.maxTouchPoints > 0) {
    const permissionButton = document.createElement('button');
    permissionButton.type = 'button';
    permissionButton.textContent = '开启摇一摇';
    actions.append(permissionButton);
    permissionButton.addEventListener('click', async () => {
      if (!available()) return;
      try {
        const permission = await MotionEvent.requestPermission();
        if (permission !== 'granted') {
          status.textContent = '未获得运动传感器权限，请使用“摇一摇”按钮。';
          return;
        }
        window.addEventListener('devicemotion', onMotion);
        permissionButton.remove();
        status.textContent = '';
      } catch {
        status.textContent = window.isSecureContext
          ? '无法开启运动传感器，请使用“摇一摇”按钮。'
          : '请通过 HTTPS 打开页面，再开启手机摇一摇。';
      }
    });
  } else if (MotionEvent) {
    window.addEventListener('devicemotion', onMotion);
  } else if (!window.isSecureContext && navigator.maxTouchPoints > 0) {
    status.textContent = '请通过 HTTPS 打开页面，使用手机摇一摇。';
  }

  return {
    update(dt) {
      if (!available()) {
        drag = null;
        targetTilt = 0;
      }
      const step = Math.min(Math.max(dt, 0), .05);
      tiltVelocity += (targetTilt - tilt) * 70 * step;
      tiltVelocity *= Math.exp(-10 * step);
      tilt = clamp(tilt + tiltVelocity * step, -MAX_TILT, MAX_TILT);
      return tilt;
    },
  };
}
