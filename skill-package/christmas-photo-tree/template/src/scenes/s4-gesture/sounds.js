import { rng } from '../../engine/random.js';

const noiseBuffers = new WeakMap();

function addTone(context, destination, {
  frequency, endFrequency = frequency, delay = 0, duration = .28, volume = .025, type = 'sine',
}) {
  const at = context.currentTime + delay;
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, at);
  oscillator.frequency.exponentialRampToValueAtTime(endFrequency, at + duration);
  envelope.gain.setValueAtTime(.0001, at);
  envelope.gain.exponentialRampToValueAtTime(volume, at + .012);
  envelope.gain.exponentialRampToValueAtTime(.0001, at + duration);
  oscillator.connect(envelope).connect(destination);
  oscillator.onended = () => {
    oscillator.disconnect();
    envelope.disconnect();
  };
  oscillator.start(at);
  oscillator.stop(at + duration + .01);
}

function addNoise(context, destination, { duration, volume, frequency, delay = 0 }) {
  let buffer = noiseBuffers.get(context);
  if (!buffer) {
    buffer = context.createBuffer(1, Math.ceil(context.sampleRate * .3), context.sampleRate);
    const samples = buffer.getChannelData(0);
    const random = rng(27);
    for (let i = 0; i < samples.length; i++) samples[i] = random() * 2 - 1;
    noiseBuffers.set(context, buffer);
  }
  const at = context.currentTime + delay;
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const envelope = context.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = .7;
  envelope.gain.setValueAtTime(.0001, at);
  envelope.gain.exponentialRampToValueAtTime(volume, at + .006);
  envelope.gain.exponentialRampToValueAtTime(.0001, at + duration);
  source.connect(filter).connect(envelope).connect(destination);
  source.onended = () => {
    source.disconnect();
    filter.disconnect();
    envelope.disconnect();
  };
  source.start(at);
  source.stop(at + duration);
}

export function playSpell(context, destination, id) {
  if (!context || !id) return;
  const output = destination ?? context.destination;
  switch (id) {
    case 'open':
      addNoise(context, output, { frequency: 2500, volume: .018, duration: .19 });
      addTone(context, output, { frequency: 740, endFrequency: 1240, duration: .3 });
      break;
    case 'fist':
      addTone(context, output, { frequency: 740, endFrequency: 330, duration: .34, type: 'triangle' });
      addTone(context, output, { frequency: 520, endFrequency: 220, delay: .04, duration: .26, volume: .015 });
      break;
    case 'pinch':
      addTone(context, output, { frequency: 1180, endFrequency: 1650, duration: .16, volume: .022 });
      break;
    case 'wand':
      addTone(context, output, { frequency: 1319, endFrequency: 1650, duration: .23, volume: .019 });
      addTone(context, output, { frequency: 1976, delay: .055, duration: .27, volume: .012 });
      break;
    case 'peace':
      addNoise(context, output, { frequency: 3100, duration: .08, volume: .035 });
      addNoise(context, output, { frequency: 1800, delay: .085, duration: .07, volume: .022 });
      addTone(context, output, { frequency: 950, endFrequency: 550, duration: .09, volume: .012 });
      break;
    case 'thumb':
      addNoise(context, output, { frequency: 450, duration: .26, volume: .04 });
      addTone(context, output, { frequency: 130, endFrequency: 48, duration: .32, volume: .042 });
      break;
    case 'heart':
      addTone(context, output, { frequency: 523, duration: .48, volume: .018 });
      addTone(context, output, { frequency: 659, delay: .08, duration: .48, volume: .018 });
      addTone(context, output, { frequency: 784, delay: .16, duration: .52, volume: .018 });
      break;
    case 'stretch':
      addTone(context, output, { frequency: 360, endFrequency: 680, duration: .38, volume: .019, type: 'triangle' });
      addTone(context, output, { frequency: 540, endFrequency: 1020, duration: .38, volume: .011 });
      break;
  }
}
