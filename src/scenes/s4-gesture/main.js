import { CanvasTexture, SRGBColorSpace, TextureLoader, Vector3 } from 'three';
import { loadMusic } from '../../engine/audio.js';
import { loadPhotos } from '../../engine/loadPhotos.js';
import { assetUrl, readParams } from '../../engine/params.js';
import { PhotoField } from '../../engine/PhotoField.js';
import { startRecording, stopRecording } from '../../engine/recorder.js';
import { createEmbed, isEmbedded } from '../../engine/embed.js';
import { createStage } from '../../engine/stage.js';
import { createSceneTimeline } from '../../engine/timeline.js';
import { createUI } from '../../engine/ui.js';
import { createGestureControls } from './controls.js';
import { createTreeDust } from './dust.js';
import { count, createMotion, duration } from './motion.js';
import { createDirector } from './director.js';
import { createHands, demoHands } from './hands.js';
import { createMagic } from './magic.js';
import { playSpell } from './sounds.js';
import { createGreeting, screenSprite } from './overlays.js';
import { createScenery } from './scenery.js';
import './style.css';

const params = readParams();
const mix = (a, b, t) => a + (b - a) * t;

async function run() {
  const stage = createStage({ ratio: params.ratio, bloom: { strength: .72, radius: .48, threshold: .87 } });
  const { camera, renderer, scene, viewport, bloomPass } = stage;
  const canvas = renderer.domElement;
  viewport.classList.add('gesture');
  viewport.classList.toggle('gesture-embedded', isEmbedded());
  canvas.setAttribute('aria-label', '手势召唤照片圣诞树');
  const message = document.createElement('p');
  message.className = 'stage-message';
  message.textContent = '正在准备照片…';
  viewport.append(message);

  const [{ photos, textures, manifest }] = await Promise.all([
    loadPhotos(), document.fonts.load('147px "Great Vibes"').catch(() => []),
  ]);
  const field = new PhotoField({ photos, textures, count, size: .22 });
  field.setBillboard(true);
  camera.fov = 36;
  camera.updateProjectionMatrix();
  scene.add(field.mesh, camera);
  const motion = createMotion(params.seed);
  const scenery = createScenery(scene, camera, field, params.seed);
  const dust = createTreeDust(scene, count, params.seed);
  const greeting = createGreeting(camera, params);
  const stars = createHands(scene, camera);
  const magic = createMagic({ scene, camera, field, photos, textures, manifest, seed: params.seed });
  magic.snapshot(null, -1);
  const frame = screenSprite(camera, 22);
  frame.material.color.set('#b2d7ed');
  const enlarged = screenSprite(camera, 23);
  enlarged.material.color.setScalar(.86);
  const atlasTile = document.createElement('canvas');
  atlasTile.width = atlasTile.height = manifest.cell;
  const fallback = new CanvasTexture(atlasTile);
  fallback.colorSpace = SRGBColorSpace;
  const loader = new TextureLoader();
  const world = new Vector3();
  const estimate = new Vector3();

  function positionCamera(spread, scale = 1) {
    const distance = camera.aspect < 1 ? mix(19.6, 16.4, spread) : mix(19.6, 18.6, spread);
    camera.position.set(0, mix(1.62, .42, spread), distance + 4.6 * Math.max(0, scale - 1));
    camera.lookAt(0, mix(.32, 0, spread), 0);
    camera.updateMatrixWorld();
  }

  function closest(x, y, positions) {
    field.mesh.updateWorldMatrix(true, false);
    let index = null, best = Infinity;
    for (let i = 0; i < count; i++) {
      world.fromArray(positions, i * 3).applyMatrix4(field.mesh.matrixWorld).project(camera);
      if (Math.max(Math.abs(world.x), Math.abs(world.y), Math.abs(world.z)) > 1) continue;
      const distance = ((world.x + 1 - 2 * x) * camera.aspect) ** 2 + (1 - world.y - 2 * y) ** 2;
      if (distance >= best) continue;
      best = distance;
      index = i;
    }
    return index;
  }

  function loadMedium(index) {
    return loader.loadAsync(assetUrl(field.cards[index].photo.medium)).then(texture => {
      texture.colorSpace = SRGBColorSpace;
      return texture;
    }).catch(() => null);
  }

  positionCamera(0);
  const tip = demoHands('pinch', 0, 9, camera.aspect)[0][8];
  const scriptIndex = closest(tip.x, tip.y, motion.tree) ?? 0;
  const recordSelected = { index: scriptIndex, texture: await loadMedium(scriptIndex) };
  let selection = null;
  function selectTexture(index) {
    if (selection?.index !== index) {
      selection?.texture?.dispose();
      const current = { index, texture: null };
      selection = current;
      loadMedium(index).then(texture => {
        if (selection === current) current.texture = texture;
        else texture?.dispose();
      });
    }
    return selection;
  }
  function hit({ x, y }) {
    const rect = canvas.getBoundingClientRect();
    return field.raycast(rect.left + x * rect.width, rect.top + y * rect.height, camera, canvas);
  }
  const now = () => performance.now() / 1000;
  const newDirector = () => createDirector({
    aspect: () => camera.aspect, origin: now(),
    pick: (point, exact) => exact ? hit(point) : closest(point.x, point.y, field.positions),
    takePhoto: serial => magic.snapshot(controls?.video, serial),
  });
  let director = newDirector();

  let tileIndex = null, lastIndex = null, lastDim = 1;
  let capturing = false, capturePending = false, player, musicRequest, finishRecording;
  let monitor = null, shellSound = false;
  // The recorder gets the full mix even when the shell's speaker is muted.
  function routeAudioForCapture() {
    if (!isEmbedded()) return;
    monitor = player.context.createGain();
    monitor.gain.value = Number(shellSound);
    player.audioNode.disconnect(player.context.destination);
    player.audioNode.connect(monitor).connect(player.context.destination);
    player.setVolume(.65);
  }
  function finishCaptureAudio() {
    player?.pause();
    if (monitor) {
      player.audioNode.disconnect(monitor);
      monitor.disconnect();
      monitor = null;
      player.setVolume(shellSound ? .65 : 0);
      player.audioNode.connect(player.context.destination);
    }
    if (shellSound || musicRequest) void player?.play(director.sample(now()).time).catch(() => {});
  }
  const scriptedPage = params.record || params.t !== null;
  const timeline = createSceneTimeline({ duration });
  function unlock() {
    if (isEmbedded()) return;
    musicRequest ??= loadMusic().then(async loaded => {
      player = loaded;
      await player.play();
    }).catch(() => { musicRequest = null; });
  }
  if (params.record && params.t === null) {
    const startMusic = () => {
      musicRequest ??= loadMusic().then(async loaded => {
        player = loaded;
        await player.play(timeline.time());
      }).catch(() => { musicRequest = null; });
    };
    window.addEventListener('pointerdown', startMusic, { once: true });
    window.addEventListener('keydown', startMusic, { once: true });
  }
  const controls = scriptedPage ? null : createGestureControls({
    stage, unlock,
    onAction: (id, point, phase, value) => director.action(id, point, phase, value, now()),
    onPointer: point => director.rotate(point.x, now()), onCamera: sample => director.camera(sample),
    isPhoto: p => hit(p) !== null,
  });
  // ?live=1：把 WebGL 画面和右下角摄像头小窗合成到一块 2D 画布里录制。
  let liveCanvas;
  if (params.live) {
    liveCanvas = document.createElement('canvas');
    const liveContext = liveCanvas.getContext('2d');
    const render = stage.composer.render.bind(stage.composer);
    stage.composer.render = (...args) => {
      render(...args);
      if (!capturing) return;
      if (liveCanvas.width !== canvas.width || liveCanvas.height !== canvas.height) {
        liveCanvas.width = canvas.width;
        liveCanvas.height = canvas.height;
      }
      liveContext.drawImage(canvas, 0, 0);
      const parts = controls?.previewParts();
      if (!parts) return;
      const view = viewport.getBoundingClientRect();
      const box = parts.element.getBoundingClientRect();
      const k = canvas.width / view.width;
      const x = (box.left - view.left) * k, y = (box.top - view.top) * k;
      const w = box.width * k, h = box.height * k;
      const { videoWidth: vw, videoHeight: vh } = parts.video;
      const cover = Math.max(w / vw, h / vh);
      liveContext.save();
      liveContext.beginPath();
      liveContext.roundRect(x, y, w, h, 14 * k);
      liveContext.clip();
      // 小窗里的画面是镜像显示的，这里保持一致。
      liveContext.translate(x + w / 2, y + h / 2);
      liveContext.scale(-1, 1);
      liveContext.drawImage(parts.video, -vw * cover / 2, -vh * cover / 2, vw * cover, vh * cover);
      liveContext.scale(-1, 1);
      liveContext.drawImage(parts.overlay, -w / 2, -h / 2, w, h);
      liveContext.restore();
      liveContext.strokeStyle = 'rgba(165, 232, 255, .55)';
      liveContext.lineWidth = 1.5 * k;
      liveContext.beginPath();
      liveContext.roundRect(x, y, w, h, 14 * k);
      liveContext.stroke();
    };
  }
  const ui = createUI({
    stage, count, params,
    onReplay() {
      if (capturePending || capturing) return;
      director = newDirector();
      previousCue = undefined;
      timeline.restart();
      if (player && (shellSound || musicRequest)) void player.play(0).catch(() => {});
    },
    async onRecord(signal) {
      if (capturePending || capturing) return;
      capturePending = true;
      let started = false;
      try {
        player ??= await loadMusic();
        if (signal.aborted) return;
        await player.context.resume();
        if (signal.aborted) return;
        routeAudioForCapture();
        capturing = true; // 让合成画布在录制开始前就有第一帧
        if (liveCanvas) { liveCanvas.width = canvas.width; liveCanvas.height = canvas.height; }
        startRecording({ canvas: liveCanvas ?? canvas, audioNode: player.audioNode });
        started = true;
        previousCue = null;
        capturing = true;
        ui.setRecording(true);
        // ?live=1：录制时保留摄像头真手识别，不切换到脚本演示。
        if (!params.live) controls?.setCapturing(true);
        viewport.classList.add('is-capturing');
        timeline.restart();
        await player.play(0);
        await new Promise(resolve => {
          const finish = () => {
            signal.removeEventListener('abort', finish);
            finishRecording = undefined;
            resolve();
          };
          finishRecording = finish;
          signal.addEventListener('abort', finish, { once: true });
          if (signal.aborted) finish();
        });
      } finally {
        try {
          if (started) await stopRecording();
        } finally {
          capturing = false;
          controls?.setCapturing(false);
          viewport.classList.remove('is-capturing');
          finishCaptureAudio();
          ui.setRecording(false);
          capturePending = false;
        }
      }
    },
  });
  timeline.eventCallback('onComplete', () => {
    if (params.record || capturing) player?.pause();
    if (capturing) finishRecording?.();
  });

  function displayGrab(selected, progress, focus) {
    const index = progress > 0 ? selected?.index ?? null : null;
    const dim = 1 - progress * .6;
    if (index !== lastIndex) {
      if (lastIndex !== null) field.setOpacity(lastIndex, 1);
      if (index !== null) field.setOpacity(index, 0);
      lastIndex = index;
    }
    if (dim !== lastDim) {
      field.setOpacity(dim);
      lastDim = dim;
    }
    if (index === null) {
      frame.place(0, 0, 0, 0, 0);
      enlarged.place(0, 0, 0, 0, 0);
      return;
    }

    let map = selected.texture;
    if (!map) {
      if (tileIndex !== index) {
        const { atlas, row, col } = field.cards[index].photo;
        const size = manifest.cell;
        atlasTile.getContext('2d').drawImage(textures[atlas].image, col * size, row * size, size, size, 0, 0, size, size);
        fallback.needsUpdate = true;
        tileIndex = index;
      }
      map = fallback;
    }
    if (enlarged.material.map !== map) {
      if (!enlarged.material.map) enlarged.material.needsUpdate = true;
      enlarged.material.map = map;
    }
    world.fromArray(motion.positions, index * 3).applyMatrix4(field.mesh.matrixWorld);
    estimate.copy(world).applyMatrix4(camera.matrixWorldInverse);
    world.project(camera);
    const baseHeight = .22 / Math.max(1, -estimate.z) / (2 * Math.tan(camera.fov * Math.PI / 360));
    const aspect = map.image.width / map.image.height;
    const goalWidth = Math.min(.6, .74 * aspect / camera.aspect);
    const width = mix(baseHeight / camera.aspect, goalWidth, progress);
    const height = mix(baseHeight, goalWidth * camera.aspect / aspect, progress);
    const x = mix((world.x + 1) / 2, Math.max(width/2, Math.min(1-width/2, focus.x)), progress);
    const y = mix((1 - world.y) / 2, Math.max(height/2, Math.min(1-height/2, focus.y)), progress);
    const edge = .004 * progress;
    frame.place(x, y, width + edge / camera.aspect, height + edge, progress * .9);
    enlarged.place(x, y, width, height);
  }

  message.remove();
  let previousCue, dynamicLastFrame = true, previousSpread = -1;
  let lastScale, lastRoll, lastYaw;
  stage.onFrame((dt, clock) => {
    const scripted = scriptedPage || (capturing && !params.live);
    const state = scripted ? director.show(timeline.time()) : director.sample(clock);
    const { time, spread, heart, grip, wand, scale, roll, yaw } = state;
    positionCamera(spread, scale);
    field.mesh.rotation.set(0, yaw, roll, 'ZYX');
    field.mesh.scale.setScalar(scale);
    field.mesh.updateWorldMatrix(true, false);

    const dynamic = spread > 0 || heart > 0 || wand.length > 0;
    const moved = dynamic || dynamicLastFrame;
    dynamicLastFrame = dynamic;
    if (moved) motion.layout(state);
    magic.update({ ...state, positions: motion.positions, resolution: canvas.height });
    // Refresh billboards even for the last subpixel of a slow turn. The field's
    // rotation tolerance would otherwise preserve the preceding frame at a pause.
    if (moved || scale !== lastScale || roll !== lastRoll || yaw !== lastYaw) {
      field.setPositions(motion.positions);
    }
    lastScale = scale;
    lastRoll = roll;
    lastYaw = yaw;
    if (spread > 0 || spread !== previousSpread) {
      for (let i = 0; i < count; i++) field.setRotation(i, spread * .36 * Math.sin(motion.phase[i] + time * .67));
    }
    previousSpread = spread;
    const selected = state.selected === 'script' ? recordSelected
      : grip > 0 && state.selected != null ? selectTexture(state.selected) : null;
    displayGrab(selected, grip, state.focus);
    field.update(dt, camera);
    scenery(time, spread, state.pulse, canvas.height, heart);
    dust.update({ positions: motion.positions, moved, transform: field.mesh, time, spread, grip, resolution: canvas.height });
    bloomPass.strength = .66 + spread * .25 + state.pulse * .45;
    stars.update(state.hands, state.id, state.age, time, state.past, state.handOpacity);
    greeting(state.greeting);
    controls?.update(state.id, state.age);

    if (state.cue !== previousCue && state.id && params.t === null && state.age < .8) {
      const id = state.id;
      if (player?.context.state === 'running') playSpell(player.context, player.audioNode, id);
      else if (musicRequest) void musicRequest.then(() => {
        if (player?.context.state === 'running') playSpell(player.context, player.audioNode, id);
      });
    }
    previousCue = state.cue;
  });
  createEmbed({ stage, timeline,
    onSound(on, loaded) {
      player = loaded;
      shellSound = on;
      if (monitor) {
        monitor.gain.value = Number(on);
        player.setVolume(.65);
        return;
      }
      return on ? player.play(director.sample(now()).time) : player.pause();
    },
    onDissolve() { controls?.dispose(); },
  });
  window.addEventListener('pagehide', () => {
    controls?.dispose();
    stars.dispose();
    magic.dispose();
    selection?.texture?.dispose();
    selection = null;
    recordSelected.texture?.dispose();
    fallback.dispose();
    player?.pause();
  }, { once: true });
  stage.start();
}

run().catch(error => {
  const message = document.querySelector('.stage-message') ?? document.body.appendChild(document.createElement('p'));
  message.textContent = error.message;
  console.error(error);
});
