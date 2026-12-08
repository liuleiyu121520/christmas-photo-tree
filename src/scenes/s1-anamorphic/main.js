import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace, Color, MathUtils } from 'three';
import { gsap } from 'gsap';
import { loadMusic } from '../../engine/audio.js';
import { addAurora, addSnow, addStarSky, addTreeStar } from '../../engine/environment.js';
import { snowfall, textPoints } from '../../engine/layouts.js';
import { loadPhotos } from '../../engine/loadPhotos.js';
import { readParams } from '../../engine/params.js';
import { PhotoField } from '../../engine/PhotoField.js';
import { rng } from '../../engine/random.js';
import { startRecording, stopRecording } from '../../engine/recorder.js';
import { createStage } from '../../engine/stage.js';
import { createSceneTimeline } from '../../engine/timeline.js';
import { createUI } from '../../engine/ui.js';
import './style.css';

const count = 400;
const defaultText = 'I ❤︎ U';
const greeting = 'Merry Christmas';
const duration = 20;
const params = readParams();
const segmenter = new Intl.Segmenter('zh', { granularity: 'grapheme' });

function shortText(value) {
  return Array.from(segmenter.segment(value.trim()), item => item.segment).slice(0, 8).join('');
}

function treePoints(letters) {
  const mask = document.createElement('canvas');
  mask.width = 401;
  mask.height = 501;
  const ctx = mask.getContext('2d', { willReadFrequently: true });
  ctx.beginPath();
  ctx.moveTo(200.5, 0);
  ctx.lineTo(401, 451);
  ctx.lineTo(0, 451);
  ctx.fill();
  ctx.fillRect(168.5, 450, 64, 51);
  const { data } = ctx.getImageData(0, 0, mask.width, mask.height);
  const rows = Array.from({ length: mask.height }, (_, y) => {
    const xs = [];
    for (let x = 0; x < mask.width; x++) {
      if (data[(y * mask.width + x) * 4 + 3] > 0) xs.push(x);
    }
    return xs;
  });
  const random = rng(params.seed + 21);
  // 在文字采样的同一高度挑选树轮廓内的点，保留文字笔画的纵向位置。
  return letters.map(({ y }, i) => {
    const xs = rows[Math.round((5 - y) * 50)];
    const x = xs[Math.floor(((i * .75487766625 + random() * .16) % 1) * xs.length)];
    return { x: (x - 200) / 50, y };
  });
}

function buildCoordinates(text) {
  const standard = text === defaultText;
  const letters = textPoints({
    text: standard ? text.replaceAll(' ', '\u2009') : text,
    font: standard ? '800 160px ui-monospace, monospace' : undefined,
    count, width: standard ? 19 : 21, height: 10, seed: params.seed + 385, stratify: true, stretch: true,
  });
  const b = Array.from({ length: count }, (_, i) => ({ x: letters[i * 3], y: letters[i * 3 + 1] }));
  b.sort((a, b) => a.y - b.y);
  const tree = treePoints(b).sort((a, b) => a.y - b.y);
  const layout = new Float32Array(count * 3);
  let halfWidth = 0;
  tree.forEach(({ x, y }, i) => {
    layout.set([x, y, -b[i].x], i * 3);
    halfWidth = Math.max(halfWidth, Math.abs(b[i].x));
  });
  return { layout, halfWidth };
}

function makeCaption(camera, text, script = false) {
  const image = document.createElement('canvas');
  image.width = 1024;
  image.height = 230;
  const ctx = image.getContext('2d');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = script ? '#f5e4c1' : '#f2e9d8';
  ctx.font = script ? '158px "Great Vibes", cursive' : '500 86px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.shadowColor = '#bcb4da80';
  ctx.shadowBlur = 16;
  ctx.fillText(text, 512, script ? 129 : 115, 970);

  const map = new CanvasTexture(image);
  map.colorSpace = SRGBColorSpace;
  const material = new SpriteMaterial({ map, opacity: 0, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const sprite = new Sprite(material);
  sprite.renderOrder = 10;
  camera.add(sprite);
  return {
    update(opacity, line) {
      sprite.visible = opacity > 0;
      material.opacity = opacity;
      const height = 2 * 4 * Math.tan(MathUtils.degToRad(camera.fov / 2));
      const width = Math.min(height * camera.aspect * (script ? .89 : .75), height * (script ? .60 : .42));
      sprite.position.set(0, -height * line, -4);
      sprite.scale.set(width, width * image.height / image.width, 1);
    },
  };
}

async function run() {
  const requested = params.text.trim() || defaultText;
  let coordinates;
  try {
    coordinates = buildCoordinates(requested);
  } catch {
    coordinates = buildCoordinates(defaultText);
  }
  const stage = createStage({ ratio: params.ratio, bloom: { strength: 1, threshold: .79, radius: .54 } });
  const { scene, camera, renderer, bloomPass, viewport } = stage;
  viewport.classList.add('anamorphic');
  const message = document.createElement('p');
  message.className = 'stage-message';
  message.textContent = '正在准备照片…';
  viewport.append(message);
  const [{ photos, textures }] = await Promise.all([
    loadPhotos(),
    document.fonts.load('64px "Great Vibes"'),
  ]);

  const sky = addStarSky(scene, { seed: params.seed });
  const aurora = addAurora(scene);
  const snow = addSnow(scene, { seed: params.seed + 3, count: 720, width: 105, height: 60, depth: 100 });
  const star = addTreeStar(scene, { radius: .43 });
  scene.add(camera);
  camera.fov = 18;
  camera.updateProjectionMatrix();
  const frontCaption = makeCaption(camera, greeting, true);
  const sideCaption = makeCaption(camera, params.name ? `To ${params.name}` : '2026');

  const field = new PhotoField({ photos, textures, count, size: .34 });
  field.setBillboard(true);
  scene.add(field.mesh);
  const start = snowfall({ count, width: 10.8, height: 16, depth: 13, seed: params.seed });
  const arranged = new Float32Array(start.length);
  const random = rng(params.seed + 983);
  const rotation = Float32Array.from({ length: count }, () => (random() - .5) * Math.PI);
  const whirl = Float32Array.from({ length: count }, () => (random() > .5 ? 1 : -1) * 2 * Math.PI);
  const scales = Float32Array.from({ length: count }, () => .79 + random() * .37);
  const glints = Array.from({ length: count }, (_, i) => i)
    .map(i => ({ i, order: random(), phase: random() * 6 }))
    .sort((a, b) => a.order - b.order).slice(0, count / 10);
  const gold = new Color('#ffcf6b').multiplyScalar(2.1);

  function snowPositions(time) {
    for (let i = 0; i < count; i++) {
      arranged[i * 3] = start[i * 3] + Math.sin(i * 1.13 + time * .6) * .21;
      arranged[i * 3 + 1] = start[i * 3 + 1] - time * (.16 + scales[i] * .12);
      arranged[i * 3 + 2] = start[i * 3 + 2] + Math.cos(i * .91 + time * .38) * .26;
    }
    return arranged;
  }

  const snowEnd = Float32Array.from(snowPositions(2));
  field.setPositions(start);
  const angle = { degrees: 0 };
  const track = { zoom: 0, star: 0, starFlash: 0, front: 0, side: 0, pulse: 0, sidePush: 0 };
  const interact = !params.record && params.t === null;
  let recording = false, player, recordEnding, reachedSide = false;
  let snapTween, pulseTween;
  let currentWidth = coordinates.halfWidth;
  const canvas = renderer.domElement;

  const timeline = createSceneTimeline({
    duration,
    build(tl) {
      field.morphTo(coordinates.layout, { timeline: tl, at: 2, from: snowEnd, duration: 4, stagger: .003, ease: 'power2.inOut' });
      tl.to(track, { zoom: 1, duration: 4, ease: 'power2.inOut' }, 2)
        .to(track, { star: 1, duration: .52, ease: 'back.out(1.6)' }, 6)
        .to(track, { starFlash: 1, duration: .18 }, 6.19)
        .to(track, { starFlash: 0, duration: .53 }, 6.37)
        .to(track, { front: 1, duration: 1.25 }, 7.45)
        .to(track, { front: 0, duration: .47 }, 10)
        .to(angle, { degrees: 90, duration: 5, ease: 'power2.inOut' }, 10)
        .to(track, { pulse: 1, duration: .16, ease: 'power2.out' }, 15)
        .to(track, { pulse: 0, duration: .44, ease: 'power2.out' }, 15.16)
        .to(track, { side: 1, duration: 1.3 }, 15.55)
        .to(track, { sidePush: 1, duration: 5, ease: 'none' }, 15)
        .call(() => {
          if (interact && !recording) tl.pause(10);
        }, [], 10);
    },
  });

  const help = '拖动画面，转到侧面看看 →';
  const ui = createUI({
    stage, help, count, params,
    async onRecord() {
      if (recording || recordEnding) return;
      ui.recordButton.disabled = true;
      try {
        player ??= await loadMusic();
        await player.context.resume();
        snapTween?.kill();
        pulseTween?.kill();
        recording = true;
        viewport.classList.add('capturing');
        timeline.pause(0, false);
        angle.degrees = 0;
        Object.assign(track, { zoom: 0, star: 0, starFlash: 0, front: 0, side: 0, pulse: 0, sidePush: 0 });
        currentWidth = coordinates.halfWidth;
        startRecording({ canvas, audioNode: player.audioNode });
        await player.play(0);
        timeline.restart();
      } catch (error) {
        recording = false;
        viewport.classList.remove('capturing');
        player?.pause();
        await stopRecording();
        ui.recordButton.disabled = false;
        throw error;
      }
    },
  });
  timeline.eventCallback('onComplete', () => {
    if (!recording) return;
    recording = false;
    player.pause();
    recordEnding = stopRecording().catch(error => { ui.status.textContent = error.message; }).finally(() => {
      timeline.pause(10);
      ui.recordButton.disabled = false;
      viewport.classList.remove('capturing');
      recordEnding = null;
    });
  });

  let drag, tap = false, idleTime = 0, lastMagnification = 1;
  let opening = true;
  if (interact) {
    const form = document.createElement('form');
    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = '输入侧面文字';
    input.setAttribute('aria-label', '侧面文字，最多八个字符');
    input.autocomplete = 'off';
    input.value = shortText(params.text);
    input.addEventListener('input', () => {
      if (Array.from(segmenter.segment(input.value)).length > 8) input.value = shortText(input.value);
    });
    form.append(input);
    ui.controls.prepend(form);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (recording || recordEnding || ui.recordButton.disabled) return;
      try {
        const updated = buildCoordinates(shortText(input.value) || defaultText);
        if (timeline.time() < 10) timeline.pause(10, false);
        snapTween?.kill();
        ui.recordButton.disabled = true;
        const previousWidth = currentWidth;
        coordinates.halfWidth = updated.halfWidth;
        coordinates.layout.set(updated.layout);
        ui.status.textContent = '';
        await field.morphTo(updated.layout, {
          duration: 2, ease: 'power2.inOut',
          onUpdate: seconds => { currentWidth = MathUtils.lerp(previousWidth, updated.halfWidth, seconds / 2); },
        });
      } catch {
        ui.status.textContent = '没有可显示的文字，请换一组字符。';
      } finally {
        ui.recordButton.disabled = false;
      }
    });

    function snap() {
      const target = [0, 90, -90].find(value => Math.abs(angle.degrees - value) <= 12);
      if (target === undefined) return;
      snapTween = gsap.to(angle, {
        degrees: target, duration: .5, ease: 'power2.out', overwrite: true,
        onComplete() {
          if (target === 0) return;
          reachedSide = true;
          ui.setHelp('');
          pulseTween?.kill();
          pulseTween = gsap.fromTo(track, { pulse: 1 }, { pulse: 0, duration: .6, ease: 'power2.out' });
        },
      });
    }

    canvas.addEventListener('pointerdown', event => {
      if (recording || recordEnding || !event.isPrimary || event.button !== 0) return;
      tap = false;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, angle: angle.degrees, moved: false };
      canvas.setPointerCapture(event.pointerId);
      snapTween?.kill();
    });
    canvas.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId) return;
      const delta = event.clientX - drag.x;
      drag.moved ||= Math.hypot(delta, event.clientY - drag.y) > 5;
      if (drag.moved && timeline.time() >= 10) {
        angle.degrees = MathUtils.clamp(drag.angle - delta * 145 / canvas.clientWidth, -100, 100);
      }
    });
    canvas.addEventListener('pointerup', event => {
      if (drag?.id !== event.pointerId) return;
      if (drag.moved && timeline.time() >= 10) snap();
      tap = !drag.moved;
      drag = null;
    });
    canvas.addEventListener('click', event => {
      if (!tap || recording || recordEnding) return;
      tap = false;
      const index = field.raycast(event.clientX, event.clientY, camera, canvas);
      if (index !== null) ui.showPhoto(field.cards[index].photo);
    });
    canvas.addEventListener('pointercancel', event => {
      if (drag?.id !== event.pointerId) return;
      tap = false;
      drag = null;
    });
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', '视角错觉树，可使用左右方向键旋转');
    canvas.addEventListener('keydown', event => {
      if (recording || recordEnding || timeline.time() < 10) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      snapTween?.kill();
      angle.degrees = MathUtils.clamp(angle.degrees + (event.key === 'ArrowLeft' ? 15 : -15), -100, 100);
      snap();
    });
  }
  message.remove();
  stage.onFrame(dt => {
    const time = timeline.time();
    const interactiveHold = interact && !recording && !recordEnding && time >= 10 && timeline.paused();
    if (interactiveHold) idleTime += dt;
    else idleTime = 0;
    const ambience = time + idleTime;
    const radians = MathUtils.degToRad(angle.degrees);
    const sine = Math.sin(radians), cosine = Math.cos(radians);
    const side = sine ** 2;
    const tangent = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const frontDistance = Math.max(55, 9.9 / (2 * tangent * camera.aspect) + 2);
    const sideDistance = Math.max(frontDistance, currentWidth * 1.16 / (tangent * camera.aspect) + 4);
    const distance = MathUtils.lerp(frontDistance * (1.11 - .11 * track.zoom), sideDistance - track.sidePush, side);
    camera.position.set(sine * distance, 0, cosine * distance);
    camera.lookAt(0, 0, 0);
    if (time < 2) field.setPositions(snowPositions(time));
    const assembling = time < 6;
    const magnification = 1 + side * .18 + track.pulse * .05;
    if (assembling || opening || lastMagnification !== magnification) {
      for (let i = 0; i < count; i++) {
        const t = MathUtils.clamp((time - 2 - i * .003) / (4 - (count - 1) * .003), 0, 1);
        const spin = time < 2 ? rotation[i] + time * .17 : (rotation[i] + .34) * (1 - t) + whirl[i] * Math.sin(t * Math.PI);
        field.setRotation(i, assembling ? spin : 0);
        field.setScale(i, scales[i] * magnification);
      }
    }
    opening = assembling;
    lastMagnification = magnification;
    const glow = MathUtils.smoothstep(time, 6.7, 7.5);
    for (const { i, phase } of glints) {
      const variation = .17 + .19 * (.5 + .5 * Math.sin(ambience * 2.5 + phase));
      field.setTint(i, gold, glow * variation * (1 - side * .86) + track.pulse * .24);
    }
    field.update(dt, camera);
    sky.update(ambience);
    aurora.update(ambience);
    snow.update(ambience);
    bloomPass.strength = 1 + 1.5 * track.pulse + .95 * track.starFlash;
    star.visible = track.star > 0 && side < .86;
    if (star.visible) {
      let projectedTop = 0;
      for (let i = 0; i < count * 3; i += 3) {
        const depth = field.positions[i] * sine + field.positions[i + 2] * cosine;
        projectedTop = Math.max(projectedTop, (field.positions[i + 1] + .19) / (distance - depth));
      }
      star.position.y = projectedTop * distance + .53;
      star.quaternion.copy(camera.quaternion);
      star.scale.setScalar(Math.max(.001, track.star * (1 - Math.min(1, side * 1.25))));
    }
    frontCaption.update(track.front * (interactiveHold ? 1 - side : 1), camera.aspect > 1 ? .42 : .365);
    const subtitleLine = MathUtils.clamp(5 / (distance * 2 * tangent) + .09, .21, .445);
    sideCaption.update(interactiveHold && reachedSide ? side * .95 : track.side, subtitleLine);
  });
  if (interact) timeline.play(0);
  stage.start();
}

run().catch(error => {
  const message = document.querySelector('.stage-message') ?? document.body.appendChild(document.createElement('p'));
  message.textContent = error.message;
  console.error(error);
});
