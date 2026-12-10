import { startHandCamera } from './camera.js';

const gestures = [
  {
    id: 'open', name: '张手', key: '1', toast: '散开',
    icon: '<path d="M9.5 27 6.6 22c-1-1.8 1-3.2 2.4-1.8l1.9 2V11.5a1.5 1.5 0 0 1 3 0V18 8.5a1.5 1.5 0 0 1 3 0V18 9.5a1.5 1.5 0 0 1 3 0V18v-6a1.5 1.5 0 0 1 3 0v10c0 5-2 8-6 8h-2c-2 0-4-1-5.4-3Z"/>',
  },
  {
    id: 'fist', name: '握拳', key: '2', toast: '聚树',
    icon: '<path d="M9 20v-4a1.5 1.5 0 0 1 3 0v2-4a1.5 1.5 0 0 1 3 0v4-4.5a1.5 1.5 0 0 1 3 0V18v-3.5a1.5 1.5 0 0 1 3 0v5l1-1a1.8 1.8 0 0 1 2.5 2.5l-3.5 6c-1 2-2.5 3-5 3h-2c-3 0-5-2-5-5Z"/>',
  },
  {
    id: 'pinch', name: '捏合', key: '6', toast: '抓取',
    icon: '<path d="M13 19 10 16c-1.6-1.6-3.7.3-2.4 2l4 7c1 2.2 3 4 6 4h1c4 0 6-3 6-7v-8a1.5 1.5 0 0 0-3 0v4-7a1.5 1.5 0 0 0-3 0v7l-2.3-3c-1.3-1.5-3.8.2-2.7 2l1 1.5"/><circle cx="12.5" cy="11" r="1.4"/>',
  },
  {
    id: 'wand', name: '魔法棒', key: '7', toast: '魔法棒',
    icon: '<path d="M10 25c-1-2-1.4-4-1.2-5.8a1.5 1.5 0 0 1 3 .3V9a1.5 1.5 0 0 1 3 0v9-2a1.5 1.5 0 0 1 3 0v2-1a1.5 1.5 0 0 1 3 0v1.5a1.5 1.5 0 0 1 3 0V23c0 4.5-2.5 7-6.5 7h-1.6c-2.5 0-4.4-2-5.7-5Z"/><path d="m21 6 .7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7Z"/>',
  },
  {
    id: 'peace', name: '比耶', key: '5', toast: '快照',
    icon: '<path d="M10 25 7.8 21c-.8-1.7 1.1-3 2.3-1.7l2 2L9.4 10a1.5 1.5 0 0 1 2.9-.7l2.2 8.5L17 7.6a1.5 1.5 0 0 1 3 .8l-2.3 9.5.5-.8a1.5 1.5 0 0 1 2.7 1l-.1.4a1.5 1.5 0 0 1 2.8 1l-.7 3.3c-.8 4.7-3 7.2-7 7.2h-1.2C12.7 30 11 28 10 25Z"/>',
  },
  {
    id: 'thumb', name: '点赞', key: '4', toast: '烟花',
    icon: '<path d="M10 28H7V18h3m0 10h9c1.8 0 2.5-1 2.8-2.5l1.2-6c.3-1.5-.6-2.5-2-2.5h-5l.8-5.8C17 8 14 8 13.6 10.7l-.7 3.2L10 18v10Z"/><path d="m24 7 .7 1.8 1.8.7-1.8.7L24 12l-.7-1.8-1.8-.7 1.8-.7Z"/>',
  },
  {
    id: 'heart', name: '比心', key: '3', toast: '比心',
    icon: '<path d="M16 25.5 8.5 18C4.5 13.7 10 9 13.5 12l2.5 2.2 2.5-2.2c3.5-3 9 .7 5 6L16 25.5Z"/><path d="M5 20.5c.8 3.7 3.8 7.1 7.3 8.5M27 20.5c-.8 3.7-3.8 7.1-7.3 8.5"/>',
  },
  {
    id: 'stretch', name: '拉伸', key: '8', toast: '拉伸',
    icon: '<path d="M4 24v-7a1.2 1.2 0 0 1 2.4 0v2-7a1.2 1.2 0 0 1 2.4 0v7-5a1.2 1.2 0 0 1 2.4 0v7l1-1a1.4 1.4 0 0 1 1.9 2l-2 4c-.8 1.4-2.2 2-4 2-2.8 0-4.1-1.5-4.1-4Zm24 0v-7a1.2 1.2 0 0 0-2.4 0v2-7a1.2 1.2 0 0 0-2.4 0v7-5a1.2 1.2 0 0 0-2.4 0v7l-1-1a1.4 1.4 0 0 0-1.9 2l2 4c.8 1.4 2.2 2 4 2 2.8 0 4.1-1.5 4.1-4Z"/><path d="M14 11h4m-4 0 1.5-1.5M14 11l1.5 1.5M18 11l-1.5-1.5M18 11l-1.5 1.5"/>',
  },
];

const connections = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15],
  [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [17, 0],
];
const byKey = Object.fromEntries(gestures.map(gesture => [gesture.key[0], gesture.id]));
const byId = Object.fromEntries(gestures.map(gesture => [gesture.id, gesture]));
const clamp = (number, min, max) => Math.max(min, Math.min(max, number));

export function createGestureControls({ stage, onAction, onPointer, onCamera, isPhoto, unlock }) {
  const canvas = stage.renderer.domElement;
  const container = document.createElement('div');
  container.className = 'gesture-interface';
  container.innerHTML = `
    <p class="gesture-camera-message" role="status" hidden></p>
    <div class="gesture-preview ui-glass" hidden>
      <video autoplay playsinline muted></video><canvas aria-hidden="true"></canvas>
      <button class="gesture-preview-hide ui-icon-button ui-tooltip-top" type="button" aria-label="收起摄像头预览" data-tooltip="收起预览">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12"/></svg>
      </button>
    </div>
    <button class="gesture-preview-show ui-icon-button ui-tooltip-top" type="button" hidden aria-label="显示摄像头预览" data-tooltip="显示预览">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h4l1.4-2h5.2L16 7h4v12H4z"/><circle cx="12" cy="13" r="3"/></svg>
    </button>
    <div class="gesture-toast ui-glass" aria-live="polite"><svg viewBox="0 0 32 36" aria-hidden="true"></svg><span></span></div>
    <nav class="gesture-instructions ui-glass" aria-label="手势魔法和操作方法">
      <div class="gesture-list">
        ${gestures.map(gesture => `
          <button class="gesture-choice ui-icon-button ui-tooltip-top" type="button" data-gesture="${gesture.id}" data-gesture-name="${gesture.name}" aria-label="${gesture.name}，${gesture.key}" data-tooltip="${gesture.name} · ${gesture.key}">
            <svg viewBox="0 0 32 36" aria-hidden="true">${gesture.icon}</svg>
          </button>`).join('')}
      </div>
      <span class="gesture-separator" aria-hidden="true"></span>
      <button class="gesture-camera-start ui-pill ui-tooltip-top" type="button" aria-label="用我的手施法" data-tooltip="画面只在本机处理，不会上传">
        <svg viewBox="0 0 32 36" aria-hidden="true">${byId.open.icon}</svg><span>用我的手施法</span>
      </button>
    </nav>`;
  stage.viewport.append(container);

  const start = container.querySelector('.gesture-camera-start');
  const cameraMessage = container.querySelector('.gesture-camera-message');
  const preview = container.querySelector('.gesture-preview');
  const previewHide = container.querySelector('.gesture-preview-hide');
  const previewShow = container.querySelector('.gesture-preview-show');
  const video = preview.querySelector('video');
  const overlay = preview.querySelector('canvas');
  const previewContext = overlay.getContext('2d');
  const toast = container.querySelector('.gesture-toast');
  const toastIcon = toast.querySelector('svg');
  const toastLabel = toast.querySelector('span');
  const buttons = Object.fromEntries([...container.querySelectorAll('[data-gesture]')]
    .map(button => [button.dataset.gesture, button]));

  let stopCamera;
  let attempt = 0;
  let capturing = false;
  let disposed = false;
  let activePointer = null;
  let activeGesture = null;
  let lastPoint = { x: .5, y: .5 };
  let highlighted = null;

  function setCameraButton(active, loading = false) {
    start.classList.toggle('is-camera-active', active);
    start.setAttribute('aria-label', loading ? '正在开启摄像头' : active ? '关闭摄像头' : '用我的手施法');
    start.querySelector('span').textContent = loading ? '正在开启摄像头…' : active ? '关闭摄像头' : '用我的手施法';
    start.querySelector('svg').innerHTML = active
      ? '<path d="M4 7h4l1.4-2h5.2L16 7h4v12H4z"/><circle cx="12" cy="13" r="3"/><path d="m3 3 18 18"/>'
      : byId.open.icon;
    start.querySelector('svg').setAttribute('viewBox', active ? '0 0 24 24' : '0 0 32 36');
  }

  function showPreview(visible) {
    preview.hidden = !visible;
    previewShow.hidden = visible || !stopCamera;
    container.classList.toggle('has-preview', visible);
  }

  function drawPreview(hands) {
    if (!previewContext || preview.hidden) return;
    const width = 240, height = 160;
    if (overlay.width !== width || overlay.height !== height) {
      overlay.width = width;
      overlay.height = height;
    }
    previewContext.clearRect(0, 0, width, height);
    if (!video.videoWidth || !video.videoHeight) return;
    const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
    const videoWidth = video.videoWidth * scale;
    const videoHeight = video.videoHeight * scale;
    const left = (width - videoWidth) / 2;
    const top = (height - videoHeight) / 2;
    const x = point => left + point.x * videoWidth;
    const y = point => top + point.y * videoHeight;
    previewContext.lineWidth = 2;
    previewContext.lineCap = 'round';
    previewContext.lineJoin = 'round';
    previewContext.strokeStyle = 'rgba(165, 232, 255, .9)';
    previewContext.fillStyle = '#e5faff';
    for (const points of hands ?? []) {
      if (points.length < 21) continue;
      previewContext.beginPath();
      for (const [a, b] of connections) {
        previewContext.moveTo(x(points[a]), y(points[a]));
        previewContext.lineTo(x(points[b]), y(points[b]));
      }
      previewContext.stroke();
      for (const point of points) {
        previewContext.beginPath();
        previewContext.arc(x(point), y(point), 2, 0, Math.PI * 2);
        previewContext.fill();
      }
    }
  }

  function cameraFailed() {
    stopCamera?.();
    stopCamera = undefined;
    showPreview(false);
    setCameraButton(false);
    cameraMessage.hidden = false;
    cameraMessage.textContent = '没有摄像头也能玩';
  }

  function handleSample(sample) {
    if (disposed) return;
    if (sample.error) cameraFailed();
    drawPreview(sample.sourceHands ?? sample.hands);
    if (!capturing) onCamera(sample);
  }

  async function openCamera() {
    if (capturing || disposed) return;
    unlock();
    if (stopCamera) {
      stopCamera();
      stopCamera = undefined;
      showPreview(false);
      setCameraButton(false);
      onCamera({ hands: [], gesture: null, time: performance.now() / 1000 });
      return;
    }
    const currentAttempt = ++attempt;
    start.disabled = true;
    setCameraButton(false, true);
    cameraMessage.hidden = true;
    try {
      const stop = await startHandCamera(video, handleSample);
      if (disposed || currentAttempt !== attempt) {
        stop();
        return;
      }
      stopCamera = stop;
      showPreview(true);
      setCameraButton(true);
    } catch {
      if (!disposed && currentAttempt === attempt) cameraFailed();
    } finally {
      if (!disposed) start.disabled = false;
    }
  }

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((event.clientY - rect.top) / rect.height, 0, 1),
    };
  }

  function pointerDown(event) {
    if (capturing || !event.isPrimary || event.button !== 0) return;
    unlock();
    lastPoint = canvasPoint(event);
    activePointer = event.pointerId;
    activeGesture = isPhoto(lastPoint) ? 'pinch' : 'wand';
    canvas.setPointerCapture(event.pointerId);
    onAction(activeGesture, lastPoint, 'start');
  }

  function pointerMove(event) {
    if (capturing) return;
    lastPoint = canvasPoint(event);
    if (activePointer === event.pointerId) onAction(activeGesture, lastPoint, 'move');
    else if (activePointer === null) onPointer(lastPoint);
  }

  function endPointer(event) {
    if (activePointer !== event.pointerId) return;
    const gesture = activeGesture;
    activePointer = null;
    activeGesture = null;
    onAction(gesture, lastPoint, 'end');
  }

  function wheel(event) {
    if (capturing) return;
    event.preventDefault();
    unlock();
    lastPoint = canvasPoint(event);
    onAction('stretch', lastPoint, 'move', clamp(-event.deltaY * .001, -.2, .2));
  }

  function keyboard(event) {
    if (capturing || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName)) return;
    const id = byKey[event.key];
    if (!id) return;
    event.preventDefault();
    unlock();
    onAction(id, lastPoint, 'pulse');
  }

  function gestureClick(event) {
    if (capturing) return;
    const button = event.target.closest('[data-gesture]');
    if (!button) return;
    unlock();
    onAction(button.dataset.gesture, lastPoint, 'pulse');
  }

  function hidePreview() { showPreview(false); }
  function restorePreview() { if (stopCamera) showPreview(true); }

  start.addEventListener('click', openCamera);
  previewHide.addEventListener('click', hidePreview);
  previewShow.addEventListener('click', restorePreview);
  container.querySelector('.gesture-list').addEventListener('click', gestureClick);
  canvas.addEventListener('pointerdown', pointerDown);
  canvas.addEventListener('pointermove', pointerMove);
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('lostpointercapture', endPointer);
  canvas.addEventListener('wheel', wheel, { passive: false });
  window.addEventListener('keydown', keyboard);
  let parentWindow;
  try {
    if (window.parent !== window && window.parent.location.origin === window.location.origin) {
      parentWindow = window.parent;
      parentWindow.addEventListener('keydown', keyboard);
    }
  } catch {
    // 跨域嵌入时，焦点进入场景后依然可以使用快捷键。
  }

  return {
    video,
    update(id, age) {
      if (id !== highlighted) {
        buttons[highlighted]?.classList.remove('active');
        buttons[highlighted]?.removeAttribute('aria-current');
        buttons[id]?.classList.add('active');
        buttons[id]?.setAttribute('aria-current', 'true');
        highlighted = id;
      }
      const elapsed = Number.isFinite(age) ? age : Infinity;
      const visible = Boolean(byId[id]) && elapsed >= 0 && elapsed < .8;
      const label = visible ? byId[id].toast : '';
      if (toastLabel.textContent !== label) {
        toastLabel.textContent = label;
        toastIcon.innerHTML = visible ? byId[id].icon : '';
      }
      const fadeIn = clamp(elapsed / .12, 0, 1);
      const fadeOut = clamp((.8 - elapsed) / .25, 0, 1);
      toast.style.opacity = visible ? String(Math.min(fadeIn, fadeOut)) : '0';
      toast.style.transform = `translate(-50%, ${-12 * clamp(elapsed / .8, 0, 1)}px)`;
      if (buttons[id]) buttons[id].style.setProperty('--gesture-label-opacity', visible ? String(Math.min(fadeIn, fadeOut)) : '0');
    },
    // 录制真手视频时，把右下角摄像头小窗合成进画面用。
    previewParts() {
      return preview.hidden || !video.videoWidth ? null : { element: preview, video, overlay };
    },
    setCapturing(active) {
      capturing = active;
      container.classList.toggle('gesture-interface-hidden', active);
      if (active && activePointer !== null) {
        const gesture = activeGesture;
        activePointer = null;
        activeGesture = null;
        onAction(gesture, lastPoint, 'end');
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      attempt++;
      stopCamera?.();
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointermove', pointerMove);
      canvas.removeEventListener('pointerup', endPointer);
      canvas.removeEventListener('pointercancel', endPointer);
      canvas.removeEventListener('lostpointercapture', endPointer);
      canvas.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', keyboard);
      parentWindow?.removeEventListener('keydown', keyboard);
      container.remove();
    },
  };
}
