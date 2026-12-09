import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace, Color, MathUtils } from 'three';
import { gsap } from 'gsap';
import { loadMusic } from '../../engine/audio.js';
import { addAurora, addSnow, addStarSky, addTreeStar } from '../../engine/environment.js';
import { snowfall } from '../../engine/layouts.js';
import { loadPhotos } from '../../engine/loadPhotos.js';
import { readParams } from '../../engine/params.js';
import { PhotoField } from '../../engine/PhotoField.js';
import { rng } from '../../engine/random.js';
import { startRecording, stopRecording } from '../../engine/recorder.js';
import { createEmbed } from '../../engine/embed.js';
import { createStage } from '../../engine/stage.js';
import { createSceneTimeline } from '../../engine/timeline.js';
import { createUI } from '../../engine/ui.js';
import { createGlowLayer, createLake, lakeY } from './effects.js';
import { buildCoordinates, defaultText, dustCount, photoCount as count } from './paired-layout.js';
import './style.css';
const greeting = 'Merry Christmas';
const duration = 20;
const stagger = .00135;
const params = readParams();
const segmenter = new Intl.Segmenter('zh', { granularity: 'grapheme' });

function shortText(value) {
  return Array.from(segmenter.segment(value.trim()), item => item.segment).slice(0, 8).join('');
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
    update(opacity, line, verticalScale) {
      sprite.visible = opacity > 0;
      material.opacity = opacity;
      const height = 2 * 4 * Math.tan(MathUtils.degToRad(camera.fov / 2));
      const width = Math.min(height * camera.aspect * (script ? .89 : .75), height * (script ? .60 : .42));
      sprite.position.set(0, -height * line / verticalScale, -4);
      sprite.scale.set(width, width * image.height / image.width / verticalScale, 1);
    },
  };
}

async function run() {
  const requested = params.text.trim() || defaultText;
  let coordinates;
  try {
    coordinates = buildCoordinates(requested, params.seed);
  } catch {
    coordinates = buildCoordinates(defaultText, params.seed);
  }
  const stage = createStage({ ratio: params.ratio, bloom: { strength: .76, threshold: .8, radius: .36 } });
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
  const star = addTreeStar(scene, { radius: .43, color: '#fff5df', crisp: true });
  const starRays = star.getObjectByName('rays');
  const lake = createLake(scene);
  const dust = createGlowLayer(scene, coordinates.dust, { seed: params.seed + 305, diameter: .105 });
  const lamps = createGlowLayer(scene, coordinates.lights, { seed: params.seed + 633, diameter: .29, lamps: true });
  scene.add(camera);
  camera.fov = 18;
  camera.updateProjectionMatrix();
  const frontCaption = makeCaption(camera, greeting, true);
  const sideCaption = makeCaption(camera, params.name ? `To ${params.name}` : '2026');

  const field = new PhotoField({ photos, textures, count, size: .30 });
  field.setBillboard(true);
  scene.add(field.mesh);
  const reflection = new PhotoField({ photos, textures, count, size: .29, blur: 2.4 });
  reflection.setBillboard(true);
  reflection.setBillboardStretchY(.58);
  reflection.mesh.renderOrder = -12;
  reflection.mesh.visible = false;
  scene.add(reflection.mesh);
  const reflected = new Float32Array(count * 3);
  const reflectionTint = new Color('#80b4f3');
  for (let i = 0; i < count; i++) {
    reflection.setTint(i, reflectionTint, .38);
    reflection.setOpacity(i, .96 - (i / count) * .46);
  }
  const start = snowfall({ count, width: 10.8, height: 16, depth: 13, seed: params.seed });
  const arranged = new Float32Array(start.length);
  const random = rng(params.seed + 983);
  const rotation = Float32Array.from({ length: count }, () => (random() - .5) * Math.PI);
  const whirl = Float32Array.from({ length: count }, () => (random() > .5 ? 1 : -1) * 2 * Math.PI);
  const scales = Float32Array.from({ length: count }, () => .86 + random() * .26);
  const phase = Float32Array.from({ length: count }, () => random() * Math.PI * 2);
  const displaced = new Float32Array(start.length);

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
  let sideHeight = coordinates.sideHeight;
  const canvas = renderer.domElement;

  const timeline = createSceneTimeline({
    duration,
    build(tl) {
      field.morphTo(coordinates.layout, { timeline: tl, at: 2, from: snowEnd, duration: 4, stagger, ease: 'power2.inOut' });
      tl.to(track, { zoom: 1, duration: 4, ease: 'power2.inOut' }, 2)
        .to(track, { star: 1, duration: .52, ease: 'back.out(1.6)' }, 6)
        .to(track, { starFlash: 1, duration: .18 }, 6.19)
        .to(track, { starFlash: 0, duration: .53 }, 6.37)
        .to(track, { front: 1, duration: 1.25 }, 7.45)
        .to(track, { front: 0, duration: .47 }, 10)
        .to(angle, { degrees: 90, duration: 5, ease: 'power3.inOut' }, 10)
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
        sideHeight = coordinates.sideHeight;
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
  viewport.querySelector('.stage-debug')?.setAttribute('data-dust', ` · ${dustCount} 微尘`);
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
  let opening = true, wasJittering = false, reflectionOpacity = 0;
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
        const updated = buildCoordinates(shortText(input.value) || defaultText, params.seed);
        if (timeline.time() < 10) timeline.pause(10, false);
        snapTween?.kill();
        ui.recordButton.disabled = true;
        const previous = { ...coordinates };
        const ease = gsap.parseEase('power2.inOut');
        coordinates = { ...updated, layout: coordinates.layout };
        coordinates.layout.set(updated.layout);
        ui.status.textContent = '';
        await field.morphTo(updated.layout, {
          duration: 2, ease,
          onUpdate(seconds) {
            const progress = ease(seconds / 2);
            sideHeight = MathUtils.lerp(previous.sideHeight, updated.sideHeight, progress);
            dust.blend(previous.dust, updated.dust, progress);
            lamps.blend(previous.lights, updated.lights, progress);
          },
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
    const frontDistance = Math.max(10 / (.60 * 2 * tangent) + 2.8, 8.7 / (2 * tangent * camera.aspect) + 3);
    const sideDistance = Math.max(34, 8.65 / (2 * tangent * camera.aspect) + 3.7);
    const reveal = MathUtils.smoothstep(side, .58, 1);
    const distance = MathUtils.lerp(frontDistance * (1.11 - .11 * track.zoom), sideDistance - track.sidePush, reveal);
    const centerY = MathUtils.lerp(-.65, -.16, reveal);
    camera.position.set(sine * distance, centerY, cosine * distance);
    camera.lookAt(0, centerY, 0);
    const verticalScale = MathUtils.lerp(1, sideHeight, reveal);
    const projectionY = verticalScale / tangent;
    if (camera.projectionMatrix.elements[5] !== projectionY) {
      camera.projectionMatrix.elements[5] = projectionY;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    field.setBillboardStretchY(1 / verticalScale);
    if (time < 2) field.setPositions(snowPositions(time));

    const turn = MathUtils.clamp((time - 10) / 5, 0, 1);
    const jitter = turn > 0 && turn < 1 ? .15 * Math.sin(turn * Math.PI) ** 2 : 0;
    if (jitter > 0) {
      for (let i = 0; i < count; i++) {
        const p = i * 3;
        const a = phase[i] + time * 6.1;
        displaced[p] = coordinates.layout[p] + Math.sin(a) * jitter;
        displaced[p + 1] = coordinates.layout[p + 1] + Math.cos(a) * jitter * .62;
        displaced[p + 2] = coordinates.layout[p + 2] + Math.cos(a) * jitter * .78;
      }
      field.setPositions(displaced);
    } else if (wasJittering && time >= 6) {
      field.setPositions(coordinates.layout);
    }

    const assembling = time < 6;
    const magnification = 1 - reveal * .23 + track.pulse * .05;
    if (assembling || opening || jitter > 0 || wasJittering || lastMagnification !== magnification) {
      for (let i = 0; i < count; i++) {
        const t = MathUtils.clamp((time - 2 - i * stagger) / (4 - (count - 1) * stagger), 0, 1);
        const spin = time < 2 ? rotation[i] + time * .17 : (rotation[i] + .34) * (1 - t) + whirl[i] * Math.sin(t * Math.PI);
        field.setRotation(i, assembling ? spin : 1.45 * jitter * Math.sin(phase[i] + time * 3.6));
        field.setScale(i, scales[i] * magnification);
      }
    }
    opening = assembling;
    wasJittering = jitter > 0;
    lastMagnification = magnification;

    const iceFade = MathUtils.smoothstep(time, 3.2, 5.9);
    const nextOpacity = .33 * MathUtils.smoothstep(time, 5.3, 6.7) * (1 - reveal);
    if (nextOpacity > 0) {
      if (field.matrixDirty || !reflection.mesh.visible) {
        for (let i = 0; i < reflected.length; i += 3) {
          reflected[i] = field.positions[i] * .96;
          reflected[i + 1] = lakeY - Math.max(.16, field.positions[i + 1] - lakeY) * .34 - .15;
          reflected[i + 2] = field.positions[i + 2];
        }
        reflection.setPositions(reflected);
      }
      if (nextOpacity !== reflectionOpacity) reflection.setOpacity(nextOpacity);
      reflection.update(dt, camera);
    }
    reflectionOpacity = nextOpacity;
    reflection.mesh.visible = nextOpacity > 0;
    field.update(dt, camera);
    sky.update(ambience);
    aurora.update(ambience);
    snow.update(ambience);
    lake.update(time, ambience, canvas.height, iceFade);
    const glow = { ambience, assembly: MathUtils.clamp((time - 2) / 4, 0, 1), jitter, pixelWidth: canvas.width };
    dust.update({ ...glow, fade: MathUtils.smoothstep(time, 1.35, 4.9) * .77 });
    lamps.update({ ...glow, fade: MathUtils.smoothstep(time, 5.75, 6.75) });
    bloomPass.strength = .76 + 1.74 * track.pulse + .25 * track.starFlash;
    star.visible = track.star > 0 && side < .43;
    if (star.visible) {
      let projectedTop = 0;
      for (let i = 0; i < count * 3; i += 3) {
        const depth = field.positions[i] * sine + field.positions[i + 2] * cosine;
        projectedTop = Math.max(projectedTop, (field.positions[i + 1] - centerY + .15) / (distance - depth));
      }
      star.position.y = projectedTop * distance + centerY + .45;
      star.quaternion.copy(camera.quaternion);
      star.scale.setScalar(Math.max(.001, track.star * (1 - MathUtils.smoothstep(side, .02, .43))));
      starRays.rotation.z = .18 + ambience * .19;
    }
    frontCaption.update(track.front * (interactiveHold ? 1 - side : 1), camera.aspect > 1 ? .32 : .315, verticalScale);
    const subtitleLine = MathUtils.clamp(5 * verticalScale / (distance * 2 * tangent) + .085, .225, .39);
    sideCaption.update(interactiveHold && reachedSide ? reveal * .95 : track.side, subtitleLine, verticalScale);
  });
  if (interact) timeline.play(0);
  createEmbed({ stage, timeline });
  stage.start();
}

run().catch(error => {
  const message = document.querySelector('.stage-message') ?? document.body.appendChild(document.createElement('p'));
  message.textContent = error.message;
  console.error(error);
});
