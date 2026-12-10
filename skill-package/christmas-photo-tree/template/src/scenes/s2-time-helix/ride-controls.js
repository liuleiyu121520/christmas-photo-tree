import { MathUtils } from 'three';
import { gsap } from 'gsap';

export const rideStart = 13;
export const rideEnd = 24;

export function rideProgress(time) {
  const u = MathUtils.clamp((time - rideStart) / (rideEnd - rideStart), 0, 1);
  // Ease into the first photograph and brake more gently on the narrow final turn.
  return MathUtils.lerp(u, MathUtils.smootherstep(u, 0, 1), .50);
}

export function rideTime(progress) {
  if (progress <= 0) return rideStart;
  if (progress >= 1) return rideEnd;
  let low = rideStart, high = rideEnd;
  for (let i = 0; i < 22; i++) {
    const middle = (low + high) / 2;
    if (rideProgress(middle) < progress) low = middle;
    else high = middle;
  }
  return high;
}

export function createRideControls({ viewport, canvas, timeline, months, calendar, camera, ui, hero, captions, enabled, pauseAudio, resumeAudio }) {
  const bar = document.createElement('div');
  bar.className = 'helix-scrubber ui-glass';
  bar.hidden = true;
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '1000';
  slider.value = '0';
  slider.setAttribute('aria-label', '照片时间线');
  const ticks = document.createElement('div');
  ticks.className = 'helix-months';
  const buttons = months.map(month => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ui-pill ui-tooltip-top';
    button.textContent = String(month.number);
    button.setAttribute('aria-label', `跳到 ${month.number} 月`);
    button.dataset.tooltip = `跳到 ${month.number} 月`;
    button.addEventListener('click', () => jump(month.progress, true));
    ticks.append(button);
    return button;
  });
  bar.append(slider, ticks);
  viewport.append(bar);

  let timeout, tween, target, dialog, pointer, holdingSlider = false, currentMonth, tap = false;
  function cancel() {
    clearTimeout(timeout);
    tween?.kill();
    tween = null;
    target = undefined;
    holdingSlider = false;
    pointer = null;
  }
  function resume() {
    if (!enabled() || dialog || holdingSlider || pointer?.moved) return;
    cancel();
    timeline.play();
    resumeAudio();
  }
  function waitForIdle() {
    clearTimeout(timeout);
    timeout = setTimeout(resume, 4000);
  }
  function jump(progress, animate) {
    if (!enabled() || dialog) return;
    clearTimeout(timeout);
    tween?.kill();
    target = MathUtils.clamp(progress, 0, 1);
    const from = rideProgress(timeline.time());
    timeline.pause();
    pauseAudio();
    if (animate) {
      const state = { value: from };
      tween = gsap.to(state, { value: target, duration: .30, ease: 'power2.out',
        onUpdate: () => timeline.pause(rideTime(state.value), true) });
    } else {
      timeline.pause(rideTime(target), true);
    }
    waitForIdle();
  }
  function openPhoto(photo) {
    if (!photo || !enabled() || dialog) return;
    cancel();
    timeline.pause();
    pauseAudio();
    dialog = ui.showPhoto(photo);
    dialog.addEventListener('close', () => {
      dialog = null;
      resume();
    }, { once: true });
  }
  const origin = () => target ?? rideProgress(timeline.time());
  slider.addEventListener('input', () => jump(slider.valueAsNumber / 1000, false));
  slider.addEventListener('pointerdown', () => { holdingSlider = true; });
  const releaseSlider = () => {
    if (holdingSlider) { holdingSlider = false; if (target !== undefined) waitForIdle(); }
  };
  slider.addEventListener('pointerup', releaseSlider);
  slider.addEventListener('lostpointercapture', releaseSlider);
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', '时光螺旋，滚轮或上下滑动选择月份，回车查看照片');
  canvas.addEventListener('wheel', event => {
    if (!enabled() || dialog || !event.deltaY) return;
    event.preventDefault();
    const scale = [1, 15, canvas.clientHeight][event.deltaMode] ?? 1;
    jump(origin() + event.deltaY * scale * .00055, true);
  }, { passive: false });
  canvas.addEventListener('pointerdown', event => {
    if (!enabled() || dialog || !event.isPrimary || event.button !== 0) return;
    tap = false;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, start: origin(), moved: false };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (pointer?.id !== event.pointerId) return;
    const dy = pointer.y - event.clientY;
    pointer.moved ||= Math.hypot(event.clientX - pointer.x, dy) > 6;
    if (pointer.moved) jump(pointer.start + dy / (canvas.clientHeight * .72), false);
  });
  function release(event) {
    if (pointer?.id !== event.pointerId) return;
    const moved = pointer.moved;
    pointer = null;
    if (moved) { waitForIdle(); return; }
    tap = event.type === 'pointerup' && calendar.cards.mesh.visible;
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('click', event => {
    if (!tap) return;
    tap = false;
    const rect = canvas.getBoundingClientRect();
    if (captions.hitsHero((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height)) {
      openPhoto(hero);
    } else {
      const index = calendar.cards.raycast(event.clientX, event.clientY, camera, canvas);
      if (index !== null) openPhoto(calendar.ordered[index]);
    }
  });
  canvas.addEventListener('keydown', event => {
    if (!enabled() || dialog) return;
    if (event.key === 'Enter' && timeline.time() >= rideStart && timeline.time() <= rideEnd) {
      const progress = rideProgress(timeline.time());
      const at = calendar.progresses;
      let index = 0;
      for (let i = 1; i < at.length; i++) {
        if (Math.abs(at[i] - progress) < Math.abs(at[index] - progress)) index = i;
      }
      openPhoto(calendar.ordered[index]);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      jump(origin() + (event.key === 'ArrowDown' ? .045 : -.045), true);
    }
  });
  window.addEventListener('pagehide', cancel, { once: true });
  return { cancel, update(time, progress, month) {
    bar.hidden = !enabled() || time < rideStart || time > rideEnd;
    if (bar.hidden) return;
    slider.value = String(Math.round(progress * 1000));
    if (currentMonth === month) return;
    if (currentMonth) buttons[currentMonth.number - 1].removeAttribute('aria-current');
    buttons[month.number - 1].setAttribute('aria-current', 'true');
    slider.setAttribute('aria-valuetext', month.label);
    currentMonth = month;
  } };
}
