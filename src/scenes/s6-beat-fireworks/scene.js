import {
  BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Mesh, MeshBasicMaterial,
  PlaneGeometry, SRGBColorSpace, MathUtils,
} from 'three';
import { addAurora, addIceLake, addMountains, addSnow, addStarSky, addTreeStar } from '../../engine/environment.js';
import { cone, textPoints } from '../../engine/layouts.js';
import { PhotoField } from '../../engine/PhotoField.js';
import { rng } from '../../engine/random.js';
import { iceWhite, makeGlow, makePhotoSparks, warmWhite } from './particles.js';
import { ascent, capacity, flight, height, lakeY, lifetime, rocketPosition } from './show.js';

export const treeCount = 200;
const { clamp, lerp, smoothstep } = MathUtils;
const font = '900 150px Arial, "PingFang SC", "Noto Sans SC", sans-serif';

function addSnowcaps(mountains) {
  mountains.children.slice().forEach((ridge, layer) => {
    ridge.material.color.set(layer ? '#1d2d4b' : '#121e37');
    const vertices = ridge.geometry.attributes.position.array;
    const snow = [];
    for (let i = 0; i < vertices.length; i += 18) {
      const ax = vertices[i] * .9995, ay = vertices[i + 1], az = vertices[i + 2] * .9995;
      const bx = vertices[i + 6] * .9995, by = vertices[i + 7], bz = vertices[i + 8] * .9995;
      const base = layer ? -5.7 : -7.7;
      const an = Math.min(ay, base + Math.sin(i * .072) * .64);
      const bn = Math.min(by, base + Math.sin((i + 18) * .072) * .64);
      snow.push(ax, ay, az, ax, an, az, bx, by, bz, bx, by, bz, ax, an, az, bx, bn, bz);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(snow), 3));
    mountains.add(new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide, color: layer ? '#576b8c' : '#394e72' })));
  });
}

function makeLine(scene, value, fallback, count, seed, y, width, lineHeight) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 260;
  const context = canvas.getContext('2d');
  context.font = font;
  const text = value.trim() || fallback;
  const metrics = context.measureText(text);
  const height = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
  const glyphWidth = Math.min(1000, metrics.width);
  let points;
  try {
    points = textPoints({ text, count, width: glyphWidth, height, font, seed, stratify: true });
  } catch {
    if (text === fallback) throw new Error('无法绘制结尾祝福文字。');
    return makeLine(scene, fallback, fallback, count, seed, y, width, lineHeight);
  }
  context.textAlign = 'center';
  context.fillStyle = '#aabfd8';
  context.fillText(text, 512, (260 + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2, 1000);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const material = new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0 });
  const support = new Mesh(new PlaneGeometry(), material);
  support.renderOrder = 6;
  scene.add(support);
  return {
    points, y,
    layout(stageWidth, pan, reveal) {
      const fit = Math.min(stageWidth * width / glyphWidth, lineHeight / height);
      support.scale.set(fit * canvas.width, fit * canvas.height, 1);
      support.position.set(pan, y, -.16);
      support.visible = reveal > 0;
      material.opacity = reveal * .55;
      return fit;
    },
  };
}

export function makeScene(stage, { photos, textures }, params) {
  const { camera, scene } = stage;
  const distance = 32;
  camera.fov = MathUtils.radToDeg(2 * Math.atan(height / (2 * distance)));
  camera.updateProjectionMatrix();
  const sky = addStarSky(scene, { seed: params.seed, top: '#070918', horizon: '#141c43' });
  const aurora = addAurora(scene);
  const mountains = addMountains(scene, { seed: params.seed + 7, radius: 50, y: -10 });
  mountains.position.y = 3.25;
  addSnowcaps(mountains);
  const lake = addIceLake(scene, { y: lakeY, size: 96 });
  lake.object.position.z = -11;
  const snow = addSnow(scene, { count: 470, seed: params.seed + 2, width: 40, height: 22, depth: 33, speed: .46 });
  const star = addTreeStar(scene, { radius: .16, color: '#ffde98' });
  star.children[0].material.color.set('#ffedc6');
  star.children[1].material.uniforms.hue.value.multiplyScalar(.48);
  star.children[1].scale.setScalar(.56);

  const tree = new PhotoField({ photos, textures, count: treeCount, size: .275, border: .013 });
  tree.setBillboard(true);
  tree.mesh.position.set(0, lakeY + 1.82, 0);
  scene.add(tree.mesh);
  const layout = cone({ count: treeCount, height: 3.62, radius: 1.37, seed: params.seed + 6 });
  for (let i = 0; i < layout.length; i += 3) {
    const taper = .5 - layout[i + 1] / 3.62;
    const narrowed = taper ** .58;
    layout[i] *= narrowed;
    layout[i + 1] = 3.62 * (.5 - taper * narrowed);
    layout[i + 2] *= narrowed;
  }
  tree.setPositions(layout);
  const random = rng(params.seed + 922);
  const bulbs = [];
  for (let i = 0; i < treeCount; i++) {
    tree.setScale(i, .78 + random() * .52);
    tree.setRotation(i, (random() - .5) * .32);
    if (i % 6 === 0) bulbs.push({ index: i, phase: random() * Math.PI * 2 });
  }

  const sparkField = makePhotoSparks(scene, photos, textures, rng(params.seed + 126));
  const lights = makeGlow(scene, 720);
  const reflections = makeGlow(scene, 48, true);
  const lines = [
    makeLine(scene, params.text, 'MERRY CHRISTMAS', 232, params.seed + 630, 1.75, .84, 1.42),
    makeLine(scene, params.name, '2026', 68, params.seed + 637, -.03, .61, .62),
  ];

  function render(time, events, accent, dt, cinematic) {
    const width = height * camera.aspect;
    let shake = 0;
    for (const burst of events) {
      const age = time - burst.time;
      if (burst.kind !== 'normal' && age >= 0 && age <= .35) {
        shake += Math.sin(age * 54) * (1 - age / .35) ** 2 * .083;
      }
    }
    const pan = width * .03 * Math.sin(time * .1);
    camera.position.set(pan + shake, shake * .32, distance);
    camera.updateMatrixWorld();
    sky.update(time);
    aurora.update(time);
    lake.update(time);
    snow.update(time);
    mountains.scale.x = Math.max(1, camera.aspect);

    const treeX = -width * (camera.aspect < 1 ? .275 : .265);
    tree.mesh.position.x = treeX;
    star.position.set(treeX, lakeY + 3.77, 0);
    star.scale.setScalar(1 + .12 * accent);
    for (const { index, phase } of bulbs) {
      const gleam = .1 + Math.max(0, Math.sin(time * 2.25 + phase)) * .2;
      tree.setTint(index, warmWhite, gleam + .27 * accent);
    }
    tree.update(dt, camera);

    lights.reset(time);
    reflections.reset(time);
    sparkField.reset();
    reflections.add(treeX, lakeY + .018, 5.1, 3.4, 13, iceWhite, .17 + accent * .12);
    for (const { index, phase } of bulbs) {
      const i = index * 3;
      const color = index % 4 ? warmWhite : iceWhite;
      const power = Math.max(0, .5 + .5 * Math.sin(time * 2.4 + phase));
      const size = .085 + power * .11;
      lights.add(treeX + tree.positions[i], tree.mesh.position.y + tree.positions[i + 1],
        tree.positions[i + 2] + .13, size, size, color, .48 + power * .5 + accent * .27);
    }

    const finalReveal = cinematic ? smoothstep(time, 25.55, 26.86) : 0;
    const titleFits = lines.map(line => line.layout(width, pan, finalReveal));
    let visibleSparks = 0;
    // 先绘制结尾和较新的烟花，对象池满时保留正在炸开的部分。
    for (let eventIndex = events.length - 1; eventIndex >= 0; eventIndex--) {
      const burst = events[eventIndex];
      const age = time - burst.time;
      if (age < -ascent || (burst.kind !== 'final' && age >= lifetime)) continue;
      const x = burst.x * width;
      const y = (burst.y - .5) * height;
      if (age < 0) {
        const progress = 1 + age / ascent;
        for (let i = 8; i >= 0; i--) {
          const point = progress - i * .043;
          if (point < 0) continue;
          const [px, py, pz] = rocketPosition(burst, x, y, point);
          const size = i ? .22 - i * .019 : .29;
          lights.add(px, py, pz, size, size, i ? burst.color : iceWhite, i ? (9 - i) / 11 : 1.3);
        }
        continue;
      }

      const fade = Math.max(0, 1 - age / 1.62);
      if (fade > 0) {
        const flash = Math.exp(-age * 7);
        lights.add(x, y, burst.depth, .85 + age * 2.9, .85 + age * 2.9, burst.color, flash * .64);
        reflections.add(x, lakeY + .024, 6 + y * 1.36, 2.8 + age * 1.5, 15, burst.color, fade * .63);
      }

      const heart = burst.kind === 'heart';
      const final = burst.kind === 'final';
      const life = heart ? clamp((age - 1.42) / 1.13, 0, 1) : clamp(age / 1.8, 0, 1);
      if (life >= 1 && !final) continue;
      const motion = flight(heart ? Math.max(0, age - 1.42) : Math.min(age, 1.8));
      const shape = 1 - (1 - clamp(age / .42, 0, 1)) ** 3;
      const radius = Math.min(width * .205, 2.38);
      let alpha = 1 - life ** 1.13;
      const depth = burst.depth;

      for (const [i, spark] of burst.sparks.entries()) {
        if (visibleSparks === capacity) break;
        let px = x + spark.vx * motion.travel;
        let py = y + spark.vy * motion.travel + motion.fall;
        let pz = depth + spark.vz * motion.travel;
        const power = .65 + .35 * Math.sin(time * 4.8 + spark.phase);
        let size = (heart ? .22 : .35) * spark.scale * (1 - life * .6);
        let spin = spark.spin * (age * .65 + .16);
        let color = burst.color;
        if (heart) {
          px = x + spark.hx * radius * shape + spark.vx * motion.travel * .27;
          py = y + spark.hy * radius * shape + motion.fall + spark.vy * motion.travel * .27;
          pz = depth + spark.vz * (.075 * shape + .18 * motion.travel);
          size *= .64 + .36 * shape;
        }
        if (final) {
          const assemble = smoothstep(time, 25 + spark.delay, 26.83 + spark.delay * .4);
          const lineIndex = i < 232 ? 0 : 1;
          const line = lines[lineIndex];
          const point = (lineIndex ? i - 232 : i) * 3;
          const fit = titleFits[lineIndex];
          px = lerp(px, pan + line.points[point] * fit, assemble);
          py = lerp(py, line.y + line.points[point + 1] * fit, assemble);
          pz = lerp(pz, .02 + .1 * spark.scale, assemble);
          const tileSize = clamp(fit * 15, .06, .16);
          size = lerp(.28 * spark.scale, tileSize * spark.scale * (.91 + .09 * power), assemble);
          spin *= 1 - assemble;
          alpha = lerp(.88, .78 + power * .22, assemble);
          color = lineIndex ? warmWhite : iceWhite;
        }
        sparkField.add(px, py, pz, size, spin, color, alpha);
        visibleSparks++;

        if (!final && i % 3 === 0 && age < .74) {
          const glint = .078 + .07 * power;
          lights.add(px - spark.vx * .033, py - spark.vy * .033, pz - .04,
            glint, glint, burst.color, alpha * (.47 + power * .32));
        }
      }
    }
    sparkField.update();
    lights.update();
    reflections.update();
    return visibleSparks;
  }

  return { render };
}
