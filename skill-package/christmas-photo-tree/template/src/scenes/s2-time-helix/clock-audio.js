// 所有效果音放在同一段缓冲里，跳转后可从对应时间继续播放。
const buffers = new WeakMap();
const clockDuration = 8.4;
const tau = Math.PI * 2;

function makeClockBuffer(context) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(clockDuration * rate), rate);
  const samples = buffer.getChannelData(0);

  function tick(at, strength) {
    const first = Math.round(at * rate);
    const length = Math.min(Math.round(.035 * rate), samples.length - first);
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const envelope = Math.exp(-t * 185);
      const impulse = Math.sin(tau * 1650 * t) + .45 * Math.sin(tau * 2470 * t);
      samples[first + i] += impulse * envelope * strength;
    }
  }

  function chime(at) {
    const first = Math.round(at * rate);
    const length = Math.min(Math.round(.78 * rate), samples.length - first);
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const attack = Math.min(1, t * 300);
      const fundamental = Math.sin(tau * 1046.5 * t) * Math.exp(-t * 5.4);
      const overtone = Math.sin(tau * 2093 * t) * Math.exp(-t * 9.5) * .28;
      samples[first + i] += (fundamental + overtone) * attack * .055;
    }
  }

  for (let i = 0; i < 3; i++) tick(i * .5, .026);
  for (let month = 0; month < 12; month++) {
    for (let mark = 0; mark < 12; mark++) {
      const at = 1.5 + (month + mark / 12) * .5;
      tick(at, mark % 3 === 0 ? .027 : .015);
    }
    chime(2 + month * .5);
  }
  return buffer;
}

export function createClockAudio() {
  let source = null;

  function stop() {
    if (!source) return;
    const previous = source;
    source = null;
    previous.stop();
    previous.disconnect();
  }

  function play(player, time = 0) {
    stop();
    const offset = Math.max(0, Number.isFinite(time) ? time : 0);
    if (offset >= clockDuration) return;
    const { context, audioNode } = player;
    if (!buffers.has(context)) buffers.set(context, makeClockBuffer(context));
    const next = context.createBufferSource();
    next.buffer = buffers.get(context);
    next.connect(audioNode);
    next.onended = () => {
      if (source === next) source = null;
      next.disconnect();
    };
    source = next;
    next.start(context.currentTime, offset);
  }

  return { play, stop };
}
