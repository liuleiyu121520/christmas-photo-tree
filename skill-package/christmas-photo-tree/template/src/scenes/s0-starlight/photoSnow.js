import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, InstancedBufferAttribute, Points, Quaternion, ShaderMaterial, Vector3,
} from 'three';
import { PhotoField } from '../../engine/PhotoField.js';
import { ease, tau } from './camera.js';

const iceDepth = -.03;
const snowColor = new Color('#a9c4ec');
const iceColor = new Color('#7fa6d6');
const vertical = new Vector3(0, 1, 0);
const horizontal = new Vector3(1, 0, 0);
const facing = new Quaternion();
const turn = new Quaternion();
const end = new Vector3();
const projected = new Vector3();
const position = new Vector3();
const star = new Vector3();
const view = new Vector3();
const tint = new Color();
const virtualStart = -3;

export function createPhotoSnow(scene, cards, spots, photos, textures, random, photoSize) {
  const rings = [[], [], []];
  for (const spot of spots) {
    const radius = Math.hypot(spot.x, spot.z);
    spot.ring = radius < 3.8 ? 0 : radius < 5 ? 1 : 2;
    rings[spot.ring].push(spot);
  }
  for (const [ring, items] of rings.entries()) {
    const order = Array.from({ length: items.length }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (let i = 0; i < items.length; i++) {
      const spot = items[i];
      const fraction = (order[i] + .5) / items.length;
      spot.impact = .4 + (2 - ring) * .6 + fraction * .6;
      spot.settle = Math.min(.4, 2.3 - spot.impact);
      spot.releaseDelay = Math.max(0, spot.impact + spot.settle - 2.03);
      spot.delay = Math.max(spot.delay, spot.branchLevel === 0 ? spot.releaseDelay : 0);
      spot.airX = random() * 1.65 - .825;
      spot.airY = .05 + random() * .91;
      spot.phase = random() * tau;
      spot.swayRate = tau / (1.5 + random());
      spot.spinRate = .85 + random() * .7;
      spot.sizeVariation = random();
      spot.spinPhase = random() * tau;
      spot.flat = new Quaternion().setFromAxisAngle(vertical, spot.angle)
        .multiply(new Quaternion().setFromAxisAngle(horizontal, -Math.PI / 2));
    }
  }

  const count = Math.min(240, spots.length);
  const snowSpots = Array.from({ length: count }, (_, i) => spots[Math.floor(i * spots.length / count)]);
  for (const spot of snowSpots) spot.snow = true;
  const fallDurations = [.60, .42, .30];
  const ordered = [...snowSpots].sort((a, b) => a.impact - b.impact);
  for (const [rank, spot] of ordered.entries()) {
    const distribution = rank * 7 % 20;
    spot.depthLayer = distribution < 11 ? 0 : distribution < 19 ? 1 : 2;
    spot.start = virtualStart + (1.9 - virtualStart) * rank / Math.max(1, count - 1);
    const lifetime = spot.impact < .70 ? [1.10, .85, .72][spot.depthLayer] : fallDurations[spot.depthLayer];
    // A sparse band of distant photos carries the pre-roll, while the others stay staggered.
    const preRoll = spot.depthLayer === 0 && rank % 5 === 0;
    spot.entry = preRoll ? spot.start : Math.max(spot.start, spot.impact - lifetime);
    const sizes = [[12, 16], [22, 30], [45, 65]];
    const [minimum, maximum] = sizes[spot.depthLayer];
    spot.scalePixels = minimum + (maximum - minimum) * spot.sizeVariation;
    const x = (rank * .61803398875 % 1) * 2 - 1;
    spot.airX = Math.sign(x) * Math.pow(Math.abs(x), 1.12) * .98;
  }

  // Keep at most 84 airborne cards plus the six foreground bokeh cards on screen.
  const pending = [...ordered].sort((a, b) => a.entry - b.entry);
  let active = [];
  while (pending.length) {
    const spot = pending.shift();
    active = active.filter(other => other.impact > spot.entry);
    if (active.length >= 84) {
      spot.entry = Math.min(...active.map(other => other.impact)) + .000001;
      pending.push(spot);
      pending.sort((a, b) => a.entry - b.entry);
    } else if (spot.entry < spot.impact) {
      active.push(spot);
    }
  }

  for (const batch of cards.batches.values()) {
    const blur = new Float32Array(batch.count);
    batch.userData.slots.forEach((index, slot) => { blur[slot] = spots[index].depthLayer === 0 ? 1.25 : 0; });
    batch.geometry.setAttribute('snowBlur', new InstancedBufferAttribute(blur, 1));
    const base = batch.material.onBeforeCompile;
    batch.material.onBeforeCompile = shader => {
      base(shader);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `
        #include <common>
        attribute float snowBlur;
        varying float vSnowBlur;
      `).replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vSnowBlur = snowBlur;
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
        #include <common>
        varying float vSnowBlur;
      `).replace(
        'texture(map, atlasUv, photoBlur * vPaint.a).rgb',
        'texture(map, atlasUv, photoBlur * vPaint.a + (1. - vPaint.a) * vSnowBlur).rgb',
      );
    };
  }
  const foreground = new PhotoField({ photos, textures, count: 6, size: photoSize, blur: 5 });
  foreground.setBillboard(true);
  foreground.mesh.renderOrder = 26;
  scene.add(foreground.mesh);
  const near = Array.from({ length: 6 }, (_, i) => ({
    x: (i % 2 ? 1 : -1) * (.80 + random() * .27),
    y: -.1 + random() * 1.25,
    pixels: 80 + random() * 60,
    phase: random() * tau,
    rate: .075 + random() * .045,
  }));
  for (let i = 0; i < near.length; i++) {
    foreground.setOpacity(i, .25);
    foreground.setTint(i, snowColor, .30);
  }
  foreground.update(0);
  for (const batch of foreground.batches.values()) {
    const base = batch.material.onBeforeCompile;
    batch.material.onBeforeCompile = shader => {
      base(shader);
      shader.fragmentShader = shader.fragmentShader.replace(
        'diffuseColor.rgb *= mix(photo, vPaint.rgb, vPaint.a);',
        `
          vec2 soft = (vMapUv - .5) * 2.;
          float distanceToEdge = .5 - max(abs(vMapUv.x - .5), abs(vMapUv.y - .5));
          float defocus = exp(-dot(soft, soft) * 2.8) * smoothstep(0., .16, distanceToEdge);
          diffuseColor.rgb *= mix(photo, vPaint.rgb, vPaint.a);
          diffuseColor.a *= defocus;
        `,
      );
    };
  }

  const particlesPerRipple = 12;
  const starts = new Float32Array(count * particlesPerRipple * 3);
  const particle = new Float32Array(count * particlesPerRipple * 2);
  for (let i = 0; i < count; i++) {
    const spot = snowSpots[i];
    for (let j = 0; j < particlesPerRipple; j++) {
      const p = i * particlesPerRipple + j;
      starts.set([spot.x, .025, spot.z], p * 3);
      particle.set([spot.impact, (j + random() * .36) * tau / particlesPerRipple], p * 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(starts, 3));
  geometry.setAttribute('wave', new BufferAttribute(particle, 2));
  const uniforms = { time: { value: 0 }, pixelHeight: { value: 1080 } };
  const material = new ShaderMaterial({
    uniforms, transparent: true, blending: AdditiveBlending, depthWrite: false,
    vertexShader: `
      attribute vec2 wave;
      uniform float time, pixelHeight;
      varying float alpha;
      void main() {
        float t = clamp((time-wave.x)/.6,0.,1.);
        vec3 p = position + vec3(cos(wave.y),0.,sin(wave.y)) * ${(photoSize * 1.5).toFixed(6)} * t;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
        gl_PointSize = max(1., 2.3 * pixelHeight/1080.);
        alpha = step(wave.x,time)*sin(t*3.14159265)*.55;
      }
    `,
    fragmentShader: `
      varying float alpha;
      void main() {
        vec2 d = gl_PointCoord - .5;
        gl_FragColor = vec4(.70,.85,1.,alpha*exp(-dot(d,d)*8.));
      }
    `,
  });
  const ripples = new Points(geometry, material);
  ripples.frustumCulled = false;
  ripples.renderOrder = 4;
  scene.add(ripples);

  function update(time, landing, camera, starWorld, height) {
    uniforms.time.value = time;
    uniforms.pixelHeight.value = height;
    ripples.visible = time >= .4 && time < 2.8;
    foreground.mesh.visible = time < 2.3;
    if (!camera) return false;
    if (time >= landing || time >= 7.6) return true;

    if (time >= 2.3) {
      for (const spot of spots) {
        const elapsed = time - (2.03 + (landing - 3.08) * spot.branchLevel / 9 + spot.delay);
        const charge = ease(elapsed / .15);
        cards.positions[spot.index * 3] = spot.x;
        cards.positions[spot.index * 3 + 1] = iceDepth + .082 * charge;
        cards.positions[spot.index * 3 + 2] = spot.z;
        cards.setQuaternion(spot.index, spot.flat);
        cards.setScale(spot.index, 1);
        cards.setTint(spot.index, iceColor, 1);
        cards.setOpacity(spot.index, .35 * (1 + .7 * charge) * (1 - ease((elapsed - .15) / .061)));
      }
      cards.matrixDirty = true;
      cards.update(0);
      return true;
    }

    const tangent = Math.tan(camera.fov * Math.PI / 360);
    const aspect = camera.aspect;
    star.copy(starWorld ?? end.set(0, 1.8, 0)).project(camera);
    for (const spot of spots) {
      const release = 2.03 + (landing - 3.08) * spot.branchLevel / 9 + spot.delay;
      const charge = ease((time - release) / .15);
      const fractured = ease((time - release - .15) / .061);
      const frozen = ease((time - spot.impact) / spot.settle);
      const remaining = Math.max(0, Math.min(1, (spot.impact - time) / (spot.impact - (spot.entry ?? virtualStart))));
      const airborne = time < spot.impact && spot.snow;
      const flattens = ease((spot.impact - time) / .30);

      end.set(spot.x, iceDepth, spot.z);
      projected.copy(end).project(camera);
      const cameraDepth = Math.max(1, -view.copy(end).applyMatrix4(camera.matrixWorldInverse).z);
      const depthFactor = [1.22, 1., .78][spot.depthLayer ?? 0];
      const airborneDepth = position.set(0, 0, -cameraDepth * depthFactor).applyMatrix4(camera.matrixWorld).project(camera).z;
      const initialX = Math.max(-.96, Math.min(.96, projected.x * .22 + spot.airX * .78));
      const initialY = aspect < 1 && spot.depthLayer !== 0 ? Math.min(.70, spot.airY) : spot.airY;
      position.set(initialX, initialY, airborneDepth).unproject(camera);
      position.lerp(end, 1 - remaining);
      const sway = .20 * Math.sin(spot.phase + time * spot.swayRate) * remaining * flattens;
      position.x += sway;
      position.y += .082 * charge;
      position.z += sway * .26;
      if (!airborne) position.lerp(end, 1 - charge);
      if (time >= spot.impact) position.y = iceDepth * frozen + .082 * charge;
      cards.positions[spot.index * 3] = position.x;
      cards.positions[spot.index * 3 + 1] = position.y;
      cards.positions[spot.index * 3 + 2] = position.z;

      const spin = spot.spinPhase + (time - virtualStart) * spot.spinRate;
      facing.copy(camera.quaternion).multiply(turn.setFromAxisAngle(vertical, spin)).slerp(spot.flat, 1 - flattens);
      cards.setQuaternion(spot.index, facing);
      const depth = Math.max(1, -view.copy(position).applyMatrix4(camera.matrixWorldInverse).z);
      const visibleScale = (spot.scalePixels ?? 12) / 1080 * depth * 2 * tangent / photoSize;
      cards.setScale(spot.index, 1 + (visibleScale - 1) * flattens);
      cards.setTint(spot.index, tint.copy(snowColor).lerp(iceColor, frozen), frozen);
      const baseOpacity = [.55, .85, .90][spot.depthLayer ?? 0];
      const entered = ease((time - (spot.entry ?? 0)) / .12);
      let opacity = (baseOpacity + .1 * Math.pow(Math.max(0, Math.cos(spin)), 24)) * (1 - frozen) * entered + .35 * frozen;
      opacity *= (1 + .7 * charge) * (1 - fractured);
      if (!spot.snow) opacity = 0;

      if (time < 2.3 && starWorld) {
        projected.copy(position).project(camera);
        const dx = (projected.x - star.x) * aspect;
        const dy = projected.y - star.y;
        const distance = Math.hypot(dx, dy);
        opacity *= ease((distance - (160 + 1.42 * (spot.scalePixels ?? 0)) / 1080) / (24 / 1080));
      }
      cards.setOpacity(spot.index, opacity);
    }
    cards.matrixDirty = true;
    cards.update(0);

    if (foreground.mesh.visible) {
      const depth = 5;
      const viewHeight = depth * 2 * tangent;
      const projectedDepth = position.set(0, 0, -depth).applyMatrix4(camera.matrixWorld).project(camera).z;
      for (const [i, flake] of near.entries()) {
        const x = flake.x + .035 * Math.sin(time * .6 + flake.phase);
        const y = (aspect < 1 ? Math.min(.68, flake.y) : flake.y) - time * flake.rate;
        position.set(x, y, projectedDepth).unproject(camera);
        foreground.positions.set([position.x, position.y, position.z], i * 3);
        foreground.setRotation(i, .11 * Math.sin(time * .7 + flake.phase));
        foreground.setScale(i, flake.pixels / 1080 * viewHeight / photoSize);
        foreground.setOpacity(i, .25 * (1 - ease((time - 1.95) / .35)));
      }
      foreground.matrixDirty = true;
      foreground.update(0, camera);
    }
    return true;
  }
  return { update };
}
