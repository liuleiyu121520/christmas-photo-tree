import { rng } from '../../engine/random.js';

const entry = 10;

export async function preparePhotoAudio(player, items, seed, hangEvents = []) {
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!player || !Offline) return null;
  const rate = player.context.sampleRate;
  const end = Math.max(21.5, ...items.map(item => item.captureAt + .65));
  const mix = new Offline(1, Math.ceil((end - entry) * rate), rate);
  const noise = mix.createBuffer(1, Math.ceil(.9 * rate), rate);
  const samples = noise.getChannelData(0);
  const random = rng(seed + 821);
  for (let i = 0; i < samples.length; i++) samples[i] = random() * 2 - 1;
  const wind = mix.createBufferSource();
  wind.buffer = noise;
  const pass = mix.createBiquadFilter();
  pass.type = 'bandpass';
  pass.Q.value = .8;
  pass.frequency.setValueAtTime(400, 0);
  pass.frequency.exponentialRampToValueAtTime(1800, .9);
  const air = mix.createGain();
  air.gain.setValueAtTime(.001, 0);
  air.gain.linearRampToValueAtTime(.14, .24);
  air.gain.exponentialRampToValueAtTime(.001, .9);
  wind.connect(pass).connect(air).connect(mix.destination);
  wind.start(0);

  const bloom = 14.5 - entry;
  for (const frequency of [196, 246.94, 293.66]) {
    const tone = mix.createOscillator();
    const volume = mix.createGain();
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(.0001, bloom);
    volume.gain.exponentialRampToValueAtTime(.005, bloom + .12);
    volume.gain.exponentialRampToValueAtTime(.0001, bloom + 1.15);
    tone.connect(volume).connect(mix.destination);
    tone.start(bloom);
    tone.stop(bloom + 1.2);
  }

  const pentatonic = [0, 2, 4, 7, 9];
  items.forEach((item, index) => {
    const start = item.captureAt - entry;
    const step = Math.floor(index * 16 / items.length);
    const midi = 68 + Math.floor(step / 5) * 12 + pentatonic[step % 5];
    const frequency = 440 * 2 ** ((midi - 69) / 12);
    for (const [partial, peak] of [[1, .029], [2.32, .009]]) {
      const tone = mix.createOscillator();
      const volume = mix.createGain();
      tone.frequency.value = frequency * partial;
      volume.gain.setValueAtTime(.0001, start);
      volume.gain.exponentialRampToValueAtTime(peak, start + .012);
      volume.gain.exponentialRampToValueAtTime(.0001, start + .42);
      tone.connect(volume).connect(mix.destination);
      tone.start(start);
      tone.stop(start + .45);
    }
  });
  // Coalesce arrivals in the same 60 fps frame so a dense cluster remains quiet.
  const tappedFrames = new Set();
  for (const event of hangEvents) {
    const arrival = event.time ?? event.hangAt;
    if (!Number.isFinite(arrival) || arrival < entry || arrival >= end) continue;
    const frame = Math.floor(arrival * 60);
    if (tappedFrames.has(frame)) continue;
    tappedFrames.add(frame);
    const start = arrival - entry;
    const tone = mix.createOscillator();
    const volume = mix.createGain();
    tone.frequency.value = 1400 + 600 * random();
    volume.gain.setValueAtTime(.0001, start);
    volume.gain.exponentialRampToValueAtTime(.003, start + .004);
    volume.gain.exponentialRampToValueAtTime(.0001, start + .075);
    tone.connect(volume).connect(mix.destination);
    tone.start(start);
    tone.stop(start + .08);
  }
  const buffer = await mix.startRendering();
  let source;
  function pause() {
    if (!source) return;
    source.onended = null;
    source.stop();
    source.disconnect();
    source = null;
  }
  return {
    pause,
    play(time) {
      pause();
      if (time >= end) return;
      const clip = player.context.createBufferSource();
      clip.buffer = buffer;
      clip.connect(player.audioNode);
      clip.onended = () => { clip.disconnect(); if (source === clip) source = null; };
      source = clip;
      clip.start(player.context.currentTime + Math.max(0, entry - time), Math.max(0, time - entry));
    },
  };
}
