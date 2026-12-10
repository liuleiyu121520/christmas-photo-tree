import {
  BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Group, InstancedBufferAttribute,
  InstancedMesh, LineSegments, Matrix4, PlaneGeometry, Quaternion, ShaderMaterial,
  SRGBColorSpace, TextureLoader, Vector3,
} from 'three';
import { assetUrl } from '../../engine/params.js';
import { rng } from '../../engine/random.js';
import { cameraTurn, ease, orbit, tau, treeHeight, treeRadius, treeTime } from './camera.js';
import { getHangPoints } from './dustTree.js';

const count = 120;
const firstAngle = 2.55;
export const photoSpiralTurns = 2.7;
const spacing = 1.16;
const spiralSamples = 768;
const up = new Vector3(0, 1, 0);
const zero = new Vector3();
const matrix = new Matrix4();
const inverse = new Matrix4();
const direction = new Vector3();
const world = new Vector3();
const localCamera = new Vector3();
const cameraRight = new Vector3();
const cameraUp = new Vector3();
const cameraForward = new Vector3();
const start = new Vector3();
const control1 = new Vector3();
const control2 = new Vector3();
const end = new Vector3();
const point = new Vector3();
const projected = new Vector3();
const wireTop = new Vector3();
const size = new Vector3();
const quaternion = new Quaternion();
const turn = new Quaternion();
const normalAxis = new Vector3(0, 0, 1);
const verticalAxis = new Vector3(0, 1, 0);
const horizontalAxis = new Vector3(1, 0, 0);
const transform = new Matrix4();
const clamp = value => Math.max(0, Math.min(1, value));

function spiral(progress, target) {
  const p = clamp(progress);
  const angle = firstAngle - tau * photoSpiralTurns * p;
  const radius = treeRadius * Math.pow(1 - p, .91) * 1.18 + .8;
  return target.set(Math.sin(angle) * radius, .9 + (treeHeight - 1.3) * p, Math.cos(angle) * radius);
}

const flightWidth = progress => .42 - .16 * progress;
const lowerTurnClearance = progress => 1 + .30 * (1 - ease((progress - .10) / .07));

// Measure distance in local card widths so tighter turns retain the same breathing room.
const spiralDistance = new Float64Array(spiralSamples + 1);
{
  const previous = spiral(0, new Vector3()), next = new Vector3();
  for (let index = 1; index <= spiralSamples; index++) {
    const progress = index / spiralSamples;
    const midpoint = progress - .5 / spiralSamples;
    spiral(progress, next);
    spiralDistance[index] = spiralDistance[index - 1]
      + next.distanceTo(previous) / (flightWidth(midpoint) * lowerTurnClearance(midpoint));
    previous.copy(next);
  }
}
const spiralLength = spiralDistance[spiralSamples];
const paradeLength = Math.min(spiralLength, (count - 1) * spacing + 1.15);

function leaderDistance(time) {
  if (time <= 12.5) {
    const approach = clamp((time - 10) / 2.5);
    const brake = clamp((approach - .8) / .2);
    return paradeLength * (approach - .1 * brake * brake) / .9;
  }
  return paradeLength + (spiralLength - paradeLength) * ease((time - 12.5) / 2);
}

function progressAt(distance) {
  if (distance <= 0) return 0;
  let lo = 0, hi = spiralSamples;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (spiralDistance[mid] < distance) lo = mid;
    else hi = mid;
  }
  return (lo + clamp((distance - spiralDistance[lo]) / (spiralDistance[hi] - spiralDistance[lo]))) / spiralSamples;
}

// Tree-local position, so the same sample follows the tree's rotation during a seek.
export function leadAt(time, target = new Vector3()) {
  return spiral(progressAt(leaderDistance(time)), target);
}

function bezier(target, a, b, c, d, value) {
  const inv = 1 - value;
  return target.copy(a).multiplyScalar(inv ** 3)
    .addScaledVector(b, 3 * inv ** 2 * value)
    .addScaledVector(c, 3 * inv * value ** 2)
    .addScaledVector(d, value ** 3);
}

function makeDates(photos, textures) {
  return textures.map((texture, atlas) => {
    const perRow = texture.userData.perRow ?? 16;
    const canvas = document.createElement('canvas');
    canvas.width = perRow * 128;
    canvas.height = perRow * 32;
    const context = canvas.getContext('2d');
    context.fillStyle = '#35465a';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = '600 20px sans-serif';
    for (const photo of photos) {
      if (photo.atlas !== atlas || !photo.date) continue;
      const date = String(photo.date).slice(0, 10);
      context.fillText(date, (photo.col + .5) * 128, (photo.row + .5) * 32, 120);
    }
    const dates = new CanvasTexture(canvas);
    dates.colorSpace = SRGBColorSpace;
    return dates;
  });
}

function makeBatch(texture, dates, capacity, rear = false) {
  const geometry = new PlaneGeometry(1, 1);
  geometry.setAttribute('tile', new InstancedBufferAttribute(new Float32Array(capacity * 4), 4));
  geometry.setAttribute('dateTile', new InstancedBufferAttribute(new Float32Array(capacity * 4), 4));
  geometry.setAttribute('appearance', new InstancedBufferAttribute(new Float32Array(capacity * 4), 4));
  const material = new ShaderMaterial({
    uniforms: { image: { value: texture }, dates: { value: dates }, paperLight: { value: 0 } },
    transparent: true,
    depthWrite: true,
    side: DoubleSide,
    vertexShader: `
      attribute vec4 tile, dateTile, appearance;
      varying vec4 vTile, vDateTile, vAppearance;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vTile = tile;
        vDateTile = dateTile;
        vAppearance = appearance;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D image, dates;
      uniform float paperLight;
      varying vec4 vTile, vDateTile, vAppearance;
      varying vec2 vUv;
      float roundedBox(vec2 p, vec2 b, float r) {
        vec2 q = abs(p) - b + r;
        return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
      }
      void main() {
        vec2 card = (vUv - .5) / .90;
        float defocus = clamp(vAppearance.y * .28, 0., 1.);
        float feather = .004 + .16 * defocus;
        float shape = 1. - smoothstep(-feather, feather, roundedBox(card, vec2(.5), .03));
        vec2 photoUv = (card + vec2(.5) - vec2(.025, .105)) / vec2(.95, .87);
        float inside = step(0.,photoUv.x) * step(photoUv.x,1.) * step(0.,photoUv.y) * step(photoUv.y,1.);
        if (!gl_FrontFacing) photoUv.x = 1. - photoUv.x;
        vec2 uv = vTile.xy + clamp(photoUv, .003, .997) * vTile.zw;
        vec3 photograph = texture2D(image, uv, vAppearance.y).rgb;
        float sweep = exp(-pow((photoUv.x + photoUv.y * .22 - vAppearance.z) * 17., 2.));
        photograph += vec3(.09,.10,.11) * sweep * vAppearance.w;
        vec3 paper = vec3(.76,.80,.83) + paperLight * vec3(.13,.12,.11);
        vec2 dateUv = (card + vec2(.5) - vec2(.13, .012)) / vec2(.74, .078);
        float dateInside = step(0.,dateUv.x)*step(dateUv.x,1.)*step(0.,dateUv.y)*step(dateUv.y,1.);
        vec4 dateInk = texture2D(dates, vDateTile.xy + clamp(dateUv, 0., 1.) * vDateTile.zw);
        paper = mix(paper, dateInk.rgb, dateInk.a * dateInside);
        vec3 ink = mix(paper, photograph, inside);
        ink *= mix(.58, 1., clamp(1. - vAppearance.y * .18, 0., 1.));
        float alpha = shape * vAppearance.x * mix(1., .28, defocus);
        if (alpha < .015) discard;
        gl_FragColor = vec4(ink, alpha);
      }
    `,
  });
  const mesh = new InstancedMesh(geometry, material, capacity);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = rear ? -.25 : 4;
  mesh.name = rear ? 'S0 rear journey photo' : 'S0 journey photo';
  mesh.userData.cardIndices = new Uint16Array(capacity);
  mesh.userData.photoIds = new Int32Array(capacity);
  return mesh;
}

function makeWires(tree) {
  // Three independent segments make a fine thread and a small hook at its root.
  const vertices = new Float32Array(88 * 6 * 3);
  const opacity = new Float32Array(88 * 6);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(vertices, 3));
  geometry.setAttribute('opacity', new BufferAttribute(opacity, 1));
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float opacity;
      varying float vOpacity;
      void main() {
        vOpacity = opacity;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying float vOpacity;
      void main() { gl_FragColor = vec4(.898, .741, .447, vOpacity); }
    `,
  });
  const lines = new LineSegments(geometry, material);
  lines.name = 'S0 photo hanging threads';
  lines.frustumCulled = false;
  // Keep the hanging threads below the ribbon even when the first rendered frame is a seek.
  lines.renderOrder = 4.9;
  tree.add(lines);
  return { lines, vertices, opacity };
}

export function createPhotoJourney(scene, { photos, textures, seed = 2026, ornaments, tree, landing = 7.6 }) {
  const group = new Group();
  group.name = 'S0 photo journey';
  tree.add(group);
  const random = rng(seed + 5291);
  const orbPhotos = ornaments.items.map(item => item.photo);
  const used = new Set(orbPhotos.map(photo => photo.id));
  const other = photos.filter(photo => !used.has(photo.id));
  const deck = [...orbPhotos, ...other];
  const points = getHangPoints(88, seed, ornaments.occupied ?? ornaments.items);
  const items = points.map((spot, index) => ({
    ...spot,
    kind: 'polaroid',
    id: index,
    photo: deck[(32 + index) % deck.length],
    size: .32 + .04 * random(),
    phase: random() * tau,
    swayRate: tau / (2.2 + random() * 2.1),
    basePhoto: (32 + index) % deck.length,
  }));
  const ranked = [...items].sort((a, b) => b.center[1] + .18 * Math.sin(a.id * 9.7) - a.center[1] - .18 * Math.sin(b.id * 9.7));
  ranked.forEach((item, index) => { item.hangAt = 16.6 + 4.2 * index / (ranked.length - 1); });
  const hangEvents = items.map(item => ({ time: item.hangAt, item })).sort((a, b) => a.time - b.time);
  const captureEvents = ornaments.items.map(item => ({ time: item.captureAt, item })).sort((a, b) => a.time - b.time);
  const cards = Array.from({ length: count }, (_, index) => {
    const item = index < 32 ? ornaments.items[index] : items[index - 32];
    const angle = (index * 2.399963 + random() * .18) % tau;
    const elevation = (-10 + 65 * ((index * 47 % count) + random()) / count) * Math.PI / 180;
    const radius = 4.5 + 2.5 * random();
    return {
      index, item, phase: random() * tau, rate: tau / (1.5 + random()),
      spin: .7 + random() * 1.2, tilt: .35 + random() * .55,
      startFall: 15.8 + random() * .40,
      canopy: new Vector3(Math.sin(angle) * radius * Math.cos(elevation),
        treeHeight + radius * Math.sin(elevation), Math.cos(angle) * radius * Math.cos(elevation)),
      current: new Vector3(),
    };
  });
  const dates = makeDates(photos, textures);
  const front = textures.map((texture, index) => {
    const batch = makeBatch(texture, dates[index], count);
    group.add(batch);
    return batch;
  });
  const rear = textures.map((texture, index) => {
    const batch = makeBatch(texture, dates[index], count, true);
    group.add(batch);
    return batch;
  });
  const medium = new Map();
  const mediumBatches = new Map();
  const loader = new TextureLoader();
  const wires = makeWires(tree);
  const swapHistory = [Uint32Array.from(items, item => item.basePhoto)];
  let currentTime = 0;

  function preparePhoto(item) {
    const photo = item.photo;
    if (!photo?.medium) return Promise.resolve(null);
    if (!medium.has(photo.medium)) {
      const pending = loader.loadAsync(assetUrl(photo.medium)).then(texture => {
        texture.colorSpace = SRGBColorSpace;
        return texture;
      }).catch(error => { medium.delete(photo.medium); throw error; });
      medium.set(photo.medium, pending);
    }
    return medium.get(photo.medium).then(texture => {
      if (item.photo === photo) item.texture = texture;
      return texture;
    });
  }

  function photoTile(photo) {
    const perRow = textures[photo.atlas].userData.perRow ?? 16;
    return [photo.col / perRow, 1 - (photo.row + 1) / perRow, 1 / perRow, 1 / perRow];
  }

  function swapsAt(time) {
    const cycles = Math.max(0, Math.floor((time - 32) / 12));
    while (swapHistory.length <= cycles) {
      const cycle = swapHistory.length;
      const timeAtWave = 32 + cycle * 12;
      const cameraAngle = -.35 + (38.6 * Math.PI / 180) + cameraTurn(timeAtWave);
      const treeAngle = -.067 * orbit(treeTime(timeAtWave), landing);
      const candidates = items.filter(item => {
        const angle = Math.atan2(item.center[0], item.center[2]) + treeAngle;
        return Math.cos(angle - cameraAngle) < 0;
      });
      candidates.sort((a, b) => {
        const score = item => Math.sin((item.id + 1) * 78.233 + cycle * 23.41 + seed * .19);
        return score(a) - score(b);
      });
      const previous = swapHistory[cycle - 1];
      const next = previous.slice();
      candidates.slice(0, 8).forEach((item, rank) => {
        let photoIndex = (count + (cycle - 1) * 8 + rank) % deck.length;
        if (deck[photoIndex].id === deck[previous[item.id]].id && deck.length > 1) {
          photoIndex = (photoIndex + 1) % deck.length;
        }
        next[item.id] = photoIndex;
      });
      swapHistory.push(next);
    }
    return swapHistory[cycles];
  }

  function pose(item, time, target = new Vector3()) {
    target.fromArray(item.center);
    const elapsed = Math.max(0, time - item.hangAt);
    const pendulum = .21 * Math.exp(-elapsed / 1.2) * Math.sin(elapsed * tau / .9);
    const wind = .045 * Math.sin(time * item.swayRate + item.phase) * ease(elapsed / 2);
    const angle = pendulum + wind;
    const normal = item.normal ?? [item.center[0], 0, item.center[2]];
    const length = Math.hypot(normal[0], normal[2]) || 1;
    target.x += normal[2] / length * angle * .18;
    target.z -= normal[0] / length * angle * .18;
    return target;
  }

  function writeWire(item, index, position, height, progress, opacity) {
    const offset = index * 18;
    const anchor = item.anchor ?? [item.center[0], item.center[1] + .25, item.center[2]];
    wireTop.set(0, height * .5, 0).applyQuaternion(quaternion).add(position);
    const x = anchor[0] + (wireTop.x - anchor[0]) * progress;
    const y = anchor[1] + (wireTop.y - anchor[1]) * progress;
    const z = anchor[2] + (wireTop.z - anchor[2]) * progress;
    wires.vertices.set([
      anchor[0], anchor[1], anchor[2], x, y, z,
      anchor[0] - .018, anchor[1], anchor[2], anchor[0], anchor[1] + .025, anchor[2],
      anchor[0], anchor[1] + .025, anchor[2], anchor[0] + .018, anchor[1], anchor[2],
    ], offset);
    wires.opacity.fill(opacity, index * 6, index * 6 + 6);
  }

  function add(batch, index, photo, tile, alpha, blur, gloss, shine, width, height) {
    const slot = batch.count++;
    batch.userData.cardIndices[slot] = index;
    batch.userData.photoIds[slot] = photo.id;
    batch.setMatrixAt(slot, transform.compose(point, quaternion, size.set(width * 1.11, height * 1.11, 1)));
    batch.geometry.attributes.tile.setXYZW(slot, ...tile);
    batch.geometry.attributes.dateTile.setXYZW(slot, ...photoTile(photo));
    batch.geometry.attributes.appearance.setXYZW(slot, alpha, blur, gloss, shine);
  }

  function update(time, camera, pixelHeight, focus = null, memoryWave = -1) {
    currentTime = time;
    group.visible = wires.lines.visible = time >= 10;
    for (const batch of [...front, ...rear, ...mediumBatches.values()]) batch.count = 0;
    wires.opacity.fill(0);
    if (time < 10) return;
    camera.updateMatrixWorld();
    tree.updateWorldMatrix(true, false);
    inverse.copy(tree.matrixWorld).invert();
    localCamera.copy(camera.position).applyMatrix4(inverse);
    cameraRight.setFromMatrixColumn(camera.matrixWorld, 0).transformDirection(inverse);
    cameraUp.setFromMatrixColumn(camera.matrixWorld, 1).transformDirection(inverse);
    cameraForward.setFromMatrixColumn(camera.matrixWorld, 2).negate().transformDirection(inverse);
    const focusAmount = typeof focus === 'number' ? focus : focus?.amount ?? 0;
    const focusDepth = focus?.depth ?? (focus?.center ? -world.copy(focus.center).applyMatrix4(camera.matrixWorldInverse).z : 0);
    const swaps = swapsAt(time);
    const projectionScale = pixelHeight * camera.projectionMatrix.elements[5] * .5;
    const lead = leaderDistance(time);
    const paperLight = ease((time - 20.8) / .58) * (1 - focusAmount);
    const bloom = 1 - (1 - clamp((time - 14.5) / .9)) ** 3;
    for (const card of cards) {
      const { index, item } = card;
      const arrival = 10 + index * .01;
      if (time < arrival) continue;
      let photo = item.photo;
      if (index >= 32) {
        const next = deck[swaps[item.id]];
        if (next !== item.photo) { item.photo = next; item.texture = null; }
        photo = item.photo;
      }
      const distance = lead - index * spacing;
      const progress = progressAt(distance);
      const entry = ease((time - arrival) / .55);
      const travel = Math.min(entry, 1 + Math.min(0, distance) / 80);
      spiral(progress, card.current);
      if (travel < 1) {
        start.copy(localCamera).addScaledVector(cameraForward, 4.5).addScaledVector(cameraRight, -7).addScaledVector(cameraUp, -4.5);
        control1.copy(localCamera).addScaledVector(cameraForward, 5.5).addScaledVector(cameraRight, -4).addScaledVector(cameraUp, -2);
        control2.copy(card.current).addScaledVector(cameraRight, -2).addScaledVector(cameraUp, -.3);
        bezier(point, start, control1, control2, card.current, clamp(travel));
      } else point.copy(card.current);
      let width = flightWidth(progress);
      let alpha = ease((time - arrival) / .12);
      let wobble = 0;
      let orientation = 0;
      if (bloom > 0) {
        point.lerp(card.canopy, bloom);
        point.y += .045 * Math.sin(time * .8 + card.phase) * bloom;
        const bloomWidth = .55 - .23 * (1 - index * .00635);
        width += (bloomWidth * .74 - width) * bloom;
      }
      const finish = index < 32 ? item.captureAt : item.hangAt;
      const falling = clamp((time - card.startFall) / Math.max(.15, finish - card.startFall));
      if (falling > 0) {
        end.fromArray(item.center);
        const descent = ease(falling);
        point.lerp(end, descent);
        const swirl = Math.sin((time - card.startFall) * card.rate + card.phase) * .38 * Math.sin(Math.PI * descent);
        point.x += swirl;
        point.z += swirl * .4;
        width += ((index < 32 ? .09 : item.size) - width) * ease((falling - .60) / .40);
        const stabilize = 1 - ease((time - (finish - .5)) / .5);
        orientation = stabilize;
        if (index < 32) alpha *= 1 - ease((time - (finish - .16)) / .16);
      }
      if (index >= 32 && time >= item.hangAt) {
        pose(item, time, point);
        const elapsed = time - item.hangAt;
        wobble = .21 * Math.exp(-elapsed / 1.2) * Math.sin(elapsed * tau / .9)
          + .045 * Math.sin(time * item.swayRate + item.phase) * ease(elapsed / 2);
        width = item.size;
        alpha = 1;
      }
      if (alpha < .005) continue;
      const angleToCamera = point.x * localCamera.x + point.z * localCamera.z;
      const facing = angleToCamera / ((Math.hypot(point.x, point.z) * Math.hypot(localCamera.x, localCamera.z)) || 1);
      direction.set(point.x, 0, point.z).normalize();
      if (bloom > 0 && falling < 1) {
        end.copy(point).sub(zero.set(0, treeHeight, 0)).normalize();
        direction.lerp(end, bloom * (1 - falling) * .7).normalize();
      }
      const gaze = .35 + .25 * ease((facing + .92) / .53) * (1 - bloom);
      direction.multiplyScalar(1 - gaze).addScaledVector(end.copy(localCamera).sub(point).normalize(), gaze).normalize();
      matrix.lookAt(direction, zero.set(0, 0, 0), up);
      quaternion.setFromRotationMatrix(matrix);
      if (orientation > 0) {
        quaternion.multiply(turn.setFromAxisAngle(verticalAxis, Math.sin(time * card.spin + card.phase) * 1.2 * orientation));
        quaternion.multiply(turn.setFromAxisAngle(horizontalAxis, Math.sin(time * card.rate + card.phase) * card.tilt * orientation));
      }
      if (wobble) quaternion.multiply(turn.setFromAxisAngle(normalAxis, wobble));
      if (time < 14.3 && travel >= 1 && facing < -.1 && deck.length > count) {
        photo = deck[(index + count) % deck.length];
      }
      const batches = facing < 0 && travel >= 1 ? rear : front;
      world.copy(point).applyMatrix4(tree.matrixWorld);
      projected.copy(world).applyMatrix4(camera.matrixWorldInverse);
      if (projected.z >= -.1) continue;
      const depth = -projected.z;
      const delta = (depth - focusDepth) / Math.max(.25, focusDepth);
      let blur = focusAmount * Math.min(4, Math.abs(delta) * 10);
      if (focus?.secondary && focus.depthBand > .001 && (item === focus.featured || item === focus.secondary)) {
        const transitionBlur = focusAmount * Math.min(4, Math.abs(depth - focusDepth) / focus.depthBand * 4);
        blur = Math.max(blur, transitionBlur * ease((focus.blend ?? 0) / .2));
      }
      alpha *= 1 - .7 * focusAmount * ease(-delta * 2.4);
      const wave = memoryWave >= 0 ? Math.max(0, 1 - Math.abs(memoryWave - item.center[1] / treeHeight * 1.1) / .22) : 0;
      const gloss = wave ? .5 : (time * .55 + index * .37) % 1.5 - .25;
      const aspect = Number.isFinite(Number(photo.aspect)) && photo.aspect > 0 ? Number(photo.aspect) : 1;
      const height = width / aspect * 1.055;
      if (index >= 32) {
        const length = ease((time - (item.hangAt - .5)) / .5);
        const thread = .7 * length * (1 - .76 * clamp(blur / 4));
        writeWire(item, index - 32, point, height, length, thread);
      }
      const isClose = projectionScale * Math.max(width, height) / depth > 85;
      let batch = batches[photo.atlas];
      let tile = photoTile(photo);
      if (isClose && item.texture && photo === item.photo) {
        const key = `${photo.id}-${facing < 0 ? 'rear' : 'front'}`;
        batch = mediumBatches.get(key);
        if (!batch) {
          batch = makeBatch(item.texture, dates[photo.atlas], 1, facing < 0);
          batch.renderOrder = (facing < 0 ? -.24 : 4.01) + index * .00001;
          mediumBatches.set(key, batch);
          group.add(batch);
        }
        if (batch.count) batch = batches[photo.atlas];
        else tile = [0, 0, 1, 1];
      }
      const fallFlash = orientation * Math.pow(Math.max(0, Math.cos(time * card.spin + card.phase)), 12);
      add(batch, index, photo, tile, alpha, blur, gloss, Math.min(1, .45 + wave + .5 * fallFlash), width, height);
    }
    for (const batch of [...front, ...rear, ...mediumBatches.values()]) {
      if (!batch.count) continue;
      batch.material.uniforms.paperLight.value = paperLight;
      batch.instanceMatrix.needsUpdate = true;
      batch.geometry.attributes.tile.needsUpdate = true;
      batch.geometry.attributes.dateTile.needsUpdate = true;
      batch.geometry.attributes.appearance.needsUpdate = true;
    }
    wires.lines.geometry.attributes.position.needsUpdate = true;
    wires.lines.geometry.attributes.opacity.needsUpdate = true;
  }

  function pick(raycaster) {
    let closest = Infinity;
    let selected = null;
    tree.updateWorldMatrix(true, false);
    for (const item of items) {
      if (currentTime < item.hangAt) continue;
      pose(item, currentTime, world).applyMatrix4(tree.matrixWorld);
      const along = point.copy(world).sub(raycaster.ray.origin).dot(raycaster.ray.direction);
      if (along > 0 && along < closest && raycaster.ray.distanceSqToPoint(world) <= (item.size * .7) ** 2) {
        closest = along;
        selected = item;
      }
    }
    return selected;
  }

  return { ready: Promise.resolve(), items, hangEvents, captureEvents, preparePhoto, pose, update, pick };
}
