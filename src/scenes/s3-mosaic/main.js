import {
  AdditiveBlending, CanvasTexture, Color, MathUtils, Mesh, PlaneGeometry, ShaderMaterial, Sprite, SpriteMaterial, SRGBColorSpace,
} from 'three';
import { loadMusic } from '../../engine/audio.js';
import { addStarSky, addTreeStar } from '../../engine/environment.js';
import { loadPhotos } from '../../engine/loadPhotos.js';
import { readParams } from '../../engine/params.js';
import { startRecording, stopRecording } from '../../engine/recorder.js';
import { createEmbed } from '../../engine/embed.js';
import { createStage } from '../../engine/stage.js';
import { createSceneTimeline } from '../../engine/timeline.js';
import { createUI } from '../../engine/ui.js';
import { bindMosaicInteraction } from './interaction.js';
import { buildMosaics } from './targets.js';
import { createTiles } from './tiles.js';
import './style.css';

const { clamp, degToRad, smoothstep } = MathUtils;
const params = readParams();
const duration = 22;

function makeCaption(camera, name) {
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 196;
  const ctx = canvas.getContext('2d');
  ctx.translate(768, 98);
  ctx.save();
  ctx.scale(1, .125);
  const shadow = ctx.createRadialGradient(0, 0, 35, 0, 0, 752);
  shadow.addColorStop(0, '#07101bd9');
  shadow.addColorStop(.65, '#07101bbf');
  shadow.addColorStop(1, '#050d2200');
  ctx.fillStyle = shadow;
  ctx.fillRect(-768, -784, 1536, 1568);
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '500 82px "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
  ctx.fillStyle = '#f7f1e6';
  ctx.shadowColor = '#061227';
  ctx.shadowBlur = 12;
  ctx.fillText(`今年的每一天，拼成了${name.trim() || '你'}`, 0, 1, 1270);

  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const material = new SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  material.color.multiplyScalar(.87);
  const sprite = new Sprite(material);
  sprite.renderOrder = 20;
  camera.add(sprite);
  return opacity => {
    sprite.visible = opacity > 0;
    material.opacity = opacity;
    const planeHeight = 2 * Math.tan(degToRad(camera.fov / 2)) * 4;
    const width = planeHeight * Math.min(camera.aspect * .94, 1.04);
    sprite.scale.set(width, width * canvas.height / canvas.width, 1);
    sprite.position.set(0, -planeHeight * .38, -4);
  };
}

function addCloudHalo(scene) {
  const material = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { opacity: { value: 0 }, aspect: { value: 1 } },
    vertexShader: `
      varying vec2 screen;
      void main() {
        screen = position.xy;
        gl_Position = vec4(position.xy, .999, 1.);
      }`,
    fragmentShader: `
      varying vec2 screen;
      uniform float opacity, aspect;
      void main() {
        vec2 p = screen * vec2(clamp(aspect, .74, 1.4), 1.);
        float halo = exp(-4.6 * dot(p, p));
        float violet = smoothstep(-.7, .7, p.x - p.y * .5);
        gl_FragColor = vec4(mix(vec3(.014, .09, .23), vec3(.09, .038, .21), violet), halo * opacity);
      }`,
  });
  const plane = new Mesh(new PlaneGeometry(2, 2), material);
  plane.frustumCulled = false;
  plane.renderOrder = -90;
  scene.add(plane);
  return plane;
}

async function run() {
  const wide = params.ratio === '16:9';
  const [cols, rows] = wide ? [96, 54] : [64, 80];
  const count = cols * rows;
  const width = rows * (wide ? 16 / 9 : 9 / 16);
  const cellWidth = width / cols;
  const playMode = !params.record && params.t === null;
  const stage = createStage({ ratio: params.ratio, bloom: { strength: .45, threshold: .82, radius: .38 } });
  const { scene, camera, renderer, bloomPass, viewport } = stage;
  const canvas = renderer.domElement;
  viewport.classList.add('mosaic');
  canvas.setAttribute('aria-label', '照片马赛克');
  const message = document.createElement('p');
  message.className = 'stage-message';
  message.setAttribute('role', 'status');
  message.textContent = '正在排列照片…';
  viewport.append(message);

  const { photos, textures, manifest } = await loadPhotos();
  const mosaics = await buildMosaics({ cols, rows, photos, text: params.text, seed: params.seed });
  const textEnding = Boolean(mosaics.second.textMask);
  const pulsePeak = textEnding ? 21.5 : 21.42;
  const hero = Math.floor(rows / 2) * cols + Math.floor(cols / 2);
  const heroX = (hero % cols + .5) * cellWidth - width / 2;
  const heroY = rows / 2 - Math.floor(hero / cols) - .5;
  const tiles = await createTiles({ renderer, cols, rows, width, photos, textures, manifest, mosaics, hero, seed: params.seed });
  scene.add(tiles.mesh, camera);
  const sky = addStarSky(scene, { seed: params.seed, top: '#040711', horizon: '#0b1530' });
  const halo = addCloudHalo(scene);
  const star = mosaics.star ? addTreeStar(scene, { radius: rows * .030 }) : null;
  if (star) {
    star.position.set((mosaics.star.x - .5) * width, (.5 - mosaics.star.y) * rows, .12);
    star.children[0].material.color.copy(new Color('#ffe3a1').multiplyScalar(1.19));
    star.children[1].material.uniforms.hue.value.multiplyScalar(.44);
    star.children[1].scale.setScalar(.56);
    star.children[2].visible = false;
  }
  const caption = makeCaption(camera, params.name);
  const timeline = createSceneTimeline({ duration });
  const view = { x: 0, y: 0, zoom: 1 };
  const getFitHeight = () => Math.max(rows, width / camera.aspect) / .9;
  const resetView = () => Object.assign(view, { x: 0, y: 0, zoom: 1 });
  let recording = false;
  let busy = false;
  let player;
  let detailKey = '';
  const transform = document.createElement('button');
  transform.type = 'button';
  transform.textContent = '变换';
  const ui = createUI({
    stage, params, count,
    help: '拖动平移 · 滚轮或双指缩放 · 点击看原图',
    async onRecord() {
      if (busy || !timeline.paused()) return;
      const previous = timeline.time();
      busy = transform.disabled = ui.recordButton.disabled = true;
      try {
        player ??= await loadMusic();
        await player.context.resume();
        resetView();
        timeline.pause(0, false);
        viewport.classList.add('capturing');
        startRecording({ canvas, audioNode: player.audioNode });
        recording = true;
        await player.play(0);
        timeline.play(0);
      } catch (error) {
        recording = false;
        player?.pause();
        await stopRecording().catch(() => {});
        timeline.pause(previous, false);
        viewport.classList.remove('capturing');
        busy = transform.disabled = ui.recordButton.disabled = false;
        throw error;
      }
    },
  });
  timeline.eventCallback('onComplete', () => {
    timeline.pause();
    if (!playMode) return;
    if (!recording) {
      transform.disabled = ui.recordButton.disabled = false;
      return;
    }
    player.pause();
    stopRecording().catch(error => {
      ui.status.textContent = error.message;
    }).finally(() => {
      recording = busy = transform.disabled = ui.recordButton.disabled = false;
      viewport.classList.remove('capturing');
    });
  });

  if (playMode) {
    timeline.pause(10);
    ui.controls.prepend(transform);
    transform.addEventListener('click', () => {
      if (busy || !timeline.paused()) return;
      resetView();
      transform.disabled = ui.recordButton.disabled = true;
      timeline.play(13);
    });
    bindMosaicInteraction({
      canvas, view, getFitHeight,
      isEnabled: () => !busy && timeline.paused(),
      onSelect(x, y) {
        const col = Math.floor((x + width / 2) / cellWidth);
        const row = Math.floor(rows / 2 - y);
        if (col < 0 || col >= cols || row < 0 || row >= rows) return;
        const mosaic = timeline.time() >= duration ? mosaics.second : mosaics.first;
        ui.showPhoto(photos[mosaic.indices[row * cols + col]]);
      },
    });
  }

  function syncVisibleDetails(height, mosaic) {
    if (canvas.clientHeight / height < 132) {
      if (detailKey) tiles.updateDetail([], mosaic);
      detailKey = '';
      return;
    }
    const halfWidth = height * camera.aspect / 2;
    const left = Math.max(0, Math.floor((view.x - halfWidth + width / 2) / cellWidth));
    const right = Math.min(cols - 1, Math.floor((view.x + halfWidth + width / 2) / cellWidth));
    const top = Math.max(0, Math.floor(rows / 2 - view.y - height / 2));
    const bottom = Math.min(rows - 1, Math.floor(rows / 2 - view.y + height / 2));
    const centerCol = Math.floor((view.x + width / 2) / cellWidth);
    const centerRow = Math.floor(rows / 2 - view.y);
    const key = [left, right, top, bottom, centerCol, centerRow, mosaic === mosaics.second].join(',');
    if (key === detailKey) return;
    detailKey = key;
    const visible = [];
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        const distance = ((col - centerCol) * cellWidth) ** 2 + (row - centerRow) ** 2;
        visible.push({ index: row * cols + col, distance });
      }
    }
    visible.sort((a, b) => a.distance - b.distance);
    tiles.updateDetail(visible.slice(0, tiles.detailLimit).map(cell => cell.index), mosaic);
  }

  camera.fov = 38;
  camera.near = .0002;
  camera.updateProjectionMatrix();
  const tangent = Math.tan(degToRad(camera.fov / 2));
  stage.onFrame(() => {
    const time = timeline.time();
    const hold = playMode && !busy && timeline.paused();
    const fitHeight = getFitHeight();
    const openingHeight = Math.min(1, cellWidth / camera.aspect) * .965;
    const zoomOut = clamp((time - 3) / 7, 0, 1);
    const reveal = 1 - smoothstep(zoomOut, .26, .78);
    const dive = smoothstep(time, 10, 13) * (1 - smoothstep(time, 14.7, 17.3));
    const cloud = smoothstep(time, 15, 16.6) * (1 - smoothstep(time, 18, 20.6));
    const height = time < 3
      ? openingHeight / (1 + .03 * smoothstep(time, 0, 3))
      : (openingHeight / 1.03) * (fitHeight / (openingHeight / 1.03)) ** zoomOut;
    const framedHeight = height * (1 - .018 * dive + .086 * cloud);
    const visibleHeight = hold ? fitHeight / view.zoom : framedHeight;
    const distance = visibleHeight / (2 * tangent);
    const far = Math.max(300, distance + 100);
    if (far !== camera.far) {
      camera.far = far;
      camera.updateProjectionMatrix();
    }
    camera.position.set(hold ? view.x : heroX * reveal, hold ? view.y : heroY * reveal, distance);
    if (hold) {
      syncVisibleDetails(visibleHeight, time >= duration ? mosaics.second : mosaics.first);
    } else if (detailKey) {
      tiles.updateDetail([], mosaics.first);
      detailKey = '';
    }

    tiles.uniforms.seconds.value = time;
    tiles.uniforms.tint.value = .35 * smoothstep(zoomOut, .08, 1);
    const pulse = smoothstep(time, 21, pulsePeak) * (1 - smoothstep(time, pulsePeak, 21.94));
    tiles.uniforms.endPulse.value = pulse;
    const starOpacity = smoothstep(time, 9.88, 10.28) * (1 - smoothstep(time, 12.83, 13.38));
    if (star) {
      star.visible = starOpacity > 0 && (!hold || view.zoom < 2.6);
      star.scale.setScalar(starOpacity * (1 + .035 * Math.sin(time * 3)));
      star.children[1].rotation.z = time * .18;
    }
    sky.update(time);
    halo.visible = cloud > 0;
    halo.material.uniforms.opacity.value = cloud * .66;
    halo.material.uniforms.aspect.value = camera.aspect;
    bloomPass.enabled = time >= 3;
    bloomPass.strength = .27 + starOpacity * .18 + cloud * .56 + pulse * (textEnding ? -.18 : .37);
    caption(smoothstep(time, 10.04, 10.92) * (1 - smoothstep(time, 12.65, 13.10)));
  });
  message.remove();
  createEmbed({ stage, timeline });
  stage.start();
}

run().catch(error => {
  const message = document.querySelector('.mosaic .stage-message') ?? document.body.appendChild(document.createElement('p'));
  message.className = 'stage-message';
  message.textContent = error.message;
  console.error(error);
});
