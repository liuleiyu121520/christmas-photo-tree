import { assetUrl } from './params.js';

export const BPM = 100;
const duration = 32;
const beatStep = 60 / BPM;
const callbacks = new Set();
let loading;
let music;
let beatAnalysis;

function compose(context) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, duration * rate, rate);
  const samples = buffer.getChannelData(0);
  const melody = [60, 64, 67, 72, 71, 67, 64, 62, 65, 69, 72, 76, 74, 69, 67, 64];
  const beats = [];
  const tau = 2 * Math.PI;
  for (let start = 0, beat = 0; start < duration; start = ++beat * beatStep) {
    beats.push(start);
    const from = Math.round(start * rate);
    const frequency = 440 * 2 ** ((melody[beat % melody.length] - 69) / 12);
    for (let i = 0; i < Math.min(rate * .58, samples.length - from); i++) {
      const t = i / rate;
      const attack = Math.min(1, t * 360);
      const kick = Math.sin(tau * (62 * t + .85 * (1 - Math.exp(-t * 48)))) * Math.exp(-t * 17) * .29;
      const bell = (Math.sin(tau * frequency * t) * .12
        + Math.sin(tau * frequency * 2.01 * t) * .047
        + Math.sin(tau * frequency * 3.98 * t) * .022 * Math.exp(-t * 9)) * Math.exp(-t * 6);
      samples[from + i] += (kick + bell) * attack;
    }
  }
  return { buffer, beats };
}

async function analyze(buffer) {
  const rate = 8000;
  const filter = new OfflineAudioContext(1, Math.ceil(buffer.duration * rate), rate);
  const source = filter.createBufferSource();
  source.buffer = buffer;
  const low = filter.createBiquadFilter(), high = filter.createBiquadFilter();
  low.type = 'lowpass';
  low.frequency.value = 150;
  high.type = 'highpass';
  high.frequency.value = 60;
  source.connect(high).connect(low).connect(filter.destination);
  source.start();
  const samples = (await filter.startRendering()).getChannelData(0);
  const step = Math.round(rate * .02);
  const energies = [];
  for (let i = 0; i + step <= samples.length; i += step) {
    let energy = 0;
    for (let j = i; j < i + step; j++) energy += samples[j] ** 2;
    energies.push(energy / step);
  }
  const mean = energies.reduce((sum, energy) => sum + energy, 0) / Math.max(1, energies.length);
  const beats = [];
  for (let i = 1; i < energies.length - 1; i++) {
    const recent = energies.slice(Math.max(0, i - 12), i);
    const baseline = recent.reduce((sum, energy) => sum + energy, 0) / recent.length;
    const time = i * step / rate;
    if (energies[i] > Math.max(1e-7, mean * .3, baseline * 1.55, energies[i - 1])
        && energies[i] >= energies[i + 1] && time - (beats.at(-1) ?? -1) >= .25) beats.push(time);
  }
  return beats;
}

async function createMusic(context) {
  let buffer;
  let beats = null;
  try {
    const response = await fetch(assetUrl('music/bgm.mp3'));
    if (response.ok && !response.headers.get('content-type')?.includes('text/html')) {
      buffer = await context.decodeAudioData(await response.arrayBuffer());
    }
  } catch {
    // 文件损坏或浏览器无法解码时继续使用合成音乐。
  }
  const synthesized = !buffer;
  if (synthesized) ({ buffer, beats } = compose(context));
  const audioNode = context.createGain();
  audioNode.connect(context.destination);
  audioNode.gain.value = .65;
  let source, started = 0, offset = 0, frame, lastBeat = -Infinity, nextBeat;
  const time = () => source ? (offset + context.currentTime - started) % buffer.duration : offset;

  function checkBeats() {
    if (!source) return;
    const elapsed = offset + context.currentTime - started;
    if (beats?.length) {
      const cycle = Math.floor(elapsed / buffer.duration);
      nextBeat ??= cycle * beats.length + beats.filter(beat => beat < elapsed % buffer.duration - .008).length;
      nextBeat = Math.max(nextBeat, cycle * beats.length);
      const index = nextBeat % beats.length;
      const beatTime = beats[index];
      const beatCycle = Math.floor(nextBeat / beats.length);
      if (beatCycle * buffer.duration + beatTime <= elapsed + .008) {
        nextBeat++;
        if (context.currentTime - lastBeat >= .25) {
          lastBeat = context.currentTime;
          for (const callback of callbacks) callback(beatTime, index);
        }
      }
    }
    frame = requestAnimationFrame(checkBeats);
  }

  function pause() {
    if (!source) return;
    offset = time();
    source.stop();
    source.disconnect();
    source = null;
    cancelAnimationFrame(frame);
  }

  const player = {
    audioNode, context, buffer, synthesized, duration: buffer.duration, bpm: synthesized ? BPM : null,
    async play(at) {
      await context.resume();
      if (source && at === undefined) return;
      pause();
      if (Number.isFinite(at)) offset = Math.max(0, at) % buffer.duration;
      source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(audioNode);
      started = context.currentTime;
      source.start(started, offset);
      nextBeat = undefined;
      checkBeats();
    },
    pause,
    getCurrentTime: time,
    setVolume(value) { audioNode.gain.value = Math.max(0, Math.min(1, value)); },
    async getBeatTimes() {
      if (!beats) {
        beatAnalysis ??= analyze(buffer);
        beats = await beatAnalysis;
      }
      return [...beats];
    },
  };
  if (!synthesized) void player.getBeatTimes().catch(() => {});
  return player;
}

export function loadMusic() {
  if (!loading) {
    const Context = window.AudioContext || window.webkitAudioContext;
    const context = new Context();
    loading = createMusic(context).then(player => (music = player));
  }
  return loading;
}

export function getCurrentTime() {
  return music?.getCurrentTime() ?? 0;
}

export async function getBeatTimes() {
  return (await loadMusic()).getBeatTimes();
}

export function onBeat(callback) {
  callbacks.add(callback);
  return () => callbacks.delete(callback);
}

export async function playChime() {
  const { context, audioNode } = await loadMusic();
  await context.resume();
  const now = context.currentTime;
  for (const [i, frequency] of [1318.5, 1760, 2093, 3136].entries()) {
    const tone = context.createOscillator();
    const gain = context.createGain();
    const start = now + i * .029;
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(.075 / (1 + i * .35), start + .009);
    gain.gain.exponentialRampToValueAtTime(.0001, start + .78);
    tone.connect(gain).connect(audioNode);
    tone.start(start);
    tone.stop(start + .8);
  }
}
