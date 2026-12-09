import { loadMusic, onBeat } from '../../engine/audio.js';
import { createEmbed, isEmbedded } from '../../engine/embed.js';
import { loadPhotos } from '../../engine/loadPhotos.js';
import { readParams } from '../../engine/params.js';
import { startRecording, stopRecording } from '../../engine/recorder.js';
import { createStage } from '../../engine/stage.js';
import { createSceneTimeline } from '../../engine/timeline.js';
import { createUI } from '../../engine/ui.js';
import { makeScene, treeCount } from './scene.js';
import { ascent, burstsForBeat, capacity, duration, height, lifetime, makeBurst, makeShow, repeatBeats } from './show.js';
import './style.css';

const params = readParams();

async function run() {
  const stage = createStage({ ratio: params.ratio, bloom: { strength: .63, radius: .43, threshold: .77 } });
  const { viewport, renderer } = stage;
  viewport.classList.add('beat-fireworks');
  const message = document.createElement('p');
  message.className = 'stage-message';
  message.textContent = '正在准备照片与音乐…';
  viewport.append(message);

  const [photos, player] = await Promise.all([loadPhotos(), loadMusic()]);
  const help = player.synthesized
    ? '把你喜欢的音乐命名为 bgm.mp3 放进 public/music/，烟花会自动跟着它的节奏'
    : '烟花正在跟着背景音乐的节奏绽放';
  const beats = await player.getBeatTimes().catch(() => []);
  const loopingBeats = repeatBeats(beats, player.duration);
  const show = makeShow(beats, player.duration, params.seed);
  const world = makeScene(stage, photos, params);
  const timeline = createSceneTimeline({ duration });
  const canvas = renderer.domElement;
  const interactive = !params.record && params.t === null;
  const embedded = isEmbedded();
  let mode = interactive ? (embedded ? 'interactive' : 'idle') : 'preview';
  let audioStart = null;
  let silentTime = 0;
  let shellSound = false;
  let lastBeat = -Infinity;
  let muted = embedded;
  let busy = false;
  let manualIndex = 0;
  const manual = [];
  const cached = new Map();

  function liveBursts(time) {
    const active = [];
    const start = Math.max(0, time - lifetime);
    const end = time + ascent;
    const firstCycle = Math.floor(start / player.duration);
    const lastCycle = Math.floor(end / player.duration);
    for (let cycle = firstCycle; loopingBeats.length && cycle <= lastCycle; cycle++) {
      for (const [index, beat] of loopingBeats.entries()) {
        const at = cycle * player.duration + beat;
        if (at < start || at < ascent) continue;
        if (at > end) break;
        const ordinal = cycle * loopingBeats.length + index + 1;
        if (!cached.has(ordinal)) cached.set(ordinal, burstsForBeat(at, ordinal, params.seed));
        active.push(...cached.get(ordinal));
      }
    }
    for (const [ordinal, events] of cached) {
      if (events[0].time < start) cached.delete(ordinal);
    }
    while (manual.length && manual[0].time < start) manual.shift();
    return active.concat(manual);
  }

  function currentTime() {
    if (audioStart !== null) return Math.max(0, player.context.currentTime - audioStart);
    return embedded && mode === 'interactive' ? silentTime : timeline.time();
  }

  function updateVolume(offset) {
    const gain = player.audioNode.gain;
    const now = player.context.currentTime;
    gain.cancelScheduledValues(now);
    if (!muted && (mode === 'preview' || mode === 'capture') && offset < 2) {
      gain.setValueAtTime(.65 * offset / 2, now);
      gain.linearRampToValueAtTime(.65, now + 2 - offset);
    } else {
      gain.setValueAtTime(muted ? 0 : .65, now);
    }
  }

  async function playAudio(offset) {
    updateVolume(offset);
    await player.play(offset);
    audioStart = player.context.currentTime - offset;
  }

  const stopListening = onBeat(at => {
    if (mode !== 'interactive' || audioStart === null) return;
    const cycle = Math.round((currentTime() - at) / player.duration);
    lastBeat = Math.max(lastBeat, cycle * player.duration + at);
  });

  const ui = createUI({
    stage, params, count: capacity + treeCount, help,
    async onRecord() {
      if (busy || mode === 'capture') return;
      busy = true;
      ui.recordButton.disabled = true;
      try {
        await player.context.resume();
        player.pause();
        audioStart = null;
        timeline.pause(0);
        mode = 'capture';
        viewport.classList.add('capturing');
        startRecording({ canvas, audioNode: player.audioNode });
        await playAudio(0);
      } catch (error) {
        void stopRecording().catch(() => {});
        resetInteraction();
        throw error;
      } finally {
        busy = false;
      }
    },
  });

  const start = document.createElement('button');
  start.type = 'button';
  start.className = 'fireworks-start';
  start.textContent = '点击开始（有声音）';
  const mute = document.createElement('button');
  mute.type = 'button';
  mute.textContent = '静音';
  mute.setAttribute('aria-pressed', 'false');
  mute.addEventListener('click', () => {
    muted = !muted;
    mute.textContent = muted ? '取消静音' : '静音';
    mute.setAttribute('aria-pressed', String(muted));
    updateVolume(currentTime());
  });

  function resetInteraction() {
    player.pause();
    audioStart = null;
    timeline.pause(0);
    mode = embedded ? 'interactive' : 'idle';
    viewport.classList.remove('capturing');
    ui.recordButton.disabled = false;
    if (embedded) {
      silentTime = 0;
      if (shellSound) void playAudio(0).catch(() => { ui.status.textContent = '音乐播放失败，请重试。'; });
    } else start.hidden = false;
  }

  if (interactive) {
    if (!embedded) {
      ui.controls.prepend(mute);
      viewport.append(start);
      start.addEventListener('click', async () => {
        if (busy || mode !== 'idle') return;
        busy = true;
        start.disabled = true;
        ui.status.textContent = '';
        try {
          await player.context.resume();
          lastBeat = -Infinity;
          manual.length = 0;
          cached.clear();
          manualIndex = 0;
          await playAudio(0);
          mode = 'interactive';
          start.hidden = true;
        } catch {
          ui.status.textContent = '音乐播放失败，请再点击一次开始。';
        } finally {
          busy = false;
          start.disabled = false;
        }
      });
    }
    canvas.setAttribute('aria-label', '照片烟花画面，点击引爆额外烟花');
    canvas.addEventListener('click', event => {
      if (mode !== 'interactive') return;
      const rect = canvas.getBoundingClientRect();
      const width = rect.width * height / rect.height;
      const x = (event.clientX - rect.left) / rect.width - .5 + stage.camera.position.x / width;
      const y = 1 - (event.clientY - rect.top) / rect.height + stage.camera.position.y / height;
      manual.push(makeBurst(currentTime() + ascent, 'normal', params.seed + 63001 + manualIndex++ * 757, x, y));
      if (manual.length > 32) manual.shift();
    });
  } else if (params.record && params.t === null) {
    async function previewSound() {
      if (busy || mode !== 'preview' || timeline.time() >= duration || audioStart !== null) return;
      busy = true;
      try {
        await player.context.resume();
        if (mode !== 'preview' || timeline.time() >= duration) return;
        const offset = timeline.time();
        timeline.pause();
        await playAudio(offset);
      } catch {
        timeline.play();
      } finally {
        busy = false;
      }
    }
    if (player.context.state === 'running') void previewSound();
    viewport.addEventListener('pointerdown', () => void previewSound());
    window.addEventListener('keydown', () => void previewSound());
  }

  const meter = params.debug ? document.createElement('output') : null;
  if (meter) {
    meter.className = 'fireworks-count';
    viewport.append(meter);
  }
  let lastCount;
  stage.onFrame(dt => {
    if (embedded && mode === 'interactive' && audioStart === null) silentTime += dt;
    const live = mode === 'interactive';
    const time = live ? currentTime() : Math.min(duration, currentTime());
    const events = live ? liveBursts(time) : mode === 'idle' ? [] : show;
    let accent = live ? Math.exp(-Math.max(0, time - lastBeat) * 7) : 0;
    if (!live) {
      for (const burst of events) {
        if (time >= burst.time && time - burst.time < .65) {
          accent = Math.max(accent, Math.exp(-(time - burst.time) * 7));
        }
      }
    }
    const drawn = Math.min(capacity, world.render(time, events, accent, dt, !live));
    if (meter && drawn !== lastCount) {
      lastCount = drawn;
      meter.textContent = `火花 ${drawn} / ${capacity}`;
    }
    if (!live && audioStart !== null) timeline.time(time);
    if (time >= duration && (mode === 'preview' || mode === 'capture') && params.t === null) {
      player.pause();
      audioStart = null;
      timeline.pause(duration);
      if (mode === 'capture') {
        mode = 'hold';
        queueMicrotask(async () => {
          try {
            await stopRecording();
          } catch (error) {
            ui.status.textContent = error.message;
          } finally {
            resetInteraction();
          }
        });
      } else {
        mode = 'hold';
      }
    }
  });
  window.addEventListener('pagehide', event => { if (!event.persisted) stopListening(); });

  message.remove();
  createEmbed({
    stage, timeline,
    async onSound(on) {
      shellSound = on;
      muted = !on;
      if (!on) {
        silentTime = currentTime();
        player.pause();
        audioStart = null;
        return;
      }
      if (audioStart !== null) return;
      await player.context.resume();
      if (shellSound) await playAudio(silentTime);
    },
  });
  stage.start();
}

run().catch(error => {
  const message = document.querySelector('.stage-message') ?? document.body.appendChild(document.createElement('p'));
  message.className = 'stage-message fireworks-error';
  message.setAttribute('role', 'alert');
  message.textContent = error.message;
  console.error(error);
});
