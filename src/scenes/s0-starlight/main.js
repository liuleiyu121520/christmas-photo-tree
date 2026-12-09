import { ACESFilmicToneMapping, Group, MathUtils, Raycaster, Scene, Vector2, Vector3 } from 'three';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { loadMusic, playChime } from '../../engine/audio.js';
import { loadPhotos } from '../../engine/loadPhotos.js';
import { readParams } from '../../engine/params.js';
import { createStage } from '../../engine/stage.js';
import { createSceneTimeline } from '../../engine/timeline.js';
import { showPhoto } from '../../engine/ui.js';
import { cameraTurn, createCameraPath, filmDuration as duration, flight, orbit, orbitResumeIntegral, power2, treeTime } from './camera.js';
import { createCrystalStar } from './crystalStar.js';
import { createDustTree } from './dustTree.js';
import { createFireflies } from './fireflies.js';
import { createMeteors } from './meteors.js';
import { createOrnaments } from './ornaments.js';
import { createOverlay } from './overlay.js';
import { startSceneRecording } from './recording.js';
import { createRibbon } from './ribbon.js';
import { createRhythm } from './rhythm.js';
import { createWorld } from './world.js';
import './style.css';

const musicEntry = 2.1;
const targetLanding = 7.6;
const params = readParams();
const portrait = new URLSearchParams(location.search).get('ratio') === '9:16';
const ratio = portrait ? '9:16' : '16:9';
const interactive = !params.record && params.t === null;

async function prepareMusic() {
  const player = window.AudioContext || window.webkitAudioContext ? await loadMusic() : null;
  const beats = player && !player.synthesized ? await player.getBeatTimes().catch(() => []) : [];
  let landing = targetLanding;
  if (beats.length) {
    const nearest = beats.map(beat => beat + musicEntry).sort((a, b) => Math.abs(a - targetLanding) - Math.abs(b - targetLanding))[0];
    if (Math.abs(nearest - targetLanding) <= .30) landing = nearest;
  }
  return { player, landing, rhythmAt: createRhythm(musicEntry, landing, beats, player?.duration) };
}

function createInteraction(canvas, onPick) {
  const pointers = new Map();
  let angle = 0, zoom = 1, speed = 0, impulse = 0, zoomTarget = 1;
  let moved = false, previousMove = 0, locked = false;
  let orbitOffset = 0, lastOrbitTime = 0, lastFrame, releasedAt;

  function constrain(value) {
    zoomTarget = MathUtils.clamp(value, .75, 1.25);
  }
  function span() {
    const [a, b] = pointers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    if (pointers.size === 0) {
      moved = false;
      impulse = 0;
      previousMove = event.timeStamp;
    } else {
      moved = true;
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY });
    canvas.setPointerCapture(event.pointerId);
    speed = 0;
  });
  canvas.addEventListener('pointermove', event => {
    const point = pointers.get(event.pointerId);
    if (!point) return;
    const px = event.clientX - point.x;
    const before = pointers.size > 1 ? span() : 0;
    point.x = event.clientX;
    point.y = event.clientY;
    if (locked) {
      if (Math.hypot(point.x - point.startX, point.y - point.startY) > 4) moved = true;
      return;
    }
    if (pointers.size > 1) {
      const distance = span();
      if (before > 0 && distance > 0) constrain(zoomTarget * before / distance);
    } else {
      if (!moved && Math.hypot(point.x - point.startX, point.y - point.startY) > 4) moved = true;
      if (moved) {
        const delta = -px * .006;
        impulse += delta;
        speed = MathUtils.clamp(delta * 1000 / Math.max(12, event.timeStamp - previousMove), -4, 4);
      }
    }
    previousMove = event.timeStamp;
  });
  function release(event) {
    if (!pointers.delete(event.pointerId)) return;
    if (pointers.size || event.timeStamp - previousMove > 120) speed = 0;
    if (!pointers.size && moved && !locked) releasedAt = event.timeStamp / 1000;
    if (!moved && event.type === 'pointerup') onPick(event);
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('lostpointercapture', release);
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    if (locked) return;
    const units = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? canvas.clientHeight : 1;
    constrain(zoomTarget * Math.exp(event.deltaY * units * .0013));
  }, { passive: false });

  return {
    get angle() { return angle + orbitOffset; },
    get zoom() { return zoom; },
    lock(value) {
      if (value && !locked) {
        impulse = speed = 0;
        zoomTarget = zoom;
      }
      locked = value;
    },
    update(dt, now, time) {
      let auto = 1;
      if (pointers.size && !locked) auto = 0;
      else if (releasedAt !== undefined && lastFrame !== undefined && now > lastFrame) {
        const restart = releasedAt + 3;
        auto = (orbitResumeIntegral(now - restart) - orbitResumeIntegral(lastFrame - restart)) / (now - lastFrame);
        if (lastFrame >= restart + 1.5) releasedAt = undefined;
      }
      orbitOffset -= (cameraTurn(time) - cameraTurn(lastOrbitTime)) * (1 - auto);
      lastOrbitTime = time;
      lastFrame = now;
      if (locked) return;
      angle += impulse;
      impulse = 0;
      if (!pointers.size) {
        angle += speed * dt;
        speed *= Math.exp(-5.8 * dt);
      }
      zoom = MathUtils.damp(zoom, zoomTarget, 10, dt);
    },
    reset() {
      angle = speed = impulse = 0;
      zoom = zoomTarget = 1;
      orbitOffset = lastOrbitTime = 0;
      lastFrame = releasedAt = undefined;
    },
  };
}

function button(parent, text, className = '') {
  const control = document.createElement('button');
  control.type = 'button';
  control.textContent = text;
  control.className = className;
  parent.append(control);
  return control;
}

async function run() {
  const stage = createStage({ ratio, background: '#070d1c', bloom: { threshold: .8, radius: .39, strength: .72 } });
  const { scene, camera, renderer, viewport, composer, bloomPass } = stage;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', '星光绘树 · 圣诞样片');
  viewport.classList.add('s0-starlight');
  viewport.classList.toggle('can-orbit', interactive);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const loading = document.createElement('p');
  loading.className = 'stage-message';
  loading.textContent = '正在准备照片…';
  viewport.append(loading);
  const captions = new Scene();
  const overlay = createOverlay(captions, { ...params, portrait });
  const captionPass = new RenderPass(captions, camera);
  captionPass.clear = false;
  composer.insertPass(captionPass, 2);
  const [assets, { player, landing, rhythmAt }] = await Promise.all([
    loadPhotos(), prepareMusic(), overlay.ready,
  ]);
  const tree = new Group();
  const reflections = new Group();
  scene.add(tree, reflections);
  const world = createWorld(scene, { seed: params.seed });
  const meteors = createMeteors(scene, { seed: params.seed });
  const fireflies = createFireflies(scene, { seed: params.seed });
  const compact = navigator.userAgentData?.mobile ?? /Android|iPhone|iPad/.test(navigator.userAgent);
  const ornaments = createOrnaments(tree, { ...assets, seed: params.seed });
  const dust = createDustTree(scene, tree, reflections, {
    ...assets, photos: assets.photos.slice(0, 240), seed: params.seed, compact, hero: ornaments.hero,
  });
  const ribbon = createRibbon(tree, reflections);
  const star = createCrystalStar(scene);
  await ornaments.ready;
  const cameraPath = createCameraPath(camera, portrait);
  const timeline = createSceneTimeline({ duration });
  const spot = new Vector3();
  const focalEye = new Vector3();
  const ray = new Raycaster();
  const cursor = new Vector2();
  const shotView = { center: new Vector3(), size: 0, amount: 0, automatic: true, holdTime: 0 };
  let clickShot, shownItem;
  const interaction = interactive ? createInteraction(canvas, event => {
    const bounds = canvas.getBoundingClientRect();
    cursor.set(2 * (event.clientX - bounds.left) / bounds.width - 1, 1 - 2 * (event.clientY - bounds.top) / bounds.height);
    ray.setFromCamera(cursor, camera);
    const hitsFeatured = shownItem && shotView.amount > .4
      && ray.ray.distanceSqToPoint(shotView.center) <= (shotView.size * .57) ** 2;
    const item = hitsFeatured ? shownItem : ornaments.pick(ray);
    if (item && (hitsFeatured || item === clickShot?.item)) {
      // Open after the pointer click has completed so native light-dismiss leaves the dialog open.
      requestAnimationFrame(() => showPhoto(item.photo, viewport));
    } else if (item && !clickShot && !captureSession) {
      void visitPhoto(item);
    } else if (!item && !sound && !clickShot && shotView.amount < .1) {
      void restart();
    }
  }) : null;

  let sound = false, captureSession, captureStart, played = 0, endedAt, arming = false, captureClosing = false;
  const audioCues = [
    [.8, playChime],
    [1.6, playChime],
    [musicEntry, () => player.play(0)],
  ];
  const controls = document.createElement('div');
  controls.className = 'stage-controls';
  const status = document.createElement('p');
  status.className = 'stage-status';
  status.setAttribute('role', 'status');
  let recordButton;
  if (params.t === null) {
    viewport.append(controls, status);
    recordButton = button(controls, '录制视频');
    recordButton.addEventListener('click', () => captureSession ? finishRecording() : restart({ capture: true }));
  }

  function closePhotoVisit(resume) {
    const previous = clickShot;
    clickShot = undefined;
    if (resume && previous?.resume) {
      timeline.play();
      if (previous.resumeMusic) void player.play().catch(error => { status.textContent = error.message; });
    }
  }

  async function visitPhoto(item) {
    const time = timeline.time();
    const resume = !timeline.paused() && time < duration;
    const visit = { item, resume, resumeMusic: resume && sound && time >= musicEntry };
    clickShot = visit;
    if (resume) timeline.pause();
    if (visit.resumeMusic) player.pause();
    try {
      await ornaments.preparePhoto(item);
      if (clickShot === visit) visit.start = performance.now() / 1000;
    } catch (error) {
      if (clickShot === visit) {
        closePhotoVisit(true);
        status.textContent = error.message;
      }
    }
  }

  function clearRecording() {
    captureSession = undefined;
    recordButton.textContent = '录制视频';
    controls.classList.remove('s0-recording');
  }

  async function finishRecording(afterFrame = false) {
    const session = captureSession;
    if (!session || captureClosing) return;
    captureClosing = true;
    if (!interactive || timeline.time() >= duration) player?.pause();
    if (!interactive) timeline.pause();
    try {
      if (afterFrame) {
        // The stage composites the 22s frame after this callback returns.
        session.requestFrame();
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
      await session.stop();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      if (captureSession === session) clearRecording();
      captureClosing = false;
      if (interactive && timeline.time() < duration) timeline.play();
    }
  }

  async function restart({ capture = false } = {}) {
    if (arming || captureSession || captureClosing) return;
    arming = true;
    status.textContent = '';
    closePhotoVisit(false);
    try {
      await player?.context.resume();
      player?.pause();
      sound = Boolean(player);
      played = 0;
      endedAt = undefined;
      interaction?.reset();
      if (capture) {
        timeline.pause(0);
        // Make the first captured canvas frame the still cover at time zero.
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const session = startSceneRecording(canvas, player?.audioNode);
        captureSession = session;
        captureStart = performance.now() / 1000;
        void session.finished.catch(error => {
          if (captureSession === session) {
            clearRecording();
            status.textContent = error.message;
            if (interactive) timeline.play();
          }
        });
        recordButton.textContent = '结束录制';
        controls.classList.add('s0-recording');
      } else {
        timeline.play(0);
      }
    } catch (error) {
      if (capture && !captureSession) timeline.play();
      status.textContent = error.message;
    } finally {
      arming = false;
    }
  }

  if (interactive) {
    const replay = button(controls, '重播', 's0-replay');
    replay.addEventListener('click', () => restart());
  }
  if (params.record && params.t === null) canvas.addEventListener('click', () => {
    if (!sound && !viewport.querySelector('dialog')) void restart();
  });

  let meter, count = 0, from;
  if (params.debug) {
    meter = document.createElement('output');
    meter.className = 'stage-debug';
    meter.textContent = `测量中 · ${dust.count.toLocaleString('zh-CN')} 颗星尘`;
    viewport.append(meter);
  }
  stage.onFrame((dt, now) => {
    // A slow frame may skip a visual sample, but should never lengthen the recording.
    if (captureSession && !captureClosing) timeline.time(MathUtils.clamp(now - captureStart, 0, duration));
    const time = timeline.time();
    if (time < duration || captureSession) endedAt = undefined;
    else if (interactive) endedAt ??= now;
    const elapsedAfterEnd = endedAt === undefined ? 0 : now - endedAt;
    const liveTime = time + elapsedAfterEnd;
    if (sound) {
      while (played < audioCues.length && time >= audioCues[played][0]) {
        void audioCues[played++][1]().catch(error => { status.textContent = error.message; });
      }
      if (time >= duration) player.pause();
    }

    const visitTime = now - (clickShot?.start ?? now);
    if (clickShot?.start !== undefined && visitTime >= 6.1) closePhotoVisit(true);
    const manual = Boolean(clickShot);
    const amount = manual
      ? power2(visitTime / 1.8) * (1 - power2((visitTime - 4.3) / 1.8))
      : power2((time - 13) / 3.5) * (1 - power2((time - 18) / 3));
    shownItem = amount > 0 ? (manual ? clickShot.item : ornaments.hero) : null;
    shotView.amount = amount;
    shotView.automatic = !manual;
    shotView.holdTime = manual ? Math.max(0, visitTime - 1.8) : Math.max(0, time - 16.5);
    interaction?.lock(manual || amount > .03);
    interaction?.update(dt, now, liveTime);

    tree.rotation.y = reflections.rotation.y = -.067 * orbit(treeTime(liveTime), landing);
    tree.updateWorldMatrix(true, false);
    if (shownItem) {
      shotView.center.fromArray(shownItem.center).applyMatrix4(tree.matrixWorld);
      shotView.size = shownItem.size;
    }
    const focus = shownItem ? shotView : null;
    flight(time, landing, spot);
    cameraPath(liveTime, landing, spot, interaction?.angle ?? 0, interaction?.zoom ?? 1, focus);
    const rhythm = rhythmAt(liveTime);
    world.update(liveTime, camera, canvas.height, amount, rhythm);
    meteors.update(liveTime, camera, canvas.height, amount);
    dust.update(liveTime, landing, canvas.height, camera, spot, focus, rhythm.glint);
    const focusDepth = focus ? -focalEye.copy(focus.center).applyMatrix4(camera.matrixWorldInverse).z : 1;
    fireflies.update(liveTime, landing, canvas.height, amount, focusDepth);
    ribbon.update(liveTime, landing, camera.aspect, amount, focusDepth);
    const impact = star.update(liveTime, landing, camera, spot, portrait);
    bloomPass.strength = .72 * (1 - .70 * amount) + .18 * impact;
    const memoryWave = elapsedAfterEnd >= 12 ? elapsedAfterEnd % 12 : -1;
    ornaments.update(liveTime, shownItem, amount, !manual, focusDepth, memoryWave);
    overlay.update(time, manual ? amount : 0, liveTime);
    if (time >= duration && captureSession) void finishRecording(true);

    if (meter) {
      from ??= now;
      count++;
      if (now - from >= 1) {
        meter.textContent = `${Math.round((count - 1) / (now - from))} FPS · ${dust.count.toLocaleString('zh-CN')} 颗星尘`;
        count = 1;
        from = now;
      }
    }
  });

  loading.remove();
  if (params.t === null) timeline.play(0);
  stage.start();
}

run().catch(error => {
  const message = document.querySelector('.stage-message') ?? document.body.appendChild(document.createElement('p'));
  message.textContent = error.message;
  console.error(error);
});
