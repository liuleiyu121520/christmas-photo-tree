import { ACESFilmicToneMapping, Group, MathUtils, Raycaster, Scene, Vector2, Vector3 } from 'three';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { loadMusic, playChime } from '../../engine/audio.js';
import { loadPhotos } from '../../engine/loadPhotos.js';
import { readParams } from '../../engine/params.js';
import { createStage } from '../../engine/stage.js';
import { createSceneTimeline } from '../../engine/timeline.js';
import { cameraTurn, createCameraPath, ease, filmDuration as duration, flight, glideRange, greetingReturn, orbit, orbitResumeIntegral, power2, treeTime } from './camera.js';
import { createCrystalStar } from './crystalStar.js';
import { createDustTree } from './dustTree.js';
import { createFireflies } from './fireflies.js';
import { createMeteors } from './meteors.js';
import { createOrnaments } from './ornaments.js';
import { createOverlay } from './overlay.js';
import { preparePhotoAudio } from './photoAudio.js';
import { createPhotoJourney, photoSpiralTurns } from './photoJourney.js';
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
  const intervals = beats.slice(1).map((beat, i) => beat - beats[i]).sort((a, b) => a - b);
  const typicalBeat = intervals[intervals.length >> 1] || .6;
  const bpm = player?.bpm ?? Math.round(60 / typicalBeat);
  return { player, landing, bpm, rhythmAt: createRhythm(musicEntry, landing, beats, player?.duration) };
}

function createInteraction(canvas, onPick, onSwipe) {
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
    const point = pointers.get(event.pointerId);
    if (!point) return;
    pointers.delete(event.pointerId);
    if (pointers.size || event.timeStamp - previousMove > 120) speed = 0;
    if (!pointers.size && moved && !locked) releasedAt = event.timeStamp / 1000;
    if (event.type !== 'pointerup' || pointers.size) return;
    if (!moved) onPick(event);
    else if (locked && event.pointerType === 'touch') {
      const dx = event.clientX - point.startX;
      if (Math.abs(dx) > 36 && Math.abs(dx) > 1.4 * Math.abs(event.clientY - point.startY)) onSwipe(dx < 0 ? 1 : -1);
    }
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

const photoNumber = photo => String(photo.id + 1).padStart(3, '0');

function terminalEvents(landing, dust, journey, photos, nearby) {
  return [
    { time: .8, text: 'chime(1) · crystal OK' },
    { time: 1.6, text: 'chime(2) · crystal OK' },
    { time: musicEntry, text: 'audio.play(bgm) ... OK' },
    ...dust.layerEvents.filter(entry => [3, 6, 10].includes(entry.layer) && entry.count).map(entry => ({
      time: entry.time, text: `dustTree.layer(${entry.layer}/10) · ${entry.count} pts`,
    })),
    { time: landing, text: 'star.land() · bloom ↑', burst: true },
    { time: 9.5, text: 'wind.curl() · gathering' },
    { time: 10, text: `photos.stream(120) · bank=${photos.length}`, burst: true },
    { time: 12.5, text: `photos.spiral() · ${photoSpiralTurns} turns` },
    { time: 14.5, text: 'star.bloom()', burst: true },
    { time: 15.8, text: 'photos.snowfall(120)' },
    ...journey.hangEvents.filter((entry, index) => index % 12 === 0).map(({ time, item }) => ({
      time, text: `hang(#${photoNumber(item.photo)}) → branch[${item.layer}] ✓`,
    })),
    ...journey.captureEvents.filter(({ item }) => item.id % 7 === 0 || item.id === 31).map(({ time, item }) => ({
      time, text: `memory.capture(#${photoNumber(item.photo)}) → orb[${String(item.id + 1).padStart(2, '0')}] ✓`,
    })),
    { time: 21.2, text: 'memory.wave() · branches ↑' },
    { time: 22.5, text: 'camera.focus(hero) · dof ↑' },
    { time: 23.5, text: 'memory.reveal(hero) ... OK' },
    { time: 24.3, text: `camera.rackFocus(orb[01] → polaroid[#${photoNumber(nearby.photo)}])` },
    { time: 26, text: 'camera.glide(ribbon)', burst: true },
    { time: 28, text: 'camera.rise() · gain=1.0' },
    { time: greetingReturn, text: 'greeting.restore() ... OK' },
    { time: 29, text: 'camera.orbit() · 5°/s' },
  ];
}

function chooseTour(ornaments, journey, landing) {
  const hero = ornaments.hero;
  const heroCenter = new Vector3().fromArray(hero.center);
  const bearing = -.35 + MathUtils.degToRad(55 + 4 * orbit(13, 8)) + .067 * orbit(treeTime(24.55), landing);
  const forward = new Vector3(Math.sin(bearing), 0, Math.cos(bearing));
  const side = new Vector3(forward.z, 0, -forward.x);
  const metrics = journey.items.map(item => {
    const center = new Vector3().fromArray(item.center);
    const normal = new Vector3(center.x, 0, center.z).normalize();
    const separation = center.clone().sub(heroCenter);
    return { item, center, front: normal.dot(forward), distance: separation.length(),
      horizontal: Math.abs(separation.dot(side)), vertical: Math.abs(separation.y) };
  });
  const near = metrics.filter(card => card.front > .46 && card.horizontal < .58 && card.vertical < .55);
  near.sort((a, b) => a.distance - b.distance);
  const nearby = (near[0] ?? metrics.sort((a, b) => a.distance + (1 - a.front) * .8 - b.distance - (1 - b.front) * .8)[0]).item;
  const top = metrics.filter(card => card.center.y > 6.4 && card.front > .2);
  top.sort((a, b) => b.center.y + .36 * b.front - a.center.y - .36 * a.front);
  return [hero, nearby, (top[0] ?? metrics.sort((a, b) => b.center.y - a.center.y)[0]).item];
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
  const [assets, { player, landing, bpm, rhythmAt }] = await Promise.all([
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
  const journey = createPhotoJourney(scene, { ...assets, seed: params.seed, ornaments, tree, landing });
  const dust = createDustTree(tree, reflections, {
    ...assets, photos: assets.photos.slice(0, 240), seed: params.seed, compact, hero: ornaments.hero, landing,
  });
  const ribbon = createRibbon(tree, reflections);
  const star = createCrystalStar(scene);
  const [hero, nearby, top] = chooseTour(ornaments, journey, landing);
  const [, , , , photoAudio] = await Promise.all([
    ornaments.ready, journey.ready, journey.preparePhoto(nearby), journey.preparePhoto(top),
    preparePhotoAudio(player, ornaments.items, params.seed, journey.hangEvents),
  ]);
  overlay.setTerminalEvents(terminalEvents(landing, dust, journey, assets.photos, nearby));
  const cameraPath = createCameraPath(camera, portrait);
  const timeline = createSceneTimeline({ duration });
  const spot = new Vector3();
  const firstEye = new Vector3(), secondEye = new Vector3(), pickCenter = new Vector3();
  const ray = new Raycaster();
  const cursor = new Vector2();
  const shotView = { center: new Vector3(), size: 0, amount: 0, featured: null, secondary: null, depth: 1 };
  const shotFirst = { center: new Vector3() }, shotSecond = { center: new Vector3() };
  const shot = { amount: 0, first: shotFirst, second: null, hero, top };
  const ribbonGlide = { amount: 0, progress: 0, direction: 1 };
  const automaticGlide = glideRange(nearby, top);
  let clickShot;
  const interaction = interactive ? createInteraction(canvas, event => {
    const bounds = canvas.getBoundingClientRect();
    cursor.set(2 * (event.clientX - bounds.left) / bounds.width - 1, 1 - 2 * (event.clientY - bounds.top) / bounds.height);
    ray.setFromCamera(cursor, camera);
    const hits = [journey.pick(ray), ornaments.pick(ray)].filter(Boolean);
    hits.sort((a, b) => pickCenter.fromArray(a.center).applyMatrix4(tree.matrixWorld).distanceToSquared(camera.position)
      - pickCenter.fromArray(b.center).applyMatrix4(tree.matrixWorld).distanceToSquared(camera.position));
    const item = hits[0];
    if (item && !captureSession) void visitPhoto(item);
    else if (clickShot) leavePhoto();
    else if (!sound && shotView.amount < .1) {
      void restart();
    }
  }, switchPhoto) : null;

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
      if (sound) photoAudio?.play(timeline.time());
      if (previous.resumeMusic) void player.play().catch(error => { status.textContent = error.message; });
    }
  }

  async function visitPhoto(item) {
    const previous = clickShot;
    if (previous?.item === item || previous?.leaving !== undefined) return;
    if (previous && (previous.start === undefined || performance.now() / 1000 - previous.start < previous.length)) return;
    const time = timeline.time();
    const resume = previous ? previous.resume : !timeline.paused() && time < duration;
    const count = previous ? previous.count + 1 : 0;
    const glide = count > 0 && count % 2 === 0 ? glideRange(previous.item, item) : null;
    const visit = {
      item, from: previous?.item, resume, resumeMusic: resume && sound && time >= musicEntry,
      count, glide, length: previous ? glide ? .60 : .50 : 1.05,
    };
    clickShot = visit;
    if (!previous && resume) {
      timeline.pause();
      photoAudio?.pause();
    }
    if (!previous && visit.resumeMusic) player.pause();
    try {
      if (item.kind === 'polaroid') await journey.preparePhoto(item);
      else await ornaments.preparePhoto(item);
      if (clickShot === visit) visit.start = performance.now() / 1000;
    } catch (error) {
      if (clickShot === visit) {
        closePhotoVisit(true);
        status.textContent = error.message;
      }
    }
  }

  function leavePhoto() {
    if (!clickShot || clickShot.leaving !== undefined) return;
    if (clickShot.start === undefined) closePhotoVisit(true);
    else clickShot.leaving = performance.now() / 1000;
  }

  const gallery = [...ornaments.items, ...journey.items].sort((a, b) => {
    const angle = c => Math.atan2(c[0], c[2]);
    return angle(a.center) - angle(b.center);
  });
  function switchPhoto(direction) {
    if (!clickShot) return;
    const available = gallery.filter(item => (item.hangAt ?? item.captureAt) <= timeline.time());
    if (available.length < 2) return;
    const index = available.indexOf(clickShot.item);
    void visitPhoto(available[(index + direction + available.length) % available.length]);
  }
  if (interactive) window.addEventListener('keydown', event => {
    if (!clickShot || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') leavePhoto();
    else if (event.key === 'ArrowLeft') switchPhoto(-1);
    else if (event.key === 'ArrowRight') switchPhoto(1);
    else return;
    event.preventDefault();
  });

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
    if (!interactive) {
      timeline.pause();
      photoAudio?.pause();
    }
    try {
      if (afterFrame) {
        // The stage composites the final frame after this callback returns.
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
      photoAudio?.pause();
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
        photoAudio?.play(0);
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
        photoAudio?.play(0);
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
  const telemetry = { points: dust.count, photos: assets.photos.length, bpm, beat: 0, yaw: 0, pitch: 0 };
  if (params.debug) {
    meter = document.createElement('output');
    meter.className = 'stage-debug';
    meter.textContent = `测量中 · ${dust.count.toLocaleString('zh-CN')} 颗星尘`;
    viewport.append(meter);
  }
  function subjectPose(subject, item, time) {
    subject.item = item;
    if (item.kind === 'polaroid') journey.pose(item, time, subject.center);
    else subject.center.fromArray(item.center);
    subject.facing = Math.atan2(item.center[0], item.center[2]) + tree.rotation.y;
    subject.center.applyMatrix4(tree.matrixWorld);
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

    if (clickShot?.leaving !== undefined && now - clickShot.leaving >= .95) closePhotoVisit(true);
    const manual = Boolean(clickShot);
    const visitTime = now - (clickShot?.start ?? now);
    const opening = manual ? (clickShot.from ? 1 : power2(visitTime / clickShot.length)) : ease((time - 22.5) / .94);
    const closing = manual ? ease((now - (clickShot.leaving ?? now)) / .95) : ease((time - 28) / 1.24);
    const amount = opening * (1 - closing);
    let first = hero, second, transition = 0, glide = null;
    if (manual) {
      first = clickShot.from ?? clickShot.item;
      if (clickShot.from && visitTime < clickShot.length) {
        second = clickShot.item;
        glide = clickShot.glide;
        transition = ease(visitTime / clickShot.length);
      } else first = clickShot.item;
    } else if (time >= 26 && time < 26.6) {
      first = nearby;
      second = top;
      glide = automaticGlide;
      transition = ease((time - 26) / .6);
    } else if (time >= 26.6) first = top;
    else if (time >= 24.8) first = nearby;
    else if (time >= 24.3) {
      second = nearby;
      transition = ease((time - 24.3) / .5);
    }
    interaction?.lock(manual || amount > .03);
    interaction?.update(dt, now, liveTime);

    tree.rotation.y = reflections.rotation.y = -.067 * orbit(treeTime(liveTime), landing);
    tree.updateWorldMatrix(true, false);
    if (amount > 0) {
      subjectPose(shotFirst, first, liveTime);
      if (second) subjectPose(shotSecond, second, liveTime);
      const heroBearing = -.35 + MathUtils.degToRad(55 + 4 * orbit(13, 8));
      for (const subject of [shotFirst, second ? shotSecond : null]) {
        if (subject?.item !== nearby || manual) continue;
        const delta = subject.facing - heroBearing;
        subject.facing = heroBearing + .24 * MathUtils.clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -.35, .35) - .10;
      }
    }
    shot.second = second ? shotSecond : null;
    shot.amount = amount;
    shot.transition = transition;
    shot.glide = glide;
    shot.ribbonRotation = tree.rotation.y;
    shot.holdTime = manual ? visitTime : time;
    flight(time, landing, spot);
    cameraPath(liveTime, landing, spot, interaction?.angle ?? 0, interaction?.zoom ?? 1, shot);
    let focus = null, focusDepth = 1;
    if (amount > 0) {
      const firstDepth = -firstEye.copy(shotFirst.center).applyMatrix4(camera.matrixWorldInverse).z;
      const secondDepth = second ? -secondEye.copy(shotSecond.center).applyMatrix4(camera.matrixWorldInverse).z : firstDepth;
      const rack = second ? ease((transition - .025) / .80) : 0;
      focusDepth = MathUtils.lerp(firstDepth, secondDepth, rack);
      shotView.center.copy(shotFirst.center);
      if (second) shotView.center.lerp(shotSecond.center, rack);
      shotView.size = MathUtils.lerp(first.size, (second ?? first).size, rack);
      shotView.amount = amount;
      shotView.depth = focusDepth;
      shotView.depthBand = second && !glide ? Math.abs(firstDepth - secondDepth) : 0;
      shotView.featured = first;
      shotView.secondary = second;
      shotView.blend = rack;
      focus = shotView;
    } else shotView.amount = 0;
    const elevated = ease((camera.matrixWorld.elements[9] - .10) / .40) * (1 - amount);
    const portraitSpiral = portrait ? ease((liveTime - 11.15) / .95) * (1 - ease((liveTime - 13.15) / 1.0)) : 0;
    const rhythm = rhythmAt(liveTime);
    world.update(liveTime, camera, canvas.height, amount, rhythm);
    meteors.update(liveTime, camera, canvas.height, amount);
    dust.update(liveTime, landing, canvas.height, camera, focus, rhythm.glint,
      (1 - (portrait ? .28 : .07) * elevated) * (1 - .13 * portraitSpiral));
    const fireflyTime = liveTime - 7 * ease((liveTime - 9.5) / 11.5);
    fireflies.update(fireflyTime, landing, canvas.height, amount, focusDepth);
    ribbonGlide.amount = glide ? Math.sin(Math.PI * transition) : 0;
    ribbonGlide.direction = glide && glide[1] < glide[0] ? -1 : 1;
    ribbonGlide.progress = glide
      ? MathUtils.clamp(MathUtils.lerp(glide[0], glide[1], transition) + .052 * ribbonGlide.direction, 0, 1)
      : 0;
    ribbon.update(liveTime, landing, camera.aspect, amount, focusDepth, ribbonGlide);
    const impact = star.update(liveTime, landing, camera, spot, portrait);
    const portraitWide = portrait ? .25 * ease((liveTime - 9.5) / 3) * (1 - amount) : 0;
    bloomPass.strength = .72 * (1 - .70 * amount) * (1 - (portrait ? .53 : .12) * elevated)
      * (1 - portraitWide) * (1 - .22 * portraitSpiral) + .18 * impact;
    const memoryWave = elapsedAfterEnd >= 12 ? elapsedAfterEnd % 12 : time >= 21.2 && time < 23.3 ? time - 21.2 : -1;
    const orb = first.kind === 'orb' ? first : second?.kind === 'orb' ? second : null;
    const featuredAmount = orb === first ? 1 - (focus?.blend ?? 0) : (focus?.blend ?? 0);
    ornaments.update(liveTime, amount > 0 ? orb ?? first : null, amount, !manual, focusDepth, memoryWave, { featuredAmount });
    journey.update(liveTime, camera, canvas.height, focus, memoryWave);
    telemetry.beat = rhythm.beat;
    telemetry.yaw = (MathUtils.radToDeg(Math.atan2(camera.position.x, camera.position.z)) + 360) % 360;
    telemetry.pitch = MathUtils.radToDeg(Math.asin(MathUtils.clamp(camera.matrixWorld.elements[9], -1, 1)));
    const signature = manual ? 0 : ease((time - 23.05) / .4) * (1 - ease((time - 24.12) / .40));
    overlay.update(time, manual ? amount : 0, liveTime, telemetry, { closeAmount: amount, signature });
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
