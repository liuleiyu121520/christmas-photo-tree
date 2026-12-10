import {
  AdditiveBlending, CanvasTexture, Color, MathUtils, Mesh, MeshBasicMaterial,
  Quaternion, Sprite, SpriteMaterial, TubeGeometry, Vector3,
} from 'three';
import { PhotoField } from '../../engine/PhotoField.js';
import { rng } from '../../engine/random.js';
import { prepareCardLighting } from './card-material.js';
import { samplePhotos } from './route.js';

const { clamp, smoothstep } = MathUtils;
const up = new Vector3(0, 1, 0);
const forward = new Vector3(0, 0, -1);
const right = new Vector3(1, 0, 0);
const screenUp = new Vector3(0, 1, 0);
const turn = Math.PI * 12;
const segments = 720;
const radialSegments = 8;

function calendarMonth(photo) {
  const date = new Date(photo.date ?? NaN);
  return Number.isFinite(date.getTime()) ? date.getUTCMonth() : null;
}

function selectedPhotos(photos, hero) {
  const selected = samplePhotos(photos);
  if (hero && !selected.some(photo => photo.id === hero.id)) {
    const heroMonth = calendarMonth(hero);
    const candidate = selected.findIndex(photo => calendarMonth(photo) === heroMonth);
    selected[candidate < 0 ? selected.length - 1 : candidate] = hero;
  }
  return selected.sort((a, b) => {
    const monthA = calendarMonth(a);
    const monthB = calendarMonth(b);
    if (monthA === null) return monthB === null ? 0 : 1;
    if (monthB === null) return -1;
    return monthA - monthB || new Date(a.date) - new Date(b.date);
  });
}

function tipTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(48, 48, 0, 48, 48, 48);
  gradient.addColorStop(0, 'rgba(255,253,236,1)');
  gradient.addColorStop(.12, 'rgba(255,228,164,.9)');
  gradient.addColorStop(.38, 'rgba(238,167,75,.3)');
  gradient.addColorStop(1, 'rgba(238,167,75,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 96, 96);
  return new CanvasTexture(canvas);
}

export function createCalendar(scene, { photos, textures, curve, seed = 2026, hero }) {
  const random = rng(seed + 931);
  const ordered = selectedPhotos(photos, hero);
  const counts = Array(12).fill(0);
  const photoMonths = ordered.map((photo, index) => {
    const month = calendarMonth(photo) ?? Math.min(11, Math.floor(index / ordered.length * 12));
    counts[month]++;
    return month;
  });
  const firstYear = ordered.find(photo => Number.isFinite(new Date(photo.date ?? NaN).getTime()));
  const year = firstYear ? new Date(firstYear.date).getUTCFullYear() : 2026;
  const months = Array.from({ length: 12 }, (_, index) => ({
    number: index + 1,
    label: `${year} · ${String(index + 1).padStart(2, '0')}`,
    progress: index / 12,
  }));

  const ribbonGeometry = new TubeGeometry(curve, segments, .025, radialSegments, false);
  ribbonGeometry.setDrawRange(0, 0);
  const ribbon = new Mesh(ribbonGeometry, new MeshBasicMaterial({
    color: '#f3d9a4', transparent: true, opacity: .95, depthWrite: false,
  }));
  scene.add(ribbon);
  // TubeGeometry 以等弧长采样。先把匀角参数转换成弧长，才能让笔头贴住末端。
  const lengths = curve.getLengths();
  const totalLength = lengths[lengths.length - 1];
  const tip = new Sprite(new SpriteMaterial({
    map: tipTexture(), color: '#ffe1a1', transparent: true,
    blending: AdditiveBlending, depthWrite: false,
  }));
  tip.scale.setScalar(.58);
  tip.frustumCulled = false;
  scene.add(tip);

  const cards = new PhotoField({ photos: ordered, textures, size: .55, border: .02 });
  const layout = new Float32Array(ordered.length * 3);
  const motionLayout = new Float32Array(layout.length);
  const cardProgress = new Float32Array(ordered.length);
  const starts = new Float32Array(ordered.length);
  const sides = new Float32Array(ordered.length);
  const heights = new Float32Array(ordered.length);
  const phases = new Float32Array(ordered.length);
  const faces = [];
  const seen = Array(12).fill(0);
  const point = new Vector3();
  const outward = new Vector3();
  for (let i = 0; i < ordered.length; i++) {
    const month = photoMonths[i];
    const rank = seen[month]++;
    const inMonth = (rank + .5) / counts[month];
    const progress = (month + inMonth) / 12;
    const s = curve.getUtoTmapping(progress);
    const angle = turn * s;
    outward.set(Math.sin(angle), 0, Math.cos(angle));
    curve.getPoint(s, point).addScaledVector(outward, .05);
    point.y += .33;
    point.toArray(layout, i * 3);
    cardProgress[i] = progress;
    faces.push(new Quaternion().setFromAxisAngle(up, angle));
    cards.setQuaternion(i, faces[i]);
    starts[i] = 10.5 + month * .182 + inMonth * .012;
    sides[i] = i % 2 ? 1 : -1;
    heights[i] = random() * 1.55 - .75;
    phases[i] = random() * Math.PI * 2;
  }
  cards.setPositions(layout);
  const lightCards = prepareCardLighting(cards);
  scene.add(cards.mesh);

  const eyeDirection = new Vector3();
  const eyeRight = new Vector3();
  const eyeUp = new Vector3();
  const target = new Vector3();
  const start = new Vector3();
  const flutter = new Quaternion();
  const face = new Quaternion();
  const paleGold = new Color('#fff1cc');
  const magnifications = new Float32Array(ordered.length);
  const highlights = new Float32Array(ordered.length);
  let lastTime = -Infinity;
  let lastOpacity = 1;
  let wasFlying = false;

  function update({ time, progress, closeup = 0, reveal = 0, heroIsolation = 0, threshold = .8, camera }) {
    const writing = clamp((time - 8.5) / 2, 0, 1);
    const lengthIndex = writing * (lengths.length - 1);
    const index = Math.floor(lengthIndex);
    const next = Math.min(index + 1, lengths.length - 1);
    const distance = MathUtils.lerp(lengths[index], lengths[next], lengthIndex - index);
    const drawnSegments = Math.floor(distance / totalLength * segments);
    ribbon.visible = time >= 8.5 && heroIsolation < 1;
    ribbon.material.opacity = .95 * (1 - heroIsolation);
    ribbonGeometry.setDrawRange(0, drawnSegments * radialSegments * 6);
    tip.visible = time >= 8.5 && time < 10.85;
    if (tip.visible) {
      curve.getPointAt(drawnSegments / segments, tip.position);
      tip.material.opacity = 1 - smoothstep(time, 10.5, 10.85);
    }

    const cardsVisible = time >= 10.5;
    cards.mesh.visible = cardsVisible;
    if (!cardsVisible) {
      lastTime = time;
      return;
    }

    const flying = time < 13;
    if (flying && camera) {
      eyeDirection.copy(forward).applyQuaternion(camera.quaternion);
      eyeRight.copy(right).applyQuaternion(camera.quaternion);
      eyeUp.copy(screenUp).applyQuaternion(camera.quaternion);
      for (let i = 0; i < ordered.length; i++) {
        const arrival = smoothstep(time, starts[i], starts[i] + .45);
        target.fromArray(layout, i * 3);
        const distance = camera.position.distanceTo(target);
        const viewHeight = 2 * Math.tan(MathUtils.degToRad(camera.fov) / 2) * distance;
        start.copy(camera.position)
          .addScaledVector(eyeDirection, distance)
          .addScaledVector(eyeRight, sides[i] * viewHeight * camera.aspect * .69)
          .addScaledVector(eyeUp, heights[i] * viewHeight * .42);
        point.lerpVectors(start, target, arrival);
        const drift = Math.sin(Math.PI * arrival);
        point.addScaledVector(eyeUp, drift * Math.sin(time * 5 + phases[i]) * .19);
        point.toArray(motionLayout, i * 3);
        flutter.setFromAxisAngle(up, (1 - arrival) * (Math.PI * 3 + .25 * Math.sin(time * 8 + phases[i])));
        face.copy(faces[i]).multiply(flutter);
        cards.setQuaternion(i, face);
        cards.setOpacity(i, smoothstep(time, starts[i], starts[i] + .08));
      }
      cards.setPositions(motionLayout);
      wasFlying = true;
    } else if (wasFlying || lastTime < 10.5) {
      cards.setPositions(layout);
      for (let i = 0; i < ordered.length; i++) {
        cards.setQuaternion(i, faces[i]);
        cards.setOpacity(i, 1);
      }
      wasFlying = false;
    }

    const opacity = 1 - Math.max(reveal, heroIsolation);
    if (opacity !== lastOpacity) {
      cards.setOpacity(opacity);
      lastOpacity = opacity;
    }
    const activeRide = smoothstep(time, 13, 13.5) * (1 - smoothstep(time, 24, 24.35));
    let waveCenter = -1;
    if (time >= 27 && time < 30) waveCenter = (time - 27) / 2.2;
    if (time >= 30 && (time - 30) % 10 < 2.2) waveCenter = ((time - 30) % 10) / 2.2;
    for (let i = 0; i < ordered.length; i++) {
      const delta = (cardProgress[i] - progress) * Math.max(32, ordered.length - 1) * 1.45;
      const passing = Math.exp(-delta * delta) * activeRide;
      const wave = Math.max(0, 1 - Math.abs(cardProgress[i] - waveCenter) / .065);
      const growth = Math.fround(passing * .27);
      const tint = Math.fround(Math.max(passing * .10, wave * .15));
      if (magnifications[i] !== growth) {
        magnifications[i] = growth;
        cards.setScale(i, 1 + growth);
      }
      if (highlights[i] !== tint) {
        highlights[i] = tint;
        cards.setTint(i, paleGold, tint);
      }
    }
    lightCards(closeup, threshold, reveal);
    cards.update(0);
    lastTime = time;
  }

  return { cards, ordered, months, progresses: cardProgress, update };
}
