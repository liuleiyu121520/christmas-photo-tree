import { CanvasTexture, SRGBColorSpace, TextureLoader, Vector3 } from 'three';
import { loadMusic } from '../../engine/audio.js';
import { loadPhotos } from '../../engine/loadPhotos.js';
import { assetUrl, readParams } from '../../engine/params.js';
import { PhotoField } from '../../engine/PhotoField.js';
import { startRecording, stopRecording } from '../../engine/recorder.js';
import { createEmbed } from '../../engine/embed.js';
import { createStage } from '../../engine/stage.js';
import { createSceneTimeline } from '../../engine/timeline.js';
import { createUI } from '../../engine/ui.js';
import { createGestureControls } from './controls.js';
import { createTreeDust } from './dust.js';
import { assemble, count, createMotion, duration, explode, gripTime, photoEase, recordFrame, releaseTime } from './motion.js';
import { createGreeting, createSimulatedHand, screenSprite } from './overlays.js';
import { createScenery } from './scenery.js';
import './style.css';

const params = readParams();
const mix = (a, b, t) => a + (b - a) * t;

async function run() {
  const stage = createStage({ ratio: params.ratio, bloom: { strength: .72, radius: .48, threshold: .87 } });
  const { camera, renderer, scene, viewport, bloomPass } = stage;
  const canvas = renderer.domElement;
  viewport.classList.add('gesture');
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
  const fakeHand = createSimulatedHand(camera, viewport);
  const frame = screenSprite(camera, 48);
  frame.material.color.set('#b2d7ed');
  const enlarged = screenSprite(camera, 49);
  enlarged.material.color.setScalar(.86);
  const atlasTile = document.createElement('canvas');
  atlasTile.width = atlasTile.height = manifest.cell;
  const fallback = new CanvasTexture(atlasTile);
  fallback.colorSpace = SRGBColorSpace;
  const loader = new TextureLoader();
  const world = new Vector3();
  const estimate = new Vector3();

  function positionCamera(spread) {
    const distance = camera.aspect < 1 ? mix(19.6, 16.4, spread) : mix(19.6, 18.6, spread);
    camera.position.set(0, mix(1.62, .42, spread), distance);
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
  const scriptIndex = closest(.5, .47, motion.tree) ?? 0;
  const recordSelected = { index: scriptIndex, texture: null };
  let scriptLoad;
  function prepareScriptPhoto() {
    scriptLoad ??= loadMedium(scriptIndex).then(texture => { recordSelected.texture = texture; });
    return scriptLoad;
  }

  let elapsed = 0, yaw = 0, yawTarget = 0, spread = 0, selection = null;
  let transition;
  let tileIndex = null, lastIndex = null, lastDim = 1;
  let lastDrift = -1;
  let capturing = false, capturePending = false, player;
  const scriptedPage = params.record || params.t !== null;
  if (scriptedPage) await prepareScriptPhoto();

  function setLayout(target) {
    const next = Number(target === 'scatter');
    if ((transition?.next ?? spread) === next) return;
    transition = { from: Float32Array.from(motion.positions), spread, next, at: elapsed };
  }

  function release() {
    if (!selection || selection.releaseStarted !== undefined) return;
    selection.releaseStarted = elapsed;
    selection.releaseFrom = photoEase(Math.min(1, (elapsed - selection.at) / gripTime));
  }

  function selectAt({ x, y }, nearest) {
    if (selection && selection.releaseStarted === undefined) return;
    const rect = canvas.getBoundingClientRect();
    const index = nearest ? closest(x, y, field.positions)
      : field.raycast(rect.left + x * rect.width, rect.top + y * rect.height, camera, canvas);
    if (index === null) return;
    selection?.texture?.dispose();
    const current = { index, at: elapsed, texture: null };
    selection = current;
    loadMedium(index).then(texture => {
      if (selection === current) current.texture = texture;
      else texture?.dispose();
    });
  }

  const timeline = createSceneTimeline({ duration });
  const controls = scriptedPage ? null : createGestureControls({
    stage, onLayout: setLayout,
    onRotate: x => { yawTarget = (Math.max(0, Math.min(1, x)) * 2 - 1) * Math.PI / 3; },
    onGrab: selectAt, onRelease: release,
  });
  const ui = createUI({
    stage, count, params,
    async onRecord() {
      if (capturePending || capturing) return;
      capturePending = true;
      ui.recordButton.disabled = true;
      let started = false;
      try {
        await prepareScriptPhoto();
        player ??= await loadMusic();
        await player.context.resume();
        startRecording({ canvas, audioNode: player.audioNode });
        started = true;
        await player.play(0);
        capturing = true;
        selection?.texture?.dispose();
        selection = null;
        controls?.setCapturing(true);
        viewport.classList.add('is-capturing');
        timeline.restart();
      } catch (error) {
        player?.pause();
        if (started) await stopRecording().catch(() => {});
        ui.recordButton.disabled = false;
        throw error;
      } finally {
        capturePending = false;
      }
    },
  });
  timeline.eventCallback('onComplete', () => {
    if (!capturing) return;
    player?.pause();
    stopRecording().catch(error => { ui.status.textContent = error.message; }).finally(() => {
      capturing = false;
      controls?.setCapturing(false);
      viewport.classList.remove('is-capturing');
      ui.recordButton.disabled = false;
    });
  });

  function displayGrab(selected, progress) {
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
    const x = mix((world.x + 1) / 2, .5, progress);
    const y = mix((1 - world.y) / 2, .5, progress);
    const edge = .004 * progress;
    frame.place(x, y, width + edge / camera.aspect, height + edge, progress * .9);
    enlarged.place(x, y, width, height);
  }

  message.remove();
  stage.onFrame(dt => {
    const scripted = scriptedPage || capturing;
    const time = scripted ? timeline.time() : (elapsed += dt);
    const shot = scripted ? recordFrame(time) : null;
    let pulse = 0, currentYaw, currentSpread, grabbed = null, grip = 0;
    if (shot) {
      currentYaw = shot.yaw;
      currentSpread = shot.spread;
      pulse = shot.pulse;
      grip = shot.grip;
      grabbed = recordSelected;
      if (shot.gathering) motion.between(motion.drifting(time), motion.tree, shot.progress, true);
      else if (shot.spread === 1) motion.positions.set(motion.drifting(time));
      else if (shot.spread > 0) motion.between(motion.tree, motion.drifting(time), shot.progress, false);
      else motion.positions.set(motion.tree);
    } else {
      yaw += (yawTarget - yaw) * .1;
      currentYaw = yaw;
      if (transition) {
        const age = time - transition.at;
        const out = transition.next === 1;
        const length = out ? 1.2 : 2;
        const fraction = Math.min(1, age / length);
        const progress = out ? explode(fraction) : assemble(fraction);
        spread = mix(transition.spread, transition.next, progress);
        motion.between(transition.from, out ? motion.drifting(time) : motion.tree, progress, !out);
        if (out && age < .75) pulse = Math.sin(Math.PI * age / .75);
        if (fraction === 1) transition = null;
      } else {
        motion.positions.set(spread === 1 ? motion.drifting(time) : motion.tree);
      }
      currentSpread = spread;
      if (selection) {
        grabbed = selection;
        grip = selection.releaseStarted === undefined
          ? photoEase(Math.min(1, (time - selection.at) / gripTime))
          : selection.releaseFrom * (1 - photoEase(Math.min(1, (time - selection.releaseStarted) / releaseTime)));
        if (selection.releaseStarted !== undefined && grip === 0) {
          selection.texture?.dispose();
          selection = null;
        }
      }
    }

    positionCamera(currentSpread);
    field.mesh.rotation.y = currentYaw * (1 - currentSpread);
    field.mesh.updateWorldMatrix(true, false);
    const moved = currentSpread > 0 || lastDrift !== currentSpread;
    if (moved) {
      field.setPositions(motion.positions);
      for (let i = 0; i < count; i++) {
        field.setRotation(i, currentSpread * .36 * Math.sin(motion.phase[i] + time * .67));
      }
      lastDrift = currentSpread;
    }
    displayGrab(grabbed, grip);
    field.update(dt, camera);
    scenery(time, currentSpread, pulse, canvas.height);
    dust.update({
      positions: motion.positions, moved, yaw: field.mesh.rotation.y, time,
      spread: currentSpread, grip, resolution: canvas.height,
    });
    bloomPass.strength = .72 + currentSpread * .38 + pulse * .77;
    fakeHand(time, scripted, currentYaw);
    greeting(scripted ? time : 0);
  });
  createEmbed({ stage, timeline });
  stage.start();
}

run().catch(error => {
  const message = document.querySelector('.stage-message') ?? document.body.appendChild(document.createElement('p'));
  message.textContent = error.message;
  console.error(error);
});
