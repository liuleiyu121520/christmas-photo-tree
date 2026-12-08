import { assetUrl, readParams } from './params.js';
import { startRecording, stopRecording } from './recorder.js';
import './ui.css';

export function showPhoto(photo, container = document.body) {
  const dialog = document.createElement('dialog');
  dialog.className = 'photo-dialog';
  dialog.setAttribute('aria-label', '照片大图');
  dialog.setAttribute('closedby', 'any');
  const img = document.createElement('img');
  img.src = assetUrl(photo.medium);
  img.alt = photo.name;
  const form = document.createElement('form');
  form.method = 'dialog';
  const close = document.createElement('button');
  close.textContent = '关闭';
  close.autofocus = true;
  form.append(close);
  dialog.append(img, form);
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    dialog.addEventListener('click', event => {
      const { left, right, top, bottom } = dialog.getBoundingClientRect();
      if (event.target === dialog && (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom)) dialog.close();
    });
  }
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  container.append(dialog);
  dialog.showModal();
  return dialog;
}

export function createUI({ stage, help = '', count = 0, onRecord, params = readParams() }) {
  const { viewport, renderer, onFrame } = stage;
  const controls = document.createElement('div');
  controls.className = 'stage-controls';
  const hint = document.createElement('p');
  hint.className = 'stage-hint';
  hint.textContent = help;
  hint.hidden = !help;
  const recordButton = document.createElement('button');
  recordButton.type = 'button';
  recordButton.textContent = '录制视频';
  const full = document.createElement('button');
  full.type = 'button';
  full.textContent = '全屏';
  const status = document.createElement('p');
  status.className = 'stage-status';
  status.setAttribute('role', 'status');
  const canvas = renderer.domElement;

  if (!params.record && params.t === null) {
    controls.append(recordButton);
    if (document.fullscreenEnabled && viewport.requestFullscreen) controls.append(full);
    viewport.append(controls, hint, status);
  }
  full.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await viewport.requestFullscreen();
    } catch {
      status.textContent = '当前浏览器无法进入全屏。';
    }
  });
  recordButton.addEventListener('click', async () => {
    try {
      status.textContent = '';
      if (onRecord) await onRecord();
      else if (recordButton.dataset.active) {
        await stopRecording();
        delete recordButton.dataset.active;
        recordButton.textContent = '录制视频';
      } else {
        startRecording({ canvas });
        recordButton.dataset.active = '1';
        recordButton.textContent = '结束录制';
      }
    } catch (error) {
      status.textContent = error.message;
    }
  });

  if (params.debug) {
    const meter = document.createElement('output');
    meter.className = 'stage-debug';
    meter.textContent = `测量中 · ${count} 张`;
    viewport.append(meter);
    let frames = 0, from;
    onFrame((_dt, now) => {
      from ??= now;
      frames++;
      if (now - from < 1) return;
      meter.textContent = `${Math.round(frames / (now - from))} FPS · ${count} 张`;
      frames = 0;
      from = now;
    });
  }
  return {
    controls, hint, recordButton, status,
    showPhoto: photo => showPhoto(photo, viewport),
    setHelp(text) { hint.textContent = text; hint.hidden = !text; },
  };
}
