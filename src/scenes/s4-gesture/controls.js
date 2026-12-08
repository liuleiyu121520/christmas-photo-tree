import { startCamera } from './camera.js';

const handIcons = {
  open: '<path d="M10 27 7 22c-1.5-2 .8-3.8 2.4-2.1l2 2.1V11.5a1.5 1.5 0 0 1 3 0V18 8.5a1.5 1.5 0 0 1 3 0V18 9.5a1.5 1.5 0 0 1 3 0V18v-6.5a1.5 1.5 0 0 1 3 0V22c0 5-2 8-6 8h-2c-2 0-4-1-5-3Z"/>',
  fist: '<path d="M9 19v-3.5a1.5 1.5 0 0 1 3 0V18v-4a1.5 1.5 0 0 1 3 0v4-4.5a1.5 1.5 0 0 1 3 0V18v-3.5a1.5 1.5 0 0 1 3 0v5l1-1a1.8 1.8 0 0 1 2.5 2.5l-3.5 6c-1 2-2.5 3-5 3h-2c-3 0-5-2-5-5Z"/>',
  pinch: '<path d="M12 20 9 18c-2-1.2-3 .8-2 2l4 7c1 2 3 3 5 3h1c4 0 6-3 6-7V13a1.5 1.5 0 0 0-3 0v5-8a1.5 1.5 0 0 0-3 0v7l-2-3a1.8 1.8 0 0 0-3 2l2 3c1 1.5 0 3-2 1Z"/><circle cx="11" cy="13" r="1"/>',
};

export function createGestureControls({ stage, onLayout, onRotate, onGrab, onRelease }) {
  const canvas = stage.renderer.domElement;
  const container = document.createElement('div');
  container.className = 'gesture-interface';
  container.innerHTML = `
    <section class="gesture-welcome" aria-label="选择互动方式">
      <button class="gesture-start" type="button">开启摄像头，用手势召唤圣诞树</button>
      <p>画面只在你的设备上处理，不会上传</p>
      <button class="gesture-skip" type="button">使用键盘和鼠标</button>
    </section>
    <div class="gesture-preview" hidden aria-label="摄像头手势预览">
      <video autoplay playsinline muted></video><canvas></canvas>
    </div>
    <div class="gesture-instructions" hidden>
      <p class="gesture-fallback-title" hidden>没有摄像头也能玩</p>
      <div class="gesture-list" aria-label="手势提示">
        <button type="button" data-gesture="open" aria-label="张手，散开照片"><svg viewBox="0 0 32 36" aria-hidden="true">${handIcons.open}</svg><span>张手</span></button>
        <button type="button" data-gesture="fist" aria-label="握拳，聚成圣诞树"><svg viewBox="0 0 32 36" aria-hidden="true">${handIcons.fist}</svg><span>握拳</span></button>
        <button type="button" data-gesture="pinch" aria-label="捏合，抓取照片"><svg viewBox="0 0 32 36" aria-hidden="true">${handIcons.pinch}</svg><span>捏合</span></button>
      </div>
      <p class="gesture-fallback-help" hidden>1 散开 · 2 聚成树<br>按住照片抓取，移动鼠标旋转</p>
    </div>`;
  stage.viewport.append(container);

  const welcome = container.querySelector('.gesture-welcome');
  const start = container.querySelector('.gesture-start');
  const skip = container.querySelector('.gesture-skip');
  const preview = container.querySelector('.gesture-preview');
  const video = preview.querySelector('video');
  const skeleton = preview.querySelector('canvas');
  const instructions = container.querySelector('.gesture-instructions');
  const fallbackTitle = container.querySelector('.gesture-fallback-title');
  const fallbackHelp = container.querySelector('.gesture-fallback-help');
  const buttons = Object.fromEntries([...container.querySelectorAll('[data-gesture]')].map(button => [button.dataset.gesture, button]));
  let mode = 'intro';
  let camera;
  let attempt = 0;
  let capturing = false;
  let gesture = null;
  let pointerId = null;
  let buttonGrab = false;

  function highlight(value) {
    for (const [name, button] of Object.entries(buttons)) {
      button.classList.toggle('active', name === value);
    }
  }

  function enableButtons(enabled) {
    for (const button of Object.values(buttons)) button.disabled = !enabled;
  }

  function release() {
    if (pointerId !== null || buttonGrab || gesture === 'pinch') onRelease();
    pointerId = null;
    buttonGrab = false;
    gesture = null;
  }

  function useFallback() {
    attempt++;
    camera?.stop();
    camera = undefined;
    release();
    mode = 'fallback';
    welcome.hidden = true;
    preview.hidden = true;
    instructions.hidden = false;
    fallbackTitle.hidden = false;
    fallbackHelp.hidden = false;
    enableButtons(true);
    highlight(null);
  }

  function onSample(sample) {
    if (capturing || mode !== 'camera') return;
    if (sample.x !== null) onRotate(sample.x);
    if (sample.gesture === gesture) return;
    if (gesture === 'pinch') onRelease();
    gesture = sample.gesture;
    highlight(gesture);
    if (gesture === 'open') onLayout('scatter');
    if (gesture === 'fist') onLayout('tree');
    if (gesture === 'pinch' && sample.tip) onGrab(sample.tip, true);
  }

  start.addEventListener('click', async () => {
    if (capturing || mode !== 'intro') return;
    const currentAttempt = ++attempt;
    start.disabled = true;
    start.textContent = '正在开启摄像头…';
    preview.hidden = false;
    try {
      const opened = await startCamera({
        video,
        canvas: skeleton,
        onSample,
        onError() {
          if (currentAttempt === attempt) useFallback();
        },
      });
      if (currentAttempt !== attempt) {
        opened.stop();
        return;
      }
      camera = opened;
      mode = 'camera';
      welcome.hidden = true;
      preview.hidden = false;
      instructions.hidden = false;
      fallbackTitle.hidden = true;
      fallbackHelp.hidden = true;
      enableButtons(false);
      highlight(null);
    } catch {
      if (currentAttempt === attempt) useFallback();
    } finally {
      start.disabled = false;
      start.textContent = '开启摄像头，用手势召唤圣诞树';
    }
  });
  skip.addEventListener('click', () => useFallback());

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
    };
  }

  canvas.addEventListener('pointermove', event => {
    if (!capturing && mode === 'fallback') onRotate(canvasPoint(event).x);
  });
  canvas.addEventListener('pointerdown', event => {
    if (capturing || mode !== 'fallback' || !event.isPrimary || event.button !== 0) return;
    pointerId = event.pointerId;
    canvas.setPointerCapture(pointerId);
    onGrab(canvasPoint(event), false);
  });
  function releasePointer(event) {
    if (pointerId !== event.pointerId) return;
    pointerId = null;
    onRelease();
  }
  canvas.addEventListener('pointerup', releasePointer);
  canvas.addEventListener('pointercancel', releasePointer);
  canvas.addEventListener('lostpointercapture', releasePointer);

  window.addEventListener('keydown', event => {
    if (capturing || mode !== 'fallback' || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    if (event.key === '1') {
      onLayout('scatter');
      highlight('open');
    } else if (event.key === '2') {
      onLayout('tree');
      highlight('fist');
    }
  });
  buttons.open.addEventListener('click', () => {
    if (capturing || mode !== 'fallback') return;
    onLayout('scatter');
    highlight('open');
  });
  buttons.fist.addEventListener('click', () => {
    if (capturing || mode !== 'fallback') return;
    onLayout('tree');
    highlight('fist');
  });
  buttons.pinch.addEventListener('pointerdown', event => {
    if (capturing || mode !== 'fallback' || event.button !== 0) return;
    event.preventDefault();
    buttonGrab = true;
    buttons.pinch.setPointerCapture(event.pointerId);
    highlight('pinch');
    onGrab({ x: .5, y: .5 }, true);
  });
  function releaseButton() {
    if (!buttonGrab) return;
    buttonGrab = false;
    highlight(null);
    onRelease();
  }
  buttons.pinch.addEventListener('pointerup', releaseButton);
  buttons.pinch.addEventListener('pointercancel', releaseButton);
  buttons.pinch.addEventListener('lostpointercapture', releaseButton);
  buttons.pinch.addEventListener('keydown', event => {
    if (capturing || mode !== 'fallback' || event.repeat || ![' ', 'Enter'].includes(event.key)) return;
    event.preventDefault();
    buttonGrab = true;
    highlight('pinch');
    onGrab({ x: .5, y: .5 }, true);
  });
  buttons.pinch.addEventListener('keyup', releaseButton);
  buttons.pinch.addEventListener('blur', releaseButton);

  return {
    setCapturing(active) {
      capturing = active;
      container.classList.toggle('gesture-interface-hidden', active);
      if (active) release();
      highlight(null);
    },
  };
}
