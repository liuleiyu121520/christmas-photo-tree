import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, DynamicDrawUsage,
  Group, LineSegments, Mesh, MeshBasicMaterial, PlaneGeometry, Points, Quaternion, ShaderMaterial,
  Sprite, SpriteMaterial, SRGBColorSpace, Vector3,
} from 'three';
import { rng } from '../../engine/random.js';

const TRAIL_SECONDS = 1.2;
const TRAIL_VERTICES = 120;
const STARDUST_COUNT = 240;
const BURST_COUNT = 4;
const PARTICLES_PER_BURST = 160;
const SPOKES_PER_BURST = 24;
const TAIL_SEGMENTS = 4;
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};

function dynamicAttribute(count, size) {
  return new BufferAttribute(new Float32Array(count * size), size).setUsage(DynamicDrawUsage);
}

function glowMaterial({ points = false, color = 'vec3(1.6, .94, .31)' } = {}) {
  return new ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { resolution: { value: 900 } },
    vertexShader: `
      attribute float opacity;
      uniform float resolution;
      varying float light;
      void main() {
        light = opacity;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        ${points ? 'gl_PointSize = max(1.0, resolution * .008 * (.55 + opacity * .45));' : ''}
      }
    `,
    fragmentShader: `
      varying float light;
      void main() {
        ${points ? 'float shape = 1.0 - smoothstep(.03, .5, length(gl_PointCoord - .5));' : 'float shape = 1.0;'}
        gl_FragColor = vec4(${color}, light * shape);
      }
    `,
  });
}

function makeGeometry(count) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', dynamicAttribute(count, 3));
  geometry.setAttribute('opacity', dynamicAttribute(count, 1));
  return geometry;
}

function markUpdated(geometry) {
  geometry.attributes.position.needsUpdate = true;
  geometry.attributes.opacity.needsUpdate = true;
}

function makeHeartGlow() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0, 'rgba(255,247,220,.95)');
  gradient.addColorStop(.12, 'rgba(255,205,145,.65)');
  gradient.addColorStop(.4, 'rgba(255,150,85,.17)');
  gradient.addColorStop(1, 'rgba(255,150,85,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const material = new SpriteMaterial({
    map: texture, transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending,
    toneMapped: false,
  });
  const sprite = new Sprite(material);
  sprite.position.set(0, .5, 0);
  sprite.renderOrder = 30;

  const coreCanvas = document.createElement('canvas');
  coreCanvas.width = coreCanvas.height = 256;
  const coreContext = coreCanvas.getContext('2d');
  const coreGradient = coreContext.createRadialGradient(128, 128, 0, 128, 128, 128);
  coreGradient.addColorStop(0, 'rgba(255,255,250,1)');
  coreGradient.addColorStop(.08, 'rgba(255,246,218,.98)');
  coreGradient.addColorStop(.24, 'rgba(255,203,120,.5)');
  coreGradient.addColorStop(1, 'rgba(255,170,90,0)');
  coreContext.fillStyle = coreGradient;
  coreContext.fillRect(0, 0, 256, 256);
  coreContext.strokeStyle = 'rgba(255,247,223,.8)';
  coreContext.lineWidth = 2;
  coreContext.beginPath();
  coreContext.moveTo(128, 58);
  coreContext.lineTo(128, 198);
  coreContext.moveTo(58, 128);
  coreContext.lineTo(198, 128);
  coreContext.stroke();
  const coreTexture = new CanvasTexture(coreCanvas);
  coreTexture.colorSpace = SRGBColorSpace;
  const coreMaterial = new SpriteMaterial({
    map: coreTexture, transparent: true, depthTest: false, depthWrite: false,
    blending: AdditiveBlending, toneMapped: false,
  });
  const core = new Sprite(coreMaterial);
  core.position.copy(sprite.position);
  core.renderOrder = 31;
  return { sprite, material, texture, core, coreMaterial, coreTexture };
}

function snapshotTexture(video, photos, textures, manifest, seed, serial) {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 410;
  const context = canvas.getContext('2d');
  // 透明留边承载阴影与挂夹，让浅色画面上的拍立得也有清晰轮廓。
  context.save();
  context.shadowColor = 'rgba(0, 0, 0, .8)';
  context.shadowBlur = 14;
  context.shadowOffsetY = 6;
  context.fillStyle = '#25303c';
  context.fillRect(15, 41, 290, 351);
  context.restore();
  context.fillStyle = '#36434a';
  context.fillRect(15, 41, 290, 351);
  context.fillStyle = '#f6f1e8';
  context.fillRect(19, 45, 282, 343);
  context.fillStyle = '#102137';
  context.fillRect(29, 55, 262, 262);
  context.strokeStyle = '#f4cf85';
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(160, 8);
  context.lineTo(160, 47);
  context.stroke();
  context.fillStyle = '#694a2e';
  context.fillRect(150, 35, 20, 22);
  context.fillStyle = '#efce8d';
  context.fillRect(153, 37, 14, 16);

  let captured = false;
  if (video?.videoWidth && video?.videoHeight && video.readyState >= 2) {
    const side = Math.min(video.videoWidth, video.videoHeight);
    try {
      context.save();
      context.translate(320, 0);
      context.scale(-1, 1);
      context.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2,
        side, side, 32, 58, 256, 256);
      captured = true;
    } catch {
      captured = false;
    } finally {
      context.restore();
    }
  }
  if (!captured) {
    const random = rng(seed + serial * 7919 + 2783);
    const photo = photos[Math.floor(random() * photos.length)];
    const image = textures[photo.atlas].image;
    context.drawImage(image, photo.col * manifest.cell, photo.row * manifest.cell,
      manifest.cell, manifest.cell, 32, 58, 256, 256);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createMagic({ scene, camera, field, photos, textures, manifest, seed }) {
  const overlay = new Group();
  camera.add(overlay);

  const trailGeometry = makeGeometry(TRAIL_VERTICES * 2);
  const triangles = [];
  for (let i = 0; i < TRAIL_VERTICES - 1; i++) {
    const v = 2 * i;
    triangles.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
  }
  trailGeometry.setIndex(triangles);
  const trailMaterial = glowMaterial({ color: 'vec3(2.0, 1.15, .26)' });
  trailMaterial.side = DoubleSide;
  const trail = new Mesh(trailGeometry, trailMaterial);
  trail.frustumCulled = false;
  trail.renderOrder = 35;
  overlay.add(trail);

  const dustGeometry = makeGeometry(STARDUST_COUNT);
  const dustMaterial = glowMaterial({ points: true });
  const dust = new Points(dustGeometry, dustMaterial);
  dust.frustumCulled = false;
  dust.renderOrder = 36;
  overlay.add(dust);
  const random = rng(seed + 409);
  const dustOffsets = Array.from({ length: STARDUST_COUNT }, () => ({
    x: random() * 2 - 1,
    y: random() * 2 - 1,
    phase: random() * Math.PI * 2,
    weight: .4 + random() * .6,
  }));

  const fireworksGeometry = makeGeometry(BURST_COUNT * PARTICLES_PER_BURST);
  const fireworksMaterial = glowMaterial({ points: true, color: 'vec3(1.8, 1.02, .30)' });
  const fireworks = new Points(fireworksGeometry, fireworksMaterial);
  fireworks.frustumCulled = false;
  fireworks.renderOrder = 34;
  overlay.add(fireworks);
  const fireTailsGeometry = makeGeometry(BURST_COUNT * SPOKES_PER_BURST * TAIL_SEGMENTS * 2);
  const fireTailsMaterial = glowMaterial({ color: 'vec3(1.7, 1.15, .48)' });
  const fireTails = new LineSegments(fireTailsGeometry, fireTailsMaterial);
  fireTails.frustumCulled = false;
  fireTails.renderOrder = 33;
  overlay.add(fireTails);
  // PhotoField.raycast 只检查直接子节点，集中放在 Group 内可避免被当作照片命中。
  const effects = new Group();
  field.mesh.add(effects);
  const burstCenters = [
    [.19, .12], [.40, .09], [.64, .11], [.82, .18],
  ];
  const spokes = Array.from({ length: BURST_COUNT * SPOKES_PER_BURST }, (_, i) => ({
    angle: (i % SPOKES_PER_BURST) * Math.PI * 2 / SPOKES_PER_BURST + (random() - .5) * .12,
    length: .72 + random() * .28,
    curve: (random() - .5) * .3,
  }));
  const burstParticles = Array.from({ length: BURST_COUNT * PARTICLES_PER_BURST }, (_, i) => {
    const local = i % PARTICLES_PER_BURST;
    return {
      burst: Math.floor(i / PARTICLES_PER_BURST),
      spoke: local % SPOKES_PER_BURST,
      distance: .4 + .6 * (Math.floor(local / SPOKES_PER_BURST) + random() * .5) / 7,
      jitter: (random() - .5) * .06,
      flicker: random() * Math.PI * 2,
    };
  });

  const heartGlow = makeHeartGlow();
  effects.add(heartGlow.sprite, heartGlow.core);

  const flashGeometry = new PlaneGeometry(1, 1);
  const flashMaterial = new MeshBasicMaterial({
    color: '#ffffff', transparent: true, depthTest: false, depthWrite: false,
    toneMapped: false,
  });
  const flash = new Mesh(flashGeometry, flashMaterial);
  flash.position.z = -1.5;
  flash.renderOrder = 80;
  overlay.add(flash);

  const cardGeometry = new PlaneGeometry(1, 410 / 320);
  const cards = Array.from({ length: 7 }, () => {
    const material = new MeshBasicMaterial({
      transparent: true, depthTest: false, depthWrite: false, side: DoubleSide, toneMapped: false,
    });
    const mesh = new Mesh(cardGeometry, material);
    mesh.renderOrder = 25;
    mesh.visible = false;
    effects.add(mesh);
    return { mesh, material, texture: null, serial: null, anchor: 0, order: 0 };
  });
  let order = 0;
  const previouslyTouched = new Map();
  const parentQuaternion = new Quaternion();
  const cameraQuaternion = new Quaternion();
  const flipQuaternion = new Quaternion();
  const yAxis = new Vector3(0, 1, 0);
  const right = new Vector3();
  const up = new Vector3();
  const front = new Vector3();
  const world = new Vector3();
  const flightStart = new Vector3();
  const destination = new Vector3();

  function snapshot(video, serial) {
    let card = cards.find(item => item.serial === serial);
    if (card && serial === -1) return;
    if (!card) {
      const pool = serial === -1 ? cards.slice(0, 1) : cards.slice(1);
      card = pool.find(item => item.serial === null) ?? pool.reduce((oldest, item) => (
        item.order < oldest.order ? item : oldest
      ));
    }
    const texture = snapshotTexture(video, photos, textures, manifest, seed, serial);
    card.texture?.dispose();
    card.texture = texture;
    card.material.map = texture;
    card.material.needsUpdate = true;
    card.serial = serial;
    card.order = ++order;
    const choose = rng(seed + serial * 104729 + 1901);
    card.anchor = Math.floor(choose() * field.count);
  }

  function updateTrail(samples, resolution) {
    const visible = samples.length > 0;
    trail.visible = dust.visible = visible;
    if (!visible) return;
    const depth = 5;
    const height = 2 * depth * Math.tan(camera.fov * Math.PI / 360);
    const width = height * camera.aspect;
    const sample = (i, count) => {
      const cursor = count === 1 ? 0 : i / (count - 1) * (samples.length - 1);
      const first = samples[Math.floor(cursor)];
      const second = samples[Math.min(samples.length - 1, Math.ceil(cursor))];
      const amount = cursor - Math.floor(cursor);
      return {
        x: first.x + (second.x - first.x) * amount,
        y: first.y + (second.y - first.y) * amount,
        age: first.age + (second.age - first.age) * amount,
      };
    };
    for (let i = 0; i < TRAIL_VERTICES; i++) {
      const point = sample(i, TRAIL_VERTICES);
      const neighbor = sample(i === 0 ? 1 : i - 1, TRAIL_VERTICES);
      const dx = (point.x - neighbor.x) * width;
      const dy = (neighbor.y - point.y) * height;
      const life = clamp(1 - point.age / TRAIL_SECONDS);
      const halfWidth = height * (.0008 + .0015 * life) * (i === 0 ? -1 : 1);
      const normal = halfWidth / (Math.hypot(dx, dy) || 1);
      for (let edge = 0; edge < 2; edge++) {
        const side = 2 * edge - 1;
        trailGeometry.attributes.position.setXYZ(i * 2 + edge,
          (point.x - .5) * width - dy * normal * side,
          (.5 - point.y) * height + dx * normal * side, -depth);
        trailGeometry.attributes.opacity.setX(i * 2 + edge, Math.sqrt(life) * .94);
      }
    }
    for (let i = 0; i < STARDUST_COUNT; i++) {
      const point = sample(i, STARDUST_COUNT);
      const offset = dustOffsets[i];
      const spread = .03 + .12 * clamp(point.age / TRAIL_SECONDS);
      const x = (point.x - .5) * width + offset.x * spread;
      const y = (.5 - point.y) * height + offset.y * spread - point.age * .03;
      dustGeometry.attributes.position.setXYZ(i, x, y, -depth + .01);
      dustGeometry.attributes.opacity.setX(i, clamp(1 - point.age / TRAIL_SECONDS) * offset.weight);
    }
    trailMaterial.uniforms.resolution.value = resolution;
    dustMaterial.uniforms.resolution.value = resolution;
    markUpdated(trailGeometry);
    markUpdated(dustGeometry);
  }

  function affectPhotos(samples, positions) {
    for (const [index, original] of previouslyTouched) {
      field.setTint(index, original.tint, original.amount);
      field.setBillboard(original.billboard, index);
    }
    previouslyTouched.clear();
    if (!samples.length) return;
    const head = samples[samples.length - 1];
    for (let i = 0; i < field.count; i++) {
      const index = i * 3;
      world.fromArray(positions, index).applyMatrix4(field.mesh.matrixWorld).project(camera);
      if (Math.abs(world.x) > 1.2 || Math.abs(world.y) > 1.2 || Math.abs(world.z) > 1) continue;
      const x = (world.x + 1) / 2;
      const y = (1 - world.y) / 2;
      let closest = null;
      let best = .045 ** 2;
      for (const point of samples) {
        const dx = (x - point.x) * camera.aspect;
        const dy = y - point.y;
        const distance = dx * dx + dy * dy;
        if (distance < best) {
          best = distance;
          closest = point;
        }
      }
      if (!closest) continue;
      const progress = clamp(closest.age / .85);
      const strength = Math.sin(Math.PI * progress) * (1 - Math.sqrt(best) / .045);
      const original = field.cards[i];
      previouslyTouched.set(i, { tint: original.tint.clone(), amount: original.amount, billboard: original.billboard });
      field.setTint(i, '#fff0b8', strength * .75);
      flipQuaternion.setFromAxisAngle(yAxis, progress * Math.PI * 2);
      field.setQuaternion(i, flipQuaternion.premultiply(cameraQuaternion));
      field.setBillboard(false, i);
      const offsetX = Math.max(-.5, Math.min(.5, (head.x - closest.x) * 3)) * strength;
      const offsetY = Math.max(-.5, Math.min(.5, (closest.y - head.y) * 3)) * strength;
      positions[index] += right.x * offsetX + up.x * offsetY;
      positions[index + 1] += right.y * offsetX + up.y * offsetY;
      positions[index + 2] += right.z * offsetX + up.z * offsetY;
    }
  }

  function updateFireworks(age, resolution) {
    fireworks.visible = fireTails.visible = Number.isFinite(age) && age >= 0 && age < 2.3;
    if (!fireworks.visible) return;
    fireworksMaterial.uniforms.resolution.value = resolution;
    fireTailsMaterial.uniforms.resolution.value = resolution;
    const depth = 4.7;
    const height = 2 * depth * Math.tan(camera.fov * Math.PI / 360);
    const width = height * camera.aspect;
    // 各朵花心固定在画面上方，半径按视口限制，横竖屏均能完整显示。
    const radius = height * Math.min(.06, camera.aspect * .105);
    function rayPoint(burst, spoke, fraction, elapsed, jitter = 0) {
      const ray = spokes[burst * SPOKES_PER_BURST + spoke];
      const progress = smooth(elapsed / .8);
      const distance = radius * ray.length * progress * fraction;
      const angle = ray.angle + ray.curve * (1 - fraction) + jitter;
      return [
        (burstCenters[burst][0] - .5) * width + Math.cos(angle) * distance,
        (.5 - burstCenters[burst][1]) * height + Math.sin(angle) * distance - .009 * height * progress ** 2,
      ];
    }
    burstParticles.forEach((particle, i) => {
      const elapsed = age - particle.burst * .14;
      const visibility = clamp(elapsed / .12) * clamp((1.75 - elapsed) / .6);
      const [x, y] = rayPoint(particle.burst, particle.spoke, particle.distance, elapsed, particle.jitter);
      fireworksGeometry.attributes.position.setXYZ(i, x, y, -depth);
      fireworksGeometry.attributes.opacity.setX(i,
        visibility * (.68 + .32 * Math.sin(Math.max(0, elapsed) * 11 + particle.flicker)));
    });
    let vertex = 0;
    for (let burst = 0; burst < BURST_COUNT; burst++) {
      const elapsed = age - burst * .14;
      const visibility = clamp(elapsed / .12) * clamp((1.75 - elapsed) / .6);
      for (let spoke = 0; spoke < SPOKES_PER_BURST; spoke++) {
        for (let segment = 0; segment < TAIL_SEGMENTS; segment++) {
          for (let end = 0; end < 2; end++) {
            const fraction = .34 + .66 * (segment + end) / TAIL_SEGMENTS;
            const [x, y] = rayPoint(burst, spoke, fraction, elapsed);
            fireTailsGeometry.attributes.position.setXYZ(vertex, x, y, -depth + .01);
            fireTailsGeometry.attributes.opacity.setX(vertex, visibility * (.2 + .8 * fraction));
            vertex++;
          }
        }
      }
    }
    markUpdated(fireworksGeometry);
    markUpdated(fireTailsGeometry);
  }

  function updateCards(shots, positions) {
    cards.forEach(card => { card.mesh.visible = false; });
    const flashAge = Math.min(Infinity, ...shots.map(shot => shot.age).filter(age => age >= 0));
    flash.visible = flashAge < .22;
    if (flash.visible) {
      const height = 3 * Math.tan(camera.fov * Math.PI / 360);
      flash.scale.set(height * camera.aspect, height, 1);
      flashMaterial.opacity = .82 * (1 - flashAge / .22);
    }
    flightStart.set(0, 0, -7).applyMatrix4(camera.matrixWorld);
    field.mesh.worldToLocal(flightStart);
    for (const shot of shots) {
      const card = cards.find(item => item.serial === shot.serial);
      if (!card || shot.age < 0) continue;
      const anchor = card.anchor * 3;
      destination.fromArray(positions, anchor).addScaledVector(front, .45);
      const progress = smooth(shot.age / 1.35);
      card.mesh.position.copy(flightStart).lerp(destination, progress);
      card.mesh.quaternion.copy(cameraQuaternion);
      const size = 1.75 + (1.0 - 1.75) * progress;
      card.mesh.scale.setScalar(size);
      card.material.opacity = clamp(shot.age / .08);
      card.mesh.visible = true;
    }
  }

  function update({ time, wand = [], shots = [], fireAge = Infinity, heart = 0, positions, resolution = 900 }) {
    field.mesh.getWorldQuaternion(parentQuaternion).invert();
    camera.getWorldQuaternion(cameraQuaternion).premultiply(parentQuaternion);
    right.set(1, 0, 0).applyQuaternion(cameraQuaternion);
    up.set(0, 1, 0).applyQuaternion(cameraQuaternion);
    front.set(0, 0, 1).applyQuaternion(cameraQuaternion);
    updateTrail(wand, resolution);
    affectPhotos(wand, positions);
    updateFireworks(fireAge, resolution);
    updateCards(shots, positions);
    heartGlow.sprite.visible = heartGlow.core.visible = heart > .001;
    heartGlow.material.opacity = clamp(heart) * (.42 + .06 * Math.sin(time * 2));
    heartGlow.sprite.scale.setScalar(4.2 + .15 * Math.sin(time * 1.7));
    heartGlow.coreMaterial.opacity = clamp(heart) * (.85 + .1 * Math.sin(time * 2));
    heartGlow.core.scale.setScalar(1.15 + .06 * Math.sin(time * 1.7));
  }

  function dispose() {
    for (const [index, original] of previouslyTouched) {
      field.setTint(index, original.tint, original.amount);
      field.setBillboard(original.billboard, index);
    }
    overlay.removeFromParent();
    trailGeometry.dispose();
    trailMaterial.dispose();
    dustGeometry.dispose();
    dustMaterial.dispose();
    fireworks.removeFromParent();
    fireworksGeometry.dispose();
    fireworksMaterial.dispose();
    fireTails.removeFromParent();
    fireTailsGeometry.dispose();
    fireTailsMaterial.dispose();
    heartGlow.sprite.removeFromParent();
    heartGlow.material.dispose();
    heartGlow.texture.dispose();
    heartGlow.core.removeFromParent();
    heartGlow.coreMaterial.dispose();
    heartGlow.coreTexture.dispose();
    flashGeometry.dispose();
    flashMaterial.dispose();
    cardGeometry.dispose();
    for (const card of cards) {
      card.mesh.removeFromParent();
      card.texture?.dispose();
      card.material.dispose();
    }
    effects.removeFromParent();
  }

  return { update, snapshot, dispose };
}
