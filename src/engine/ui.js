import { assetUrl, readParams } from './params.js';
import { startRecording, stopRecording } from './recorder.js';
import './ui.css';

const icons = {
  replay: '<path d="M4 10a8 8 0 1 1 1.3 6.7"/><path d="M4 4v6h6"/>',
  record: '<circle cx="12" cy="12" r="4.5" fill="currentColor" stroke="none"/>',
  fullscreen: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  exitFullscreen: '<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
};

function iconMarkup(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
}

function iconButton(label, icon) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ui-icon-button';
  button.setAttribute('aria-label', label);
  button.dataset.tooltip = label;
  button.innerHTML = iconMarkup(icon);
  return button;
}

export function showPhoto(photo, container = document.body) {
  const dialog = document.createElement('dialog');
  dialog.className = 'photo-dialog ui-glass';
  dialog.setAttribute('aria-label', '照片大图');
  dialog.setAttribute('closedby', 'any');
  const img = document.createElement('img');
  img.src = assetUrl(photo.medium);
  img.alt = photo.name;
  const form = document.createElement('form');
  form.method = 'dialog';
  const close = iconButton('关闭', 'close');
  close.type = 'submit';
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

export function createUI({ stage, help = '', count = 0, onReplay, onRecord, params = readParams() }) {
  const { viewport, renderer, onFrame } = stage;
  viewport.classList.toggle('stage-embedded', new URLSearchParams(window.location.search).get('embed') === '1');
  const controls = document.createElement('div');
  controls.className = 'stage-controls';
  controls.setAttribute('aria-label', '场景工具');
  const replayButton = iconButton('重播', 'replay');
  const recordButton = iconButton('录制视频', 'record');
  recordButton.classList.add('stage-record-button');
  recordButton.setAttribute('aria-pressed', 'false');
  const recordIndicator = document.createElement('output');
  recordIndicator.className = 'stage-record-indicator ui-pill';
  recordIndicator.hidden = true;
  recordIndicator.setAttribute('aria-live', 'off');
  const fullButton = iconButton('全屏', 'fullscreen');
  const hint = document.createElement('p');
  hint.className = 'stage-hint';
  hint.textContent = help;
  hint.hidden = !help;
  const status = document.createElement('p');
  status.className = 'stage-status';
  status.setAttribute('role', 'status');
  const canvas = renderer.domElement;
  const events = new AbortController();
  let recording = false;
  let recordController;
  let recordingTimer;
  let idleTimer;

  if (!params.record && params.t === null) {
    controls.append(replayButton, recordButton, recordIndicator, fullButton);
    viewport.append(controls, hint, status);
  }

  function updateIndicator(started) {
    const seconds = Math.floor((performance.now() - started) / 1000);
    const minutes = String(Math.floor(seconds / 60)).padStart(2, '0');
    recordIndicator.textContent = `录制中 ${minutes}:${String(seconds % 60).padStart(2, '0')}`;
  }

  function setRecording(active) {
    if (recording === active) return;
    recording = active;
    recordButton.classList.toggle('is-recording', active);
    recordButton.setAttribute('aria-pressed', String(active));
    const label = active ? '停止录制' : '录制视频';
    recordButton.setAttribute('aria-label', label);
    recordButton.dataset.tooltip = label;
    recordIndicator.hidden = !active;
    clearInterval(recordingTimer);
    if (active) {
      const started = performance.now();
      updateIndicator(started);
      recordingTimer = setInterval(() => updateIndicator(started), 1000);
    }
  }

  function setActive() {
    controls.classList.remove('is-idle');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => controls.classList.add('is-idle'), 3000);
  }

  if (!params.record && params.t === null) {
    window.addEventListener('pointermove', setActive, { passive: true, signal: events.signal });
    window.addEventListener('pointerdown', setActive, { passive: true, signal: events.signal });
    window.addEventListener('keydown', setActive, { signal: events.signal });
    setActive();
  }

  replayButton.addEventListener('click', () => {
    status.textContent = '';
    try {
      Promise.resolve(onReplay?.()).catch(error => { status.textContent = error.message; });
    } catch (error) {
      status.textContent = error.message;
    }
  });

  function updateFullscreen() {
    const active = Boolean(document.fullscreenElement);
    const label = active ? '退出全屏' : '全屏';
    fullButton.innerHTML = iconMarkup(active ? 'exitFullscreen' : 'fullscreen');
    fullButton.setAttribute('aria-label', label);
    fullButton.dataset.tooltip = label;
  }
  document.addEventListener('fullscreenchange', updateFullscreen, { signal: events.signal });
  fullButton.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await viewport.requestFullscreen();
    } catch {
      status.textContent = '当前浏览器无法进入全屏。';
    }
  });

  recordButton.addEventListener('click', () => {
    status.textContent = '';
    if (recording) {
      if (recordController) recordController.abort();
      else void stopRecording().catch(error => { status.textContent = error.message; }).finally(() => setRecording(false));
      return;
    }
    setRecording(true);
    if (!onRecord) {
      try { startRecording({ canvas }); }
      catch (error) { status.textContent = error.message; setRecording(false); }
      return;
    }
    const controller = new AbortController();
    recordController = controller;
    try {
      const result = onRecord(controller.signal);
      Promise.resolve(result).catch(error => {
        if (error?.name !== 'AbortError') status.textContent = error.message;
      }).finally(() => {
        if (recordController !== controller) return;
        recordController = undefined;
        setRecording(false);
      });
    } catch (error) {
      status.textContent = error.message;
      if (recordController === controller) {
        recordController = undefined;
        setRecording(false);
      }
    }
  });

  if (params.debug && !params.record) {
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
    controls, hint, replayButton, recordButton, fullButton, status, setRecording,
    showPhoto: photo => showPhoto(photo, viewport),
    setHelp(text) { hint.textContent = text; hint.hidden = !text; },
    dispose() {
      events.abort();
      recordController?.abort();
      clearTimeout(idleTimer);
      clearInterval(recordingTimer);
    },
  };
}
