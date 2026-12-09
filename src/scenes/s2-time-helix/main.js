import { MathUtils, SRGBColorSpace, TextureLoader, Vector3 } from 'three';
import { loadMusic } from '../../engine/audio.js';
import { createEmbed, isEmbedded } from '../../engine/embed.js';
import { loadPhotos } from '../../engine/loadPhotos.js';
import { assetUrl, readParams } from '../../engine/params.js';
import { startRecording, stopRecording } from '../../engine/recorder.js';
import { createStage } from '../../engine/stage.js';
import { createSceneTimeline } from '../../engine/timeline.js';
import { createUI } from '../../engine/ui.js';
import { createAtmosphere } from './atmosphere.js';
import { createCalendar } from './calendar.js';
import { createClockAudio } from './clock-audio.js';
import { createClockTree } from './clock-tree.js';
import { addStarBurst } from './effects.js';
import { createOverlays } from './overlays.js';
import { createRideControls, rideEnd, rideProgress, rideStart, rideTime } from './ride-controls.js';
import { RibbonCurve, treeBottom } from './route.js';
import './style.css';

const params = readParams();
const { clamp, lerp, smoothstep, degToRad, radToDeg } = MathUtils;
const duration = 30;
const turn = Math.PI * 12;

function fade(time, inStart, inEnd, outStart, outEnd) {
  return smoothstep(time, inStart, inEnd) * (1 - smoothstep(time, outStart, outEnd));
}

async function loadHero(photo, textures, perRow) {
  try {
    const texture = await new TextureLoader().loadAsync(assetUrl(photo.medium));
    texture.colorSpace = SRGBColorSpace;
    return { texture, aspect: texture.image.width / texture.image.height };
  } catch {
    const texture = textures[photo.atlas].clone();
    const inset = .5 / texture.image.width;
    texture.repeat.setScalar(1 / perRow - 2 * inset);
    texture.offset.set(photo.col / perRow + inset, 1 - (photo.row + 1) / perRow + inset);
    return { texture, aspect: 1 };
  }
}

async function run() {
  const stage = createStage({ ratio: params.ratio, background: '#09060b', bloom: { strength: .47, threshold: .88, radius: .38 } });
  const { scene, camera, renderer, viewport, bloomPass } = stage;
  const canvas = renderer.domElement;
  const interact = !params.record && params.t === null;
  viewport.classList.add('time-helix');
  viewport.classList.toggle('is-interactive', interact);
  const message = document.createElement('p');
  message.className = 'stage-message';
  message.setAttribute('role', 'status');
  message.textContent = '正在准备照片…';
  viewport.append(message);
  const [album] = await Promise.all([loadPhotos(), document.fonts.load('64px "Great Vibes"').catch(() => [])]);
  const hero = album.photos.find(photo => photo.isHero) ?? album.photos.at(-1);
  const heroImage = await loadHero(hero, album.textures, album.manifest.perRow);
  const heroDate = String(hero.date ?? '').match(/^\d{4}-\d{2}-\d{2}/)?.[0].replaceAll('-', ' · ');
  const curve = new RibbonCurve();
  curve.arcLengthDivisions = 1500;
  const atmosphere = createAtmosphere(scene, params.seed);
  const clock = createClockTree(scene, { ...album, seed: params.seed });
  const calendar = createCalendar(scene, { ...album, curve, hero, seed: params.seed });
  const star = clock.star;
  const burst = addStarBurst(scene, star.position, params.seed + 3);
  const monthTimes = calendar.months.map(month => rideTime(month.progress));
  scene.add(camera);
  const captions = createOverlays(camera, {
    title: `2026 · ${params.text.trim() || '我们的一年'}`, name: params.name.trim(),
    heroTexture: heroImage.texture, heroAspect: heroImage.aspect, heroDate,
  });

  const timeline = createSceneTimeline({ duration });
  const foley = createClockAudio();
  let player, soundEnabled = false, audioVersion = 0;
  let recording = false, preparing = false, finishingRecording = false;
  let recordingReturn, recordingFinished, controls, loopStarted, loopElapsed = 0;
  function pauseAudio() {
    audioVersion++;
    foley.stop();
    player?.pause();
  }
  async function playAudio() {
    if (!player || !(soundEnabled || recording)) return;
    const version = ++audioVersion;
    await player.context.resume();
    if (version !== audioVersion) return;
    const at = timeline.time();
    await player.play(at);
    if (version === audioVersion) foley.play(player, at);
  }
  async function setSound(on, loaded) {
    player = loaded;
    soundEnabled = on;
    if (!on) { pauseAudio(); return; }
    if (!timeline.paused() || timeline.time() >= duration) await playAudio();
  }
  const resumeAudio = () => { void playAudio().catch(() => {}); };
  const afterPaint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  function restorePlayback() {
    const old = recordingReturn;
    recording = preparing = false;
    viewport.classList.remove('is-capturing');
    ui.setRecording(false);
    if (!old) return;
    player?.setVolume(old.volume);
    timeline.pause(old.time, true);
    if (old.time < duration) timeline.play();
    if (soundEnabled) resumeAudio();
    recordingReturn = undefined;
  }
  async function finishRecording(afterFrame = false) {
    if (!recording || finishingRecording) return;
    finishingRecording = true;
    try {
      if (afterFrame) await afterPaint();
      pauseAudio();
      await stopRecording();
    } catch (error) {
      ui.status.textContent = error.message;
    } finally {
      restorePlayback();
      finishingRecording = false;
      recordingFinished?.();
      recordingFinished = undefined;
    }
  }
  const ui = createUI({
    stage, params, count: clock.leafCount + calendar.ordered.length,
    onReplay() {
      if (recording || preparing) return;
      controls?.cancel();
      pauseAudio();
      timeline.play(0);
      if (soundEnabled) resumeAudio();
    },
    async onRecord(signal) {
      if (recording || preparing) return;
      preparing = true;
      const stop = () => { void finishRecording(); };
      const onRecorderError = event => {
        ui.status.textContent = event.error?.message ?? '视频编码失败。';
        void finishRecording();
      };
      let mediaRecorder;
      try {
        player ??= await loadMusic();
        await player.context.resume();
        if (signal.aborted) return;
        controls?.cancel();
        recordingReturn = { time: timeline.time(), volume: player.audioNode.gain.value };
        pauseAudio();
        player.setVolume(.65);
        recording = true;
        viewport.classList.add('is-capturing');
        timeline.pause(0, true);
        await afterPaint();
        if (signal.aborted) {
          restorePlayback();
          return;
        }
        mediaRecorder = startRecording({ canvas, audioNode: player.audioNode });
        mediaRecorder.addEventListener('error', onRecorderError, { once: true });
        preparing = false;
        ui.setRecording(true);
        const finished = new Promise(resolve => { recordingFinished = resolve; });
        signal.addEventListener('abort', stop, { once: true });
        if (signal.aborted) stop();
        else {
          timeline.play(0);
          await playAudio();
        }
        await finished;
      } catch (error) {
        pauseAudio();
        if (recording) await finishRecording();
        else restorePlayback();
        throw error;
      } finally {
        mediaRecorder?.removeEventListener('error', onRecorderError);
        signal.removeEventListener('abort', stop);
        preparing = false;
      }
    },
  });
  timeline.eventCallback('onComplete', async () => {
    if (!recording) {
      if (!interact) pauseAudio();
      return;
    }
    await finishRecording(true);
  });

  if (interact) {
    controls = createRideControls({ viewport, canvas, timeline, months: calendar.months,
      calendar, camera, ui, hero, captions, enabled: () => !recording && !preparing, pauseAudio, resumeAudio });
  }
  if (!isEmbedded() && params.t === null) {
    // Direct visits may require one audio gesture. The visual clock always starts immediately.
    const music = loadMusic();
    let soundButton;
    const syncLabel = () => {
      if (!soundButton) return;
      soundButton.textContent = soundEnabled ? '静音' : '开启声音';
      soundButton.setAttribute('aria-label', soundButton.textContent);
      soundButton.dataset.tooltip = soundButton.textContent;
      soundButton.setAttribute('aria-pressed', String(soundEnabled));
    };
    if (interact) {
      soundButton = document.createElement('button');
      soundButton.type = 'button';
      soundButton.className = 'helix-sound ui-pill';
      syncLabel();
      viewport.append(soundButton);
      soundButton.addEventListener('click', async () => {
        await setSound(!soundEnabled, await music);
        syncLabel();
      });
    }
    void music.then(async loaded => {
      player = loaded;
      if (loaded.context.state === 'running') {
        await setSound(true, loaded);
        syncLabel();
      }
    }).catch(() => {});
  }

  const rideEye = new Vector3(), aim = new Vector3();
  const wideEye = new Vector3(), wideAim = new Vector3(), projected = new Vector3();
  stage.onFrame((_dt, now) => {
    const elapsed = timeline.time();
    if (elapsed < duration || !interact || recording) {
      loopStarted = undefined;
      loopElapsed = 0;
    } else if (timeline.paused()) {
      loopStarted = undefined;
    } else {
      loopStarted ??= now - loopElapsed;
      loopElapsed = now - loopStarted;
    }
    const time = elapsed + loopElapsed;
    const progress = rideProgress(time);
    const s = curve.getUtoTmapping(progress);
    const angle = turn * s;
    const approach = smoothstep(time, 12.52, 13.92);
    const ascent = smoothstep(time, rideEnd, 24.72);
    const pullback = smoothstep(time, 26.98, 28.92);
    const closeup = approach * (1 - ascent);
    const radialOffset = 1.6 * (1 + .30 * closeup);
    curve.getPoint(s, rideEye);
    rideEye.x += Math.sin(angle) * radialOffset;
    rideEye.z += Math.cos(angle) * radialOffset;
    rideEye.y += .4;
    curve.getPoint(Math.min(1, s + lerp(.03, .004, closeup)), aim);
    aim.y += .31 * closeup;
    const wideMix = 1 - approach + pullback;
    const orbit = .56 + .20*smoothstep(time, 0, 13) + Math.max(0, time - 27) * .075;
    const distance = Math.max(17.8, 11.2 / camera.aspect) * (1 + .29 * pullback);
    wideEye.set(Math.sin(orbit) * distance, 4.5 + 1.2 * pullback, Math.cos(orbit) * distance);
    wideAim.set(0, -.25 - 1.24 * pullback, 0);
    let wideFov = 39;
    if (!params.record && !recording) {
      // Fit the star and the nearest edge of the clock dial within the visible canvas.
      const height = Math.max(1, viewport.clientHeight);
      const tilt = Math.atan2(wideEye.y - wideAim.y, distance);
      const sine = Math.sin(tilt), cosine = Math.cos(tilt);
      const starDelta = star.position.y - wideEye.y;
      const starHeight = starDelta * cosine + distance * sine + .52;
      const starDepth = distance * cosine - starDelta * sine;
      const groundDelta = treeBottom - .3 - wideEye.y;
      const groundHeight = groundDelta * cosine + (distance - 4.25) * sine;
      const groundDepth = (distance - 4.25) * cosine - groundDelta * sine;
      const topLimit = Math.max(.01, 1 - 200 / height);
      const bottomLimit = Math.max(.01, 1 - 32 / height);
      const tangent = Math.max(Math.tan(degToRad(wideFov / 2)),
        starHeight / (starDepth * topLimit), -groundHeight / (groundDepth * bottomLimit));
      wideFov = radToDeg(2 * Math.atan(tangent));
    }
    const rideFov = radToDeg(2 * Math.atan(.60 / camera.aspect));
    camera.fov = lerp(lerp(55, rideFov, closeup), wideFov, wideMix);
    camera.filmOffset = -.24 * camera.getFilmWidth() * closeup * (1 - wideMix);
    camera.updateProjectionMatrix();
    camera.position.copy(rideEye).lerp(wideEye, wideMix);
    aim.lerp(star.position, ascent).lerp(wideAim, wideMix);
    camera.lookAt(aim);
    camera.rotateZ(degToRad(-8) * smoothstep(s, 0, .07) * (1 - smoothstep(s, .93, 1)) * (1 - wideMix));
    camera.updateMatrixWorld();

    const shrink = smoothstep(time, 26.75, 27.68);
    const reveal = smoothstep(time, 24.77, 25.39) * (1 - shrink);
    // Clear the crown as the camera rises, ahead of the photograph's own entrance.
    const heroIsolation = fade(time, 24, 24.45, 27.5, 28.05);
    const charge = smoothstep(time, 24, 24.74);
    const starSize = time < 26.75
      ? smoothstep(time, 7.5, 7.88) * (1 + .70 * charge) * (1 - smoothstep(time, 24.75, 24.97))
      : smoothstep(time, 27.22, 27.95);
    star.visible = starSize > .002;
    star.scale.setScalar(starSize);
    star.quaternion.copy(camera.quaternion);
    bloomPass.threshold = lerp(.88, .96, closeup);
    bloomPass.strength = lerp(.47, .30, closeup) + fade(time, 24.20, 24.76, 24.99, 25.38) * .32;
    atmosphere(time);
    clock.update(time, closeup, heroIsolation);
    calendar.update({ time, progress, closeup, reveal, heroIsolation, threshold: bloomPass.threshold, camera });
    burst(time - 24.74);
    const index = clamp(Math.floor(progress * 12 + 1e-7), 0, 11);
    const month = calendar.months[index];
    const roll = index === 0 ? 1 : smoothstep(time, monthTimes[index], monthTimes[index] + .24);
    projected.copy(star.position).project(camera);
    captions.update({
      titleOpacity: fade(time, .05, .50, 1.30, 1.66),
      greetingOpacity: smoothstep(time, 28.32, 28.95),
      reveal, heroIsolation, dateOpacity: fade(time, 25.36, 25.68, 26.65, 26.96),
      heroX: lerp(.5, clamp(.5 + projected.x * .5, .12, .88), shrink),
      heroY: lerp(.468, clamp(.5 - projected.y * .5, .11, .86), shrink),
      hud: { previous: calendar.months[Math.max(0, index - 1)].label, current: month.label,
        roll, opacity: fade(time, 12.97, 13.38, 24.02, 24.43) },
    });
    controls?.update(time, progress, month);
  });

  message.remove();
  if (interact) timeline.play(0);
  createEmbed({ stage, timeline, onSound: setSound, onDissolve: () => controls?.cancel() });
  stage.start();
}

run().catch(error => {
  const message = document.querySelector('.time-helix .stage-message') ?? document.body.appendChild(document.createElement('p'));
  message.textContent = error.message;
  console.error(error);
});
