import { scenes } from './scenes.js';
import { createSlider, sweepStars } from './sparks.js';
import './style.css';

const host = document.querySelector('#stage-host');
const switcher = document.querySelector('#switcher');
const scrollport = document.querySelector('#scrollport');
const tabs = document.querySelector('#tabs');
const soundButton = document.querySelector('#sound');
const moveSlider = createSlider(document.querySelector('#slider'), document.querySelector('#trail'));
const stardust = document.querySelector('#stardust');
const buttons = new Map();
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function route() {
  const scene = scenes.find(item => '#' + item.id === location.hash);
  if (!scene && location.hash) history.replaceState(null, '', '#' + scenes[0].id);
  return scene ?? scenes[0];
}
let current, frame, desired = route(), pendingReady, pendingDissolve;
let sound = false, soundChosen = false, hideTimer;

function send(type, fields) {
  frame?.contentWindow?.postMessage({ type, ...fields }, location.origin);
}

function applySound(on, notify = true) {
  soundChosen = true;
  sound = on;
  const label = on ? '关闭声音' : '开启声音';
  soundButton.setAttribute('aria-pressed', String(on));
  soundButton.setAttribute('aria-label', label);
  soundButton.title = label;
  if (notify) send('scene:sound', { on });
}
soundButton.addEventListener('click', () => applySound(!sound));

function showBar() {
  clearTimeout(hideTimer);
  switcher.classList.remove('idle');
  hideTimer = setTimeout(() => switcher.classList.add('idle'), 3000);
}
for (const event of ['pointermove', 'pointerdown', 'keydown', 'focusin']) {
  window.addEventListener(event, showBar, { passive: true });
}

for (const scene of scenes) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = scene.name;
  button.dataset.scene = scene.id;
  button.addEventListener('click', () => {
    if (!soundChosen) applySound(true, current === scene);
    if (location.hash !== '#' + scene.id) history.pushState(null, '', '#' + scene.id);
    requestScene(scene);
  });
  tabs.append(button);
  buttons.set(scene.id, button);
}

let selected;
function mark(scene) {
  const old = selected;
  selected = scene;
  for (const key of ['accent', 'glow', 'panel', 'text']) {
    document.documentElement.style.setProperty('--' + key, scene[key]);
  }
  document.title = '照片圣诞 · ' + scene.name;
  const button = buttons.get(scene.id);
  if (old) buttons.get(old.id).removeAttribute('aria-current');
  button.setAttribute('aria-current', 'page');
  moveSlider(button, scene.glow, Boolean(old));
  const centered = button.offsetLeft + button.offsetWidth / 2 - scrollport.clientWidth / 2;
  scrollport.scrollTo({ left: centered, behavior: old ? 'smooth' : 'instant' });
}

function arrived() {
  if (!pendingReady) return;
  const resolve = pendingReady;
  pendingReady = null;
  resolve();
}
window.addEventListener('message', event => {
  if (event.origin !== location.origin || !frame || event.source !== frame.contentWindow) return;
  switch (event.data?.type) {
    case 'scene:ready':
      send('scene:sound', { on: sound });
      arrived();
      break;
    case 'scene:activity':
      showBar();
      break;
    case 'scene:dissolved':
      pendingDissolve?.();
      break;
  }
});

async function mount(scene) {
  current = scene;
  host.dataset.phase = 'loading';
  const ready = new Promise(resolve => { pendingReady = resolve; });
  const next = frame ? document.createElement('iframe') : document.querySelector('#scene-frame');
  next.id = 'scene-frame';
  next.title = scene.name;
  next.dataset.scene = scene.id;
  next.allow = 'autoplay; fullscreen';
  next.allowFullscreen = true;
  const url = new URL('./scenes/' + scene.path + '/index.html', document.baseURI);
  url.searchParams.set('embed', '1');
  url.searchParams.set('ratio', matchMedia('(orientation: landscape)').matches ? '16:9' : '9:16');
  let fallback;
  next.addEventListener('load', () => {
    if (frame === next && pendingReady) fallback = setTimeout(arrived, 6000);
  }, { once: true });
  next.src = url.href;
  if (frame) {
    frame.src = 'about:blank';
    frame.replaceWith(next);
  }
  frame = next;
  await ready;
  clearTimeout(fallback);
  host.dataset.phase = 'entering';
  await delay(600);
  stardust.hidden = true;
  host.dataset.phase = 'idle';
  if (current !== desired) void switchTo(desired);
}

async function switchTo(scene) {
  host.dataset.phase = 'dissolving';
  const acknowledged = new Promise(resolve => { pendingDissolve = resolve; });
  send('scene:dissolve');
  sweepStars(stardust, current.glow);
  mark(scene);
  await delay(900);
  // Allow a late or older scene to finish without holding navigation open.
  await Promise.race([acknowledged, delay(150)]);
  pendingDissolve = null;
  await mount(scene);
}

function requestScene(scene) {
  desired = scene;
  if (host.dataset.phase === 'idle' && scene !== current) void switchTo(scene);
}
window.addEventListener('popstate', () => requestScene(route()));
window.addEventListener('hashchange', () => requestScene(route()));
new ResizeObserver(() => {
  if (selected) moveSlider(buttons.get(selected.id), selected.glow, false);
}).observe(tabs);
showBar();
mark(desired);
void mount(desired);
