import {
  Color, MathUtils, Mesh, MeshBasicMaterial, Quaternion, SRGBColorSpace, TextureLoader, TubeGeometry, Vector3,
} from 'three';
import { gsap } from 'gsap';
import { loadMusic } from '../../engine/audio.js';
import { addAurora, addIceLake, addSnow, addStarSky, addTreeStar } from '../../engine/environment.js';
import { cone } from '../../engine/layouts.js';
import { loadPhotos } from '../../engine/loadPhotos.js';
import { assetUrl, readParams } from '../../engine/params.js';
import { PhotoField } from '../../engine/PhotoField.js';
import { startRecording, stopRecording } from '../../engine/recorder.js';
import { createEmbed } from '../../engine/embed.js';
import { createStage } from '../../engine/stage.js';
import { createSceneTimeline } from '../../engine/timeline.js';
import { createUI } from '../../engine/ui.js';
import { prepareCardLighting } from './card-material.js';
import { addStarBurst, addTreeLights } from './effects.js';
import { createOverlays, makeMonthMarker } from './overlays.js';
import { monthLabel, RibbonCurve, samplePhotos, treeBottom, treeHeight, treeRadius } from './route.js';
import './style.css';

const params = readParams();
const { clamp, lerp, smoothstep, degToRad, radToDeg } = MathUtils;
const duration = 24;
const rideStart = 4;
const rideEnd = 18;
const leafCount = 600;
const powerEase = gsap.parseEase('power2.inOut');
const outward = new Vector3();
const up = new Vector3(0, 1, 0);
const turn = Math.PI * 12;

// 保持起跑、刹车的缓动，同时让占位照片经过 8 秒及 15 秒的月份窗口。
function rideProgress(time) {
  const fraction = clamp((time - rideStart) / (rideEnd - rideStart), 0, 1);
  return lerp(smoothstep(fraction, 0, 1), powerEase(fraction), .10);
}

function rideTime(progress) {
  if (progress === 0) return rideStart;
  if (progress === 1) return rideEnd;
  let low = rideStart, high = rideEnd;
  for (let i = 0; i < 22; i++) {
    const middle = (low + high) / 2;
    if (rideProgress(middle) < progress) low = middle;
    else high = middle;
  }
  return high;
}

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

function makeScrubber(viewport, months, goTo) {
  const control = document.createElement('div');
  control.className = 'helix-scrubber';
  control.hidden = true;
  const input = document.createElement('input');
  input.type = 'range';
  input.min = '0';
  input.max = '1000';
  input.value = '0';
  input.setAttribute('aria-label', '照片时间线');
  input.addEventListener('input', () => goTo(input.valueAsNumber / 1000, false));

  const ticks = document.createElement('div');
  ticks.className = 'helix-months';
  const buttons = Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const marker = months.find(item => item.number === month);
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = String(month);
    button.setAttribute('aria-label', `跳到 ${month} 月`);
    button.disabled = !marker;
    if (marker) button.addEventListener('click', () => goTo(marker.progress));
    else button.title = `${month} 月没有照片`;
    ticks.append(button);
    return button;
  });
  control.append(input, ticks);
  viewport.append(control);
  let previous;
  return (visible, progress, month) => {
    control.hidden = !visible;
    if (!visible) return;
    input.value = Math.round(progress * 1000);
    if (month === previous) return;
    if (previous?.number) buttons[previous.number - 1].removeAttribute('aria-current');
    if (month.number) buttons[month.number - 1].setAttribute('aria-current', 'true');
    input.setAttribute('aria-valuetext', month.label);
    previous = month;
  };
}

async function run() {
  const stage = createStage({ ratio: params.ratio, bloom: { strength: .76, threshold: .80, radius: .43 } });
  const { scene, camera, renderer, viewport, bloomPass } = stage;
  const canvas = renderer.domElement;
  const interact = !params.record && params.t === null;
  viewport.classList.add('time-helix');
  if (interact) viewport.classList.add('is-interactive');
  const message = document.createElement('p');
  message.className = 'stage-message';
  message.setAttribute('role', 'status');
  message.textContent = '正在准备照片…';
  viewport.append(message);

  const [{ photos, textures, manifest }] = await Promise.all([
    loadPhotos(),
    document.fonts.load('64px "Great Vibes"').catch(() => []),
  ]);
  const ordered = samplePhotos(photos);
  const hero = photos.find(photo => photo.isHero) ?? ordered.at(-1);
  // 生成的演示清单里，日期已经印在照片编号下方。
  const demoHasDate = photos.length === 240 && photos.every((photo, i) =>
    photo.name === `demo-${String(i + 1).padStart(3, '0')}.jpg`);
  const heroDate = demoHasDate ? null :
    String(hero.date ?? '').match(/^\d{4}-\d{2}-\d{2}/)?.[0].replaceAll('-', ' · ') ?? '日期未知';
  const heroImage = await loadHero(hero, textures, manifest.perRow);
  const curve = new RibbonCurve();
  curve.arcLengthDivisions = 1500;
  const sky = addStarSky(scene, { seed: params.seed });
  const aurora = addAurora(scene);
  const lake = addIceLake(scene, { y: treeBottom - .28, size: 54 });
  lake.object.children[0].renderOrder = -50;
  const snow = addSnow(scene, { count: 540, width: 45, height: 32, depth: 50, seed: params.seed + 1 });
  const twinkle = addTreeLights(scene, params.seed + 2);

  const ribbonColor = new Color('#cae9ff');
  const ribbon = new Mesh(
    new TubeGeometry(curve, 720, .03, 8, false),
    new MeshBasicMaterial(),
  );
  scene.add(ribbon);

  const star = addTreeStar(scene, { radius: .39, color: '#ffe5b3' });
  star.position.set(0, treeBottom + treeHeight + .62, 0);
  star.children[0].material.color.multiplyScalar(.43);
  const burst = addStarBurst(scene, star.position, params.seed + 3);

  const leaves = new PhotoField({ photos, textures, count: leafCount, size: .12 });
  leaves.setPositions(cone({ count: leafCount, height: treeHeight, radius: treeRadius, seed: params.seed }));
  leaves.setOpacity(.85);
  leaves.setBillboard(true);
  const ice = new Color('#9fd4ff');
  for (let i = 0; i < leafCount; i++) leaves.setTint(i, ice, .25);
  scene.add(leaves.mesh);

  const cards = new PhotoField({ photos: ordered, textures, size: .55, border: .02 });
  const cardLayout = new Float32Array(ordered.length * 3);
  const months = [];
  const face = new Quaternion();
  const countMinusOne = Math.max(1, ordered.length - 1);
  const focusFalloff = Math.max(32, countMinusOne) * 1.45;
  const heroCards = new Set([ordered.length - 1, ordered.indexOf(hero)]);
  heroCards.delete(-1);
  const point = new Vector3();
  ordered.forEach((photo, i) => {
    const progress = i / countMinusOne;
    const s = curve.getUtoTmapping(progress);
    const angle = s * turn;
    outward.set(Math.sin(angle), 0, Math.cos(angle));
    curve.getPoint(s, point).addScaledVector(outward, .05);
    point.y += .33;
    point.toArray(cardLayout, i * 3);
    cards.setQuaternion(i, face.setFromAxisAngle(up, angle));

    const label = monthLabel(photo);
    if (months.at(-1)?.label === label) return;
    const number = Number(label.slice(-2)) || 0;
    months.push({ label, number, progress, time: rideTime(progress) });
    if (!number) return;
    const marker = makeMonthMarker(`${number}月`);
    marker.position.copy(point).addScaledVector(outward, .16);
    marker.position.y += .56;
    scene.add(marker);
  });
  cards.setPositions(cardLayout);
  const lightCards = prepareCardLighting(cards);
  scene.add(cards.mesh);

  scene.add(camera);
  const drawOverlays = createOverlays(camera, {
    title: `2026 · ${params.text.trim() || '我们的一年'}`,
    name: params.name.trim(),
    heroTexture: heroImage.texture,
    heroAspect: heroImage.aspect,
    heroDate,
  });

  let capturing = false;
  let preparing = false;
  let player;
  let motion;
  let target = 0;
  const afterFrame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const timeline = createSceneTimeline({
    duration,
    build(tl) {
      tl.call(() => {
        if (interact && !capturing) tl.pause(rideStart, true);
      }, [], rideStart);
    },
  });
  const ui = createUI({
    stage, params, count: leafCount + ordered.length,
    async onRecord() {
      if (capturing || preparing) return;
      preparing = true;
      ui.recordButton.disabled = true;
      let previousTime, previousPaused;
      try {
        player ??= await loadMusic();
        await player.context.resume();
        motion?.kill();
        previousTime = timeline.time();
        previousPaused = timeline.paused();
        capturing = true;
        viewport.classList.add('is-capturing');
        timeline.pause(0, true);
        await afterFrame();
        startRecording({ canvas, audioNode: player.audioNode });
        await player.play(0);
        timeline.play(0);
      } catch (error) {
        player?.pause();
        try {
          if (capturing) await stopRecording();
        } finally {
          capturing = false;
          viewport.classList.remove('is-capturing');
          if (previousTime !== undefined) timeline.seek(previousTime, true).paused(previousPaused);
          ui.recordButton.disabled = false;
        }
        throw error;
      } finally {
        preparing = false;
      }
    },
  });
  timeline.eventCallback('onComplete', async () => {
    if (!capturing) return;
    await afterFrame();
    player.pause();
    try {
      await stopRecording();
    } catch (error) {
      ui.status.textContent = error.message;
    } finally {
      capturing = false;
      viewport.classList.remove('is-capturing');
      ui.recordButton.disabled = false;
      target = 0;
      timeline.pause(rideStart, true);
    }
  });

  function goTo(progress, animate = true) {
    if (capturing || preparing || timeline.time() < rideStart) return;
    target = clamp(progress, 0, 1);
    motion?.kill();
    const state = { progress: rideProgress(timeline.time()) };
    const render = () => timeline.pause(rideTime(state.progress), true);
    const finish = () => { if (target === 1) timeline.play(rideEnd); };
    if (animate) {
      motion = gsap.to(state, {
        progress: target, duration: .42, ease: 'power2.out', onUpdate: render, onComplete: finish,
      });
    } else {
      state.progress = target;
      render();
      finish();
    }
  }

  const scrub = interact ? makeScrubber(viewport, months, goTo) : null;
  if (interact) {
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', '时间螺旋，使用上下方向键移动，回车查看照片');
    const canRide = () => !capturing && !preparing && timeline.time() >= rideStart;
    canvas.addEventListener('wheel', event => {
      if (!canRide()) return;
      event.preventDefault();
      const pixels = event.deltaY * [1, 15, canvas.clientHeight][event.deltaMode];
      if (target === 1 && pixels >= 0) return;
      goTo(target + pixels * .00055);
    }, { passive: false });

    let pointer;
    canvas.addEventListener('pointerdown', event => {
      if (!canRide() || !event.isPrimary || event.button !== 0) return;
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, start: rideProgress(timeline.time()), moved: false };
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', event => {
      if (pointer?.id !== event.pointerId) return;
      const dy = pointer.y - event.clientY;
      pointer.moved ||= Math.hypot(event.clientX - pointer.x, dy) > 6;
      if (pointer.moved && event.pointerType !== 'mouse' && (target !== 1 || dy < 0)) {
        goTo(pointer.start + dy / (canvas.clientHeight * .72), false);
      }
    });
    canvas.addEventListener('pointercancel', () => { pointer = null; });
    canvas.addEventListener('pointerup', event => {
      if (pointer?.id !== event.pointerId) return;
      if (!pointer.moved && canRide() && timeline.time() < rideEnd) {
        const index = cards.raycast(event.clientX, event.clientY, camera, canvas);
        if (index !== null) ui.showPhoto(ordered[index]);
      }
      pointer = null;
    });
    canvas.addEventListener('keydown', event => {
      if (!canRide()) return;
      if (event.key === 'Enter' && timeline.time() < rideEnd) {
        ui.showPhoto(ordered[Math.round(rideProgress(timeline.time()) * (ordered.length - 1))]);
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        goTo(target + (event.key === 'ArrowDown' ? .045 : -.045));
      }
    });
  }

  const eye = new Vector3();
  const aim = new Vector3();
  const wideEye = new Vector3();
  const wideAim = new Vector3();
  const projected = new Vector3();
  const bright = new Color('#e6f2ff');
  const magnifications = new Float32Array(ordered.length);
  const highlights = new Float32Array(ordered.length);
  let previousReveal = 0, previousOcclusion = 0;
  let interactiveMonth, formerMonth, monthChanged = -1, hintVisible = false;
  function draw(dt, now) {
    const time = timeline.time();
    const progress = rideProgress(time);
    const s = curve.getUtoTmapping(progress);
    const angle = turn * s;
    const approach = smoothstep(time, 2, rideStart);
    const ascent = smoothstep(time, rideEnd, 18.65);
    const pullback = smoothstep(time, 21, duration);
    const closeup = approach * (1 - ascent);
    const radialOffset = 1.6 * (1 + .30 * closeup);
    curve.getPoint(s, eye);
    eye.x += Math.sin(angle) * radialOffset;
    eye.z += Math.cos(angle) * radialOffset;
    eye.y += .4;
    curve.getPoint(Math.min(1, s + lerp(.03, .004, closeup)), aim);
    aim.y += .31 * closeup;
    const wideMix = time < rideStart ? 1 - approach : pullback;
    const orbit = time < rideStart ? .31 + .19 * smoothstep(time, 0, 2) : .58 - .26 * pullback;
    const distance = Math.max(19.4, 12.15 / camera.aspect) * (1 + .13 * pullback);
    wideEye.set(Math.sin(orbit) * distance, 1.7, Math.cos(orbit) * distance);
    wideAim.set(0, .30 - 1.40 * pullback, 0);
    // 横竖屏沿用相同的近景横向取景，便于完整容纳最近的几张卡片。
    const rideFov = radToDeg(2 * Math.atan(.60 / camera.aspect));
    camera.fov = lerp(lerp(55, rideFov, closeup), 39, wideMix);
    camera.filmOffset = -.24 * camera.getFilmWidth() * closeup;
    camera.updateProjectionMatrix();
    camera.position.copy(eye).lerp(wideEye, wideMix);
    aim.lerp(star.position, ascent).lerp(wideAim, wideMix);
    camera.lookAt(aim);
    const banking = smoothstep(s, 0, .07) * (1 - smoothstep(s, .93, 1));
    camera.rotateZ(degToRad(-8) * banking);
    camera.updateMatrixWorld();

    const fill = smoothstep(time, 19, 19.88);
    const shrink = smoothstep(time, 21, 21.95);
    const reveal = fill * (1 - shrink);
    const occlusion = fade(time, 18.86, 19, 21.95, 22.18);
    if (occlusion !== previousOcclusion) {
      for (const index of heroCards) cards.setOpacity(index, 1 - occlusion);
      previousOcclusion = occlusion;
    }
    if (reveal !== previousReveal) {
      cards.setOpacity(1 - reveal * .50);
      previousReveal = reveal;
    }
    const passing = fade(time, 3, rideStart, 18, 18.35);
    const wave = (time - 21.65) / 1.5;
    const waveCenter = lerp(-.06, 1.06, wave);
    for (let i = 0; i < ordered.length; i++) {
      const difference = (i / countMinusOne - progress) * focusFalloff;
      const pass = Math.exp(-difference * difference) * passing;
      const sweep = Math.max(0, 1 - Math.abs(i / countMinusOne - waveCenter) / .06);
      const growth = pass < .001 ? 0 : Math.fround(pass * .40);
      const highlight = Math.max(pass, sweep * .58);
      const tint = highlight < .001 ? 0 : Math.fround(highlight);
      if (growth !== magnifications[i]) {
        magnifications[i] = growth;
        cards.setScale(i, 1 + growth);
      }
      if (tint !== highlights[i]) {
        highlights[i] = tint;
        cards.setTint(i, bright, tint);
      }
    }
    leaves.update(dt, camera);
    cards.update(dt);

    const charge = smoothstep(time, 18, 18.88);
    const starFade = 1 - smoothstep(time, 18.96, 19.14);
    const starReturn = smoothstep(time, 21.58, 22.28);
    const starSize = time < 21 ? (.74 + 1.08 * charge) * starFade : .94 * starReturn;
    star.visible = starSize > .005;
    star.scale.setScalar(starSize);
    star.quaternion.copy(camera.quaternion);
    bloomPass.threshold = lerp(.80, .96, closeup);
    bloomPass.strength = lerp(.76, .43, closeup) + fade(time, 18.17, 18.86, 19.05, 19.48) * .59;
    ribbon.material.color.copy(ribbonColor).multiplyScalar(lerp(1.43, 1.30, closeup));
    lightCards(closeup, bloomPass.threshold, reveal);
    burst(time - 18.94);

    const ambience = time;
    sky.update(ambience);
    aurora.update(ambience);
    lake.update(ambience);
    snow.update(ambience);
    twinkle(ambience);

    const index = Math.max(0, months.findLastIndex(item => item.time <= time + 1e-5));
    const month = months[index];
    let previous = months[Math.max(0, index - 1)];
    let roll = index === 0 ? 1 : smoothstep(time, month.time, month.time + .3);
    if (interact && !capturing) {
      if (interactiveMonth !== month) {
        formerMonth = interactiveMonth ?? month;
        interactiveMonth = month;
        monthChanged = now;
      }
      previous = formerMonth;
      roll = smoothstep(now, monthChanged, monthChanged + .3);
    }

    projected.copy(star.position).project(camera);
    drawOverlays({
      titleOpacity: fade(time, .16, .68, 1.42, 2),
      starY: .5 - projected.y * .5,
      greetingOpacity: smoothstep(time, 22.55, 23.52),
      reveal,
      dateOpacity: fade(time, 19.55, 20, 20.86, 21.18),
      heroX: lerp(.5, clamp(.5 + projected.x * .5, .12, .88), shrink),
      heroY: lerp(.468, clamp(.5 - projected.y * .5, .11, .86), shrink),
      hud: { previous: previous.label, current: month.label, roll, opacity: fade(time, 3.21, 3.86, 18.02, 18.49) },
    });

    const showScrubber = interact && !capturing && time >= rideStart && (time < rideEnd || time >= duration);
    scrub?.(showScrubber, progress, month);
    if (interact && showScrubber !== hintVisible) {
      hintVisible = showScrubber;
      ui.setHelp(showScrubber && time < duration ? '滚轮或上下滑动 · 点照片看大图' : '');
    }
  }

  stage.onFrame(draw);
  message.remove();
  if (interact) timeline.play(0);
  createEmbed({ stage, timeline });
  stage.start();
}

run().catch(error => {
  const message = document.querySelector('.time-helix .stage-message') ?? document.body.appendChild(document.createElement('p'));
  message.textContent = error.message;
  console.error(error);
});
