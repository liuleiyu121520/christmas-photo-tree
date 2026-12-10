import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedBufferAttribute,
  InstancedMesh, Matrix4, PlaneGeometry, Points, Quaternion, ShaderMaterial, SRGBColorSpace,
  Texture, Vector3,
} from 'three';
import { assetUrl } from '../../engine/params.js';
import { ease, tau, treeHeight, treeRadius } from './camera.js';

const rings = [
  { count: 24, height: .18, radius: 1.25, tilt: 6, speed: 18, size: 1 },
  { count: 36, height: .38, radius: 1.55, tilt: -9, speed: -12, size: .8 },
  { count: 60, height: .08, radius: 1.95, tilt: 4, speed: 8, size: .6 },
];
const cardCount = rings.reduce((total, ring) => total + ring.count, 0);
const permanentStart = 84;
const rearRenderOrder = -.25;
const radians = Math.PI / 180;
const openingCameraAngle = Math.PI / 2 - (-.35 + (38.6 + 4 * 5) * radians);
const ringBearing = -.35 + (38.6 + 4 * 7) * radians;
const ellipseForward = new Vector3(Math.sin(ringBearing), 0, Math.cos(ringBearing));
const ellipseSide = new Vector3(Math.cos(ringBearing), 0, -Math.sin(ringBearing));
const clamp = value => Math.max(0, Math.min(1, value));
const localUp = new Vector3(0, 1, 0);
const faceMatrix = new Matrix4();
const scale = new Vector3();
const position = new Vector3();
const worldTarget = new Vector3();
const direction = new Vector3();
const right = new Vector3();
const up = new Vector3();
const forward = new Vector3();
const origin = new Vector3();
const near = new Vector3();
const behind = new Vector3();
const eye = new Vector3();
const rotation = new Quaternion();
const flutter = new Quaternion();
const wobbleAxis = new Vector3(0, 1, 0);
const center = new Vector3();
const ellipsePoint = new Vector3();
const ellipseNormal = new Vector3();
const screenPoint = new Vector3();
const transform = new Matrix4();

function makeBatch(texture, capacity) {
  const geometry = new PlaneGeometry(1, 1);
  geometry.setAttribute('tile', new InstancedBufferAttribute(new Float32Array(capacity * 4), 4));
  geometry.setAttribute('appearance', new InstancedBufferAttribute(new Float32Array(capacity * 4), 4));
  const material = new ShaderMaterial({
    uniforms: { image: { value: texture }, orderedDepth: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    vertexShader: `
      attribute vec4 tile, appearance;
      varying vec4 vTile, vAppearance;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vTile = tile;
        vAppearance = appearance;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D image;
      uniform float orderedDepth;
      varying vec4 vTile, vAppearance;
      varying vec2 vUv;
      float roundedBox(vec2 p, vec2 b, float r) {
        vec2 q = abs(p) - b + r;
        return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
      }
      void main() {
        vec2 card = (vUv - .5) / .90;
        float shape = 1. - smoothstep(-.003, .004, roundedBox(card, vec2(.5), .03));
        float shadow = (1. - smoothstep(.0, .055, roundedBox(card - vec2(.012, -.018), vec2(.5), .03))) * .14;
        vec2 photoUv = (card + vec2(.5, .5) - vec2(.025, .06)) / vec2(.95, .915);
        float inside = step(0.,photoUv.x) * step(photoUv.x,1.) * step(0.,photoUv.y) * step(photoUv.y,1.);
        if (!gl_FrontFacing) photoUv.x = 1. - photoUv.x;
        vec2 uv = vTile.xy + clamp(photoUv, .003, .997) * vTile.zw;
        vec3 photograph = texture2D(image, uv, vAppearance.y).rgb;
        vec3 paper = vec3(.55, .61, .66);
        float sweep = exp(-pow((photoUv.x + photoUv.y * .22 - vAppearance.z) * 17., 2.));
        photograph += vec3(.09,.10,.11) * sweep * vAppearance.w;
        vec3 ink = mix(paper, photograph, inside);
        ink *= mix(.55, 1., clamp(1. - vAppearance.y, 0., 1.));
        float alpha = shape * vAppearance.x;
        float coverage = max(alpha, shadow * vAppearance.x);
        if (orderedDepth > .5 && coverage < .015) discard;
        gl_FragColor = vec4(mix(vec3(.012,.018,.030), ink, shape), coverage);
      }
    `,
  });
  const mesh = new InstancedMesh(geometry, material, capacity);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.name = 'S0 photo orbit';
  return mesh;
}

async function prepareMedium(photo) {
  if (!photo.medium || typeof createImageBitmap !== 'function') return null;
  const response = await fetch(assetUrl(photo.medium));
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) return null;
  const blob = await response.blob();
  const aspect = Number.isFinite(Number(photo.aspect)) && photo.aspect > 0 ? Number(photo.aspect) : 1;
  const width = Math.max(1, Math.round(512 * Math.min(1, aspect)));
  const height = Math.max(1, Math.round(512 * Math.min(1, 1 / aspect)));
  const bitmap = await createImageBitmap(blob, { resizeWidth: width, resizeHeight: height, resizeQuality: 'high', imageOrientation: 'flipY' });
  const texture = new Texture(bitmap);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function ringPosition(out, ring, slot, time, portrait, ringEmphasis) {
  const angle = tau * (slot + .5) / ring.count + ring.speed * radians * Math.max(0, time - 13) + .32;
  const radius = treeRadius * ring.radius;
  const tilt = ring.tilt * radians;
  out.set(Math.cos(angle) * radius, treeHeight * ring.height + Math.sin(angle) * radius * Math.sin(tilt),
    Math.sin(angle) * radius * Math.cos(tilt));
  if (ring === rings[0] && ringEmphasis > 0) {
    const major = portrait ? 10 : 8;
    const minor = treeRadius * (portrait ? 1.1 : ring.radius);
    ellipsePoint.copy(ellipseForward).multiplyScalar(Math.cos(angle) * major + .9)
      .addScaledVector(ellipseSide, Math.sin(angle) * minor);
    ellipsePoint.y = treeHeight * ring.height + Math.cos(angle) * major * Math.sin(tilt);
    out.lerp(ellipsePoint, ringEmphasis);
  }
  return out;
}

function bezier(out, a, b, c, d, progress) {
  const inverse = 1 - progress;
  return out.copy(a).multiplyScalar(inverse ** 3)
    .addScaledVector(b, 3 * inverse ** 2 * progress)
    .addScaledVector(c, 3 * inverse * progress ** 2)
    .addScaledVector(d, progress ** 3);
}

function createFragments(scene, cards) {
  const perCard = 14;
  const fragments = cards.filter(card => card.index >= 32 && card.index < permanentStart);
  const count = fragments.length * perCard;
  const positions = new Float32Array(count * 3);
  const alphas = new Float32Array(count);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('alpha', new BufferAttribute(alphas, 1));
  const material = new ShaderMaterial({
    uniforms: { pixelHeight: { value: 1080 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: `
      attribute float alpha;
      uniform float pixelHeight;
      varying float opacity;
      void main() {
        opacity = alpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        gl_PointSize = max(1., 2.2 * pixelHeight / 1080.);
      }
    `,
    fragmentShader: `
      varying float opacity;
      void main() {
        float r = length(gl_PointCoord - .5);
        gl_FragColor = vec4(.65,.82,1.,opacity * (1. - smoothstep(.08,.5,r)));
      }
    `,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 2;
  scene.add(points);
  return {
    update(time, pixelHeight) {
      points.visible = time >= 18 && time < 21;
      if (!points.visible) return;
      material.uniforms.pixelHeight.value = pixelHeight;
      fragments.forEach((card, index) => {
        const start = 18.05 + (index * 17 % fragments.length) / fragments.length * 1.25;
        const progress = clamp((time - start) / 1.3);
        const active = time >= start && progress < 1;
        const angle = card.index * 2.399963 + time * .75;
        for (let j = 0; j < perCard; j++) {
          const particle = index * perCard + j;
          const spread = .18 + .45 * (j / perCard);
          const radial = Math.sin(j * 83.2 + card.index * 2.1);
          positions[particle * 3] = card.current.x * (1 - progress) + Math.cos(angle + j) * spread * (1 - progress) + radial * .15;
          positions[particle * 3 + 1] = card.current.y + progress * (1.3 + j / perCard) + Math.sin(j * 9.1) * spread;
          positions[particle * 3 + 2] = card.current.z * (1 - progress) + Math.sin(angle + j) * spread * (1 - progress);
          alphas[particle] = active ? Math.sin(progress * Math.PI) * (.25 + .55 * (j % 4) / 3) : 0;
        }
      });
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.alpha.needsUpdate = true;
    },
  };
}

export function createPhotoRings(scene, { photos, textures, ornaments, tree }) {
  const group = new Group();
  group.name = 'S0 photo rings';
  scene.add(group);
  const items = ornaments.items;
  const featured = items.map(item => item.photo);
  const featuredIds = new Set(featured.map(photo => photo.id));
  const order = [...featured, ...photos.filter(photo => !featuredIds.has(photo.id))];
  const orbitDeck = Array.from({ length: cardCount }, (_, slot) => order[slot % order.length]);
  const orbitIds = new Set(orbitDeck.map(photo => photo.id));
  const otherPhotos = photos.filter(photo => !orbitIds.has(photo.id));
  const entryDeck = Array.from({ length: cardCount }, (_, slot) => (otherPhotos.length ? otherPhotos : photos)[slot % (otherPhotos.length || photos.length)]);
  const cards = [];
  let index = 0;
  for (const ring of rings) {
    for (let slot = 0; slot < ring.count; slot++) {
      cards.push({ index, ring, slot, photo: orbitDeck[index], entryPhoto: entryDeck[index], current: new Vector3() });
      index++;
    }
  }
  const atlasBatches = textures.map(texture => {
    const batch = makeBatch(texture, cardCount);
    group.add(batch);
    return batch;
  });
  const rearBatches = textures.map(texture => {
    const batch = makeBatch(texture, cardCount);
    batch.name = 'S0 rear photo';
    batch.renderOrder = rearRenderOrder;
    group.add(batch);
    return batch;
  });
  const medium = new Map();
  const mediumBatches = new Map();
  const mediumPhotos = [...new Set(cards.flatMap(card => [card.photo, card.entryPhoto]))];
  let nextMedium = 0;
  const ready = Promise.all(Array.from({ length: Math.min(8, mediumPhotos.length) }, async () => {
    while (nextMedium < mediumPhotos.length) {
      const photo = mediumPhotos[nextMedium++];
      try {
        const texture = await prepareMedium(photo);
        if (texture) medium.set(photo.id, texture);
      } catch {
        // Keep the thumbnail when an optional medium image cannot be decoded.
      }
    }
  }));
  const fragments = createFragments(scene, cards);
  const captureEvents = items.map(item => ({ time: item.captureAt, item })).sort((a, b) => a.time - b.time);

  function add(batch, card, tile, alpha, blur, gloss, shine, width, height) {
    const slot = batch.count++;
    batch.setMatrixAt(slot, transform.compose(position, rotation, scale.set(width * 1.11, height * 1.11, 1)));
    batch.geometry.attributes.tile.setXYZW(slot, ...tile);
    batch.geometry.attributes.appearance.setXYZW(slot, alpha, blur, gloss, shine);
  }

  return {
    ready,
    captureEvents,
    update(time, camera, pixelHeight, focusAmount = 0) {
      group.visible = time >= 10.5;
      for (const batch of atlasBatches) batch.count = 0;
      for (const batch of rearBatches) batch.count = 0;
      for (const batch of mediumBatches.values()) batch.count = 0;
      if (time < 10.5) {
        fragments.update(time, pixelHeight);
        return;
      }
      camera.updateMatrixWorld();
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      forward.setFromMatrixColumn(camera.matrixWorld, 2).negate();
      const cameraAngle = Math.atan2(camera.position.z, camera.position.x);
      const visibleFocus = 1 - ease((focusAmount - .12) / .55);
      const projectionScale = pixelHeight * camera.projectionMatrix.elements[5] * .5;
      const portrait = camera.aspect < 1;
      const ringEmphasis = ease((time - 12.5) / 2) * (1 - ease((time - 16) / 1.5));
      for (const card of cards) {
        const start = 10.5 + card.index * .025;
        if (time < start) continue;
        let photo = card.photo;
        let travel = clamp((time - start) / .60);
        if (travel < .70) photo = card.entryPhoto;
        const orbitAngle = tau * (card.slot + .5) / card.ring.count + .32;
        let phase = orbitAngle + card.ring.speed * radians * Math.max(0, time - 13);
        const target = ringPosition(card.current, card.ring, card.slot, time, portrait, ringEmphasis);
        let alpha = 1;
        let width = card.ring.size;
        let captureProgress = 0;
        if (travel < 1) {
          origin.copy(camera.position).addScaledVector(forward, .7).addScaledVector(right, -2.5).addScaledVector(up, -1.9);
          near.copy(camera.position).addScaledVector(forward, 2.5).addScaledVector(right, -2.0).addScaledVector(up, -1.25);
          behind.copy(right).multiplyScalar(4.5).addScaledVector(forward, 3.1);
          behind.y = .75 + .5 * (card.index % 5) / 4;
          bezier(position, origin, near, behind, target, ease(travel));
          alpha = ease(travel / .12);
          alpha *= ease(Math.abs(travel - .70) / .09);
        } else {
          position.copy(target);
        }
        if (card.index < items.length && time >= 18) {
          const event = items[card.index];
          const startCapture = Math.max(18, event.captureAt - .75);
          const progress = ease((time - startCapture) / (event.captureAt - startCapture));
          captureProgress = progress;
          worldTarget.fromArray(event.center).applyMatrix4(tree.matrixWorld);
          position.lerp(worldTarget, progress);
          const arc = Math.sin(progress * Math.PI);
          const radius = Math.hypot(card.current.x, card.current.z) + .001;
          position.x -= card.current.z / radius * .55 * arc;
          position.z += card.current.x / radius * .55 * arc;
          position.y += .55 * arc;
          width *= 1 - .84 * progress;
          alpha *= 1 - ease((progress - .80) / .20);
        } else if (card.index >= permanentStart) {
          const transition = ease((time - 18) / 2.4);
          const endAngle = tau * (card.index - permanentStart + .5) / 36 + .32 + 6 * radians * (time - 18);
          worldTarget.set(Math.cos(endAngle) * treeRadius * 2.1, treeHeight * .06, Math.sin(endAngle) * treeRadius * 2.1);
          position.lerp(worldTarget, transition);
          const originalEnd = orbitAngle + card.ring.speed * radians * 7.4;
          const retainedEnd = tau * (card.index - permanentStart + .5) / 36 + .32 + 6 * radians * 2.4;
          const retainedPhase = endAngle + tau * Math.round((originalEnd - retainedEnd) / tau);
          const expectedPhase = phase * (1 - transition) + retainedPhase * transition;
          const actualPhase = Math.atan2(position.z, position.x);
          phase = actualPhase + tau * Math.round((expectedPhase - actualPhase) / tau);
          width *= 1 - .36 * transition;
        } else if (card.index >= items.length) {
          const startFade = 18.05 + ((card.index - items.length) * 17 % 52) / 52 * 1.25;
          alpha *= 1 - ease((time - startFade) / .55);
          const contraction = ease((time - startFade) / 1.3);
          position.x *= 1 - .64 * contraction;
          position.z *= 1 - .64 * contraction;
          position.y += contraction * 1.1;
        }
        if (card.index >= 32 && travel >= .70 && time >= 13) {
          const initial = Math.floor((orbitAngle - openingCameraAngle + Math.PI) / tau);
          const current = Math.floor((phase - cameraAngle + Math.PI) / tau);
          photo = order[((card.index + current - initial) % order.length + order.length) % order.length];
        }
        alpha *= visibleFocus;
        if (alpha < .005) continue;
        const aspect = Number.isFinite(Number(photo.aspect)) && photo.aspect > 0 ? Number(photo.aspect) : 1;
        const height = width / aspect * 1.055;
        direction.set(position.x, 0, position.z).normalize();
        if (card.ring === rings[0] && travel >= 1 && ringEmphasis > 0) {
          const major = portrait ? 10 : 8;
          const minor = treeRadius * (portrait ? 1.1 : card.ring.radius);
          ellipseNormal.copy(ellipseForward).multiplyScalar(Math.cos(orbitAngle + card.ring.speed * radians * Math.max(0, time - 13)) / major)
            .addScaledVector(ellipseSide, Math.sin(orbitAngle + card.ring.speed * radians * Math.max(0, time - 13)) / minor).normalize();
          direction.lerp(ellipseNormal, ringEmphasis).normalize();
        }
        direction.multiplyScalar(.65);
        worldTarget.copy(camera.position).sub(position).normalize().multiplyScalar(.35);
        direction.add(worldTarget).normalize();
        faceMatrix.lookAt(direction, center, localUp);
        rotation.setFromRotationMatrix(faceMatrix);
        rotation.slerp(camera.quaternion, captureProgress);
        const stabilizing = 1 - ease(Math.max(0, travel - .05) / .95);
        if (stabilizing > .001) {
          flutter.setFromAxisAngle(wobbleAxis, Math.sin(time * 11 + card.index * 2.1) * .55 * stabilizing);
          rotation.multiply(flutter);
        }
        const front = clamp((position.x * camera.position.x + position.z * camera.position.z) / (Math.hypot(position.x, position.z) * Math.hypot(camera.position.x, camera.position.z) + .001) * .5 + .5);
        const blur = (1 - front) * 1.0 + (1 - travel) * 1.1;
        eye.copy(position).applyMatrix4(camera.matrixWorldInverse);
        if (eye.z >= -.1) continue;
        const projectedSize = projectionScale * Math.max(width, height) / -eye.z;
        if (card.index >= permanentStart && time >= 26.5) {
          screenPoint.copy(position).project(camera);
          const bottom = (screenPoint.y + 1) * .5 - projectionScale * height / (-eye.z * pixelHeight * 2);
          alpha *= 1 - .65 * ease((.22 - bottom) / .07) * ease((time - 26.5) / .5);
        }
        const layer = front < .5 && travel >= 1 ? 'rear' : 'ring';
        const atlases = layer === 'rear' ? rearBatches : atlasBatches;
        let batch = atlases[photo.atlas];
        let tile;
        const larger = projectedSize > 180 && medium.get(photo.id);
        if (larger) {
          const mediumKey = `${photo.id}-${layer}`;
          batch = mediumBatches.get(mediumKey);
          if (!batch) {
            batch = makeBatch(larger, 1);
            if (layer === 'rear') {
              batch.name = 'S0 rear photo';
              batch.renderOrder = rearRenderOrder;
            }
            mediumBatches.set(mediumKey, batch);
            group.add(batch);
          }
          if (batch.count) batch = atlases[photo.atlas];
          else tile = [0, 0, 1, 1];
        }
        if (!tile) {
          const perRow = textures[photo.atlas].userData.perRow ?? 16;
          tile = [photo.col / perRow, 1 - (photo.row + 1) / perRow, 1 / perRow, 1 / perRow];
        }
        add(batch, card, tile, alpha, blur, (time * .55 + card.index * .37) % 1.5 - .25, front * .45, width, height);
      }
      for (const batch of [...atlasBatches, ...rearBatches, ...mediumBatches.values()]) {
        batch.material.depthWrite = ringEmphasis > .001;
        batch.material.uniforms.orderedDepth.value = ringEmphasis > .001 ? 1 : 0;
        if (!batch.count) continue;
        batch.instanceMatrix.needsUpdate = true;
        batch.geometry.attributes.tile.needsUpdate = true;
        batch.geometry.attributes.appearance.needsUpdate = true;
      }
      fragments.update(time, pixelHeight);
    },
  };
}
