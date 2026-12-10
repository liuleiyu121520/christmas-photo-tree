import { loadMusic } from './audio.js';

const enabled = new URLSearchParams(window.location.search).get('embed') === '1'
  && window.parent !== window;

export function isEmbedded() {
  return enabled;
}

export function createEmbed({ stage, timeline, onSound, onDissolve } = {}) {
  if (!enabled) return;

  let disposed = false;
  let stopped = false;
  let dissolving = false;
  let dissolveTimer;
  let soundOn = false;
  let soundRequest = 0;
  let player;
  let prompt;
  let lastActivity = 0;

  const post = message => window.parent.postMessage(message, window.location.origin);
  const music = Promise.resolve().then(() => loadMusic()).then(loaded => {
    player = loaded;
    if (stopped || disposed) {
      player.pause();
      void player.context.close().catch(() => {});
      return player;
    }
    if (!soundOn) player.setVolume(0);
    return player;
  });
  void music.catch(() => {});

  function hidePrompt() {
    prompt?.remove();
    prompt = undefined;
  }

  function showPrompt() {
    if (prompt || disposed || !soundOn) return;
    prompt = document.createElement('button');
    prompt.type = 'button';
    prompt.textContent = '点击开启声音';
    prompt.setAttribute('aria-label', '点击开启背景音乐');
    Object.assign(prompt.style, {
      position: 'absolute', left: '50%', bottom: 'max(2.5rem, env(safe-area-inset-bottom))',
      transform: 'translateX(-50%)', zIndex: '100', padding: '.6rem 1rem',
      border: '1px solid #bcd4ff77', borderRadius: '2rem',
      background: '#07101cdb', color: '#eaf7ff', cursor: 'pointer',
    });
    prompt.addEventListener('click', () => {
      // Resume directly in the activation handler before any asynchronous work.
      void player?.context.resume().catch(() => {});
      void setSound(true);
    });
    stage.viewport.append(prompt);
    post({ type: 'scene:sound-blocked' });
  }

  async function setSound(on) {
    if (stopped || dissolving) return;
    soundOn = on;
    const request = ++soundRequest;
    if (!on) hidePrompt();
    try {
      const current = await music;
      if (disposed || request !== soundRequest) return;
      current.setVolume(on ? .65 : 0);
      if (!on) {
        if (onSound) await onSound(false, current);
        else current.pause();
        return;
      }
      const playback = Promise.resolve(onSound ? onSound(true, current) : current.play(timeline.time()));
      void playback.then(() => {
        if (!soundOn || disposed) {
          current.setVolume(0);
          current.pause();
          if (onSound && !disposed) void Promise.resolve(onSound(false, current)).catch(() => {});
        }
      }).catch(() => {});
      let timeout;
      try {
        await Promise.race([
          playback,
          new Promise((_, reject) => {
            timeout = setTimeout(() => reject(new Error('audio activation timed out')), 1200);
          }),
        ]);
      } finally {
        clearTimeout(timeout);
      }
      if (disposed || !soundOn) {
        current.pause();
        return;
      }
      if (request !== soundRequest) return;
      if (current.context.state !== 'running') throw new Error('audio context suspended');
      hidePrompt();
      post({ type: 'scene:sound-ready' });
    } catch {
      if (request === soundRequest) showPrompt();
    }
  }

  function activity() {
    const now = performance.now();
    if (now - lastActivity < 250) return;
    lastActivity = now;
    post({ type: 'scene:activity' });
  }

  function receive(event) {
    if (event.source !== window.parent || event.origin !== window.location.origin) return;
    if (event.data?.type === 'scene:sound' && !dissolving) void setSound(event.data.on === true);
    else if (event.data?.type === 'scene:dissolve' && !dissolving) {
      dissolving = true;
      onDissolve?.();
      dissolveTimer = setTimeout(() => {
        stop();
        post({ type: 'scene:dissolved' });
      }, 900);
    }
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    soundOn = false;
    soundRequest++;
    hidePrompt();
    timeline.pause();
    if (player) {
      if (onSound) void Promise.resolve(onSound(false, player)).catch(() => {});
      player.pause();
      void player.context.close().catch(() => {});
    }
    stage.stop();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    clearTimeout(dissolveTimer);
    stop();
    stage.renderer.forceContextLoss();
    stage.dispose();
  }

  window.addEventListener('message', receive);
  window.addEventListener('pointermove', activity, { passive: true });
  window.addEventListener('pointerdown', activity, { passive: true });
  window.addEventListener('touchstart', activity, { passive: true });
  window.addEventListener('pagehide', dispose, { once: true });

  timeline.pause(0, true);
  const off = stage.onFrame(() => {
    off();
    requestAnimationFrame(() => {
      if (stopped || disposed) return;
      timeline.play(0);
      post({ type: 'scene:ready' });
    });
  });
}
