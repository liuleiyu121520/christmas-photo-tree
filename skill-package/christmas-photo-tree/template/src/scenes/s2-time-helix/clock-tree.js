import {
  AdditiveBlending, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DoubleSide,
  Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, MathUtils, Mesh,
  MeshBasicMaterial, PlaneGeometry, Points, Quaternion, RingGeometry, ShaderMaterial, Shape, ShapeGeometry,
  Sprite, SpriteMaterial, SRGBColorSpace, Vector3,
} from 'three';
import { PhotoField } from '../../engine/PhotoField.js';
import { rng } from '../../engine/random.js';
import { treeBottom, treeHeight, treeRadius } from './route.js';

const { smoothstep } = MathUtils;
const fullTurn = Math.PI * 2;
const gold = new Color('#e0a95b');
const vertical = new Vector3(0, 1, 0);

function makeClockStar() {
  const star = new Group();
  const shape = new Shape();
  for (let i = 0; i < 16; i++) {
    const angle = Math.PI / 2 - i * Math.PI / 8;
    const radius = i % 2 ? .075 : i === 0 ? .49 : i % 4 ? .18 : .34;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  star.add(new Mesh(new ShapeGeometry(shape), new MeshBasicMaterial({
    color: '#ffe4a2', side: DoubleSide, toneMapped: false,
  })));

  const ringMaterial = new MeshBasicMaterial({
    color: '#eac275', transparent: true, opacity: .52, side: DoubleSide,
    depthWrite: false, toneMapped: false,
  });
  star.add(new Mesh(new RingGeometry(.39, .397, 64), ringMaterial));

  const positions = [];
  for (let i = 0; i < 12; i++) {
    const angle = fullTurn * i / 12;
    const inner = i % 3 === 0 ? .425 : .435;
    const outer = i % 3 === 0 ? .505 : .48;
    positions.push(Math.sin(angle) * inner, Math.cos(angle) * inner, 0.01);
    positions.push(Math.sin(angle) * outer, Math.cos(angle) * outer, 0.01);
  }
  const ticks = new BufferGeometry();
  ticks.setAttribute('position', new Float32BufferAttribute(positions, 3));
  star.add(new LineSegments(ticks, new LineBasicMaterial({ color: '#f3d9a4', transparent: true, opacity: .85 })));

  const halo = new Mesh(new PlaneGeometry(2.25, 2.25), new MeshBasicMaterial({
    color: '#fff0cf', transparent: true, opacity: .28, depthWrite: false,
    blending: AdditiveBlending, toneMapped: false,
  }));
  // A radial canvas texture keeps the halo soft and prevents a visible square.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,240,208,.60)');
  gradient.addColorStop(.08, 'rgba(255,225,170,.18)');
  gradient.addColorStop(.18, 'rgba(255,218,159,.045)');
  gradient.addColorStop(.35, 'rgba(255,218,159,.005)');
  gradient.addColorStop(.6, 'rgba(255,218,159,0)');
  gradient.addColorStop(1, 'rgba(255,218,159,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const glow = new CanvasTexture(canvas);
  glow.colorSpace = SRGBColorSpace;
  halo.material.map = glow;
  halo.position.z = -.02;
  star.add(halo);
  star.position.set(0, treeBottom + treeHeight + .62, 0);
  return star;
}

function makeMonthMarker(month) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 112;
  const context = canvas.getContext('2d');
  context.font = '400 60px "PingFang SC", "Noto Sans SC", sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.shadowColor = '#9c591f';
  context.shadowBlur = 14;
  context.fillStyle = '#f9dfac';
  context.fillText(`${month}月`, 128, 55);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const marker = new Sprite(new SpriteMaterial({
    map: texture, transparent: true, depthWrite: false, depthTest: false, toneMapped: false,
  }));
  marker.scale.set(.8, .35, 1);
  marker.renderOrder = 6;
  return marker;
}

function makeAxis() {
  const material = new MeshBasicMaterial({
    color: '#f3d9a4', transparent: true, opacity: 0, depthWrite: false,
    blending: AdditiveBlending, toneMapped: false,
  });
  const axis = new Mesh(new CylinderGeometry(.009, .009, treeHeight + .8, 6), material);
  axis.position.y = treeBottom + (treeHeight + .8) / 2;
  return axis;
}

function makePointer() {
  const pointer = new Group();
  const line = new Mesh(new CylinderGeometry(.004, .009, 1, 8), new MeshBasicMaterial({
    color: new Color('#fff0ca').multiplyScalar(1.45), transparent: true, opacity: .95, depthWrite: false,
    blending: AdditiveBlending, toneMapped: false,
  }));
  line.rotation.z = -Math.PI / 2;
  line.position.x = .5;
  pointer.add(line);
  const glow = new Mesh(new CylinderGeometry(.028, .028, 1, 8), new MeshBasicMaterial({
    color: '#f3c477', transparent: true, opacity: .11, depthWrite: false,
    blending: AdditiveBlending, toneMapped: false,
  }));
  glow.rotation.z = -Math.PI / 2;
  glow.position.x = .5;
  pointer.add(glow);
  const tip = new Mesh(new ConeGeometry(.035, .25, 10), new MeshBasicMaterial({
    color: new Color('#fff4d5').multiplyScalar(1.45), toneMapped: false,
  }));
  tip.rotation.z = -Math.PI / 2;
  tip.position.x = 1.01;
  pointer.add(tip);
  return { pointer, tip };
}

function makeClockTracks(scene, seed) {
  const random = rng(seed + 71);
  const tracks = [];
  const segments = 144;
  const champagne = new Color('#f3d9a4');
  const amber = new Color('#c99050');
  const color = new Color();
  const dustPositions = [];
  const dustColors = [];
  const dustReveals = [];
  const dustPhases = [];

  for (let layer = 0; layer < 12; layer++) {
    const height = (layer + .5) / 12;
    const radius = treeRadius * (1 - height) * .97;
    const y = treeBottom + height * treeHeight - .025;
    const vertices = [];
    const colors = [];
    for (let segment = 0; segment < segments; segment++) {
      for (const endpoint of [segment, segment + 1]) {
        const angle = fullTurn * endpoint / segments;
        vertices.push(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
        const warmth = .12 + .35 * (.5 + .5 * Math.sin(angle * 3 + layer * 1.7));
        color.copy(champagne).lerp(amber, warmth).toArray(colors, colors.length);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.setDrawRange(0, 0);
    const material = new LineBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0, depthWrite: false,
      blending: AdditiveBlending, toneMapped: false,
    });
    const track = new LineSegments(geometry, material);
    scene.add(track);
    tracks.push(track);

    for (let i = 0; i < 40; i++) {
      const fraction = random();
      const angle = fraction * fullTurn;
      const distance = radius * (.89 + random() * .16);
      dustPositions.push(Math.sin(angle) * distance, y + (random() - .5) * .17, Math.cos(angle) * distance);
      color.copy(champagne).lerp(amber, random() * .55).toArray(dustColors, dustColors.length);
      dustReveals.push(1.5 + layer * .5 + fraction * .5);
      dustPhases.push(random());
    }
  }

  const dustGeometry = new BufferGeometry();
  dustGeometry.setAttribute('position', new Float32BufferAttribute(dustPositions, 3));
  dustGeometry.setAttribute('tint', new Float32BufferAttribute(dustColors, 3));
  dustGeometry.setAttribute('reveal', new Float32BufferAttribute(dustReveals, 1));
  dustGeometry.setAttribute('phase', new Float32BufferAttribute(dustPhases, 1));
  const dustMaterial = new ShaderMaterial({
    uniforms: { time: { value: 0 } },
    transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
    vertexShader: `
      uniform float time;
      attribute vec3 tint;
      attribute float reveal, phase;
      varying vec3 vTint;
      varying float vAlpha;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp((15. + phase * 14.) / max(1., -eye.z), 1., 2.1);
        float age = time - reveal;
        float appeared = smoothstep(0., .07, age);
        float fresh = 1. - smoothstep(.05, .75, age);
        vAlpha = appeared * (.16 + .10 * (.5 + .5 * sin(time * 1.5 + phase * 42.))) * (1. + fresh);
        vTint = tint;
      }
    `,
    fragmentShader: `
      varying vec3 vTint;
      varying float vAlpha;
      void main() {
        float edge = 1. - smoothstep(.12, .5, length(gl_PointCoord - .5));
        gl_FragColor = vec4(vTint, vAlpha * edge);
      }
    `,
  });
  const dust = new Points(dustGeometry, dustMaterial);
  dust.frustumCulled = false;
  scene.add(dust);

  const tailVertices = [];
  const tailPhases = [];
  const tailSegments = 36;
  const tailLength = .18;
  for (let segment = 0; segment < tailSegments; segment++) {
    for (const endpoint of [segment, segment + 1]) {
      const phase = endpoint / tailSegments;
      const angle = (phase - 1) * tailLength * fullTurn;
      tailVertices.push(Math.sin(angle), 0, Math.cos(angle));
      tailPhases.push(phase);
    }
  }
  const tailGeometry = new BufferGeometry();
  tailGeometry.setAttribute('position', new Float32BufferAttribute(tailVertices, 3));
  tailGeometry.setAttribute('phase', new Float32BufferAttribute(tailPhases, 1));
  const tailMaterial = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
    vertexShader: `
      attribute float phase;
      varying float vPhase;
      void main() {
        vPhase = phase;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying float vPhase;
      void main() {
        vec3 tint = mix(vec3(.58, .31, .12), vec3(1., .86, .60), vPhase);
        gl_FragColor = vec4(tint, .08 + .5 * vPhase * vPhase);
      }
    `,
  });
  const tail = new LineSegments(tailGeometry, tailMaterial);
  tail.frustumCulled = false;
  scene.add(tail);

  return (time, activeLayer, fraction, pointerVisible, heroIsolation) => {
    tracks.forEach((track, layer) => {
      const progress = (time - (1.5 + layer * .5)) / .5;
      const drawn = Math.min(segments, Math.max(0, Math.floor(progress * segments)));
      track.geometry.setDrawRange(0, drawn * 2);
      track.visible = drawn > 0;
      const crown = smoothstep((layer + .5) / 12, .55, .70);
      track.material.opacity = (.58 - .36 * smoothstep(progress, 1, 1.65)) * (1 - heroIsolation * crown);
    });
    dustMaterial.uniforms.time.value = time;
    tail.visible = pointerVisible && fraction > 0;
    if (tail.visible) {
      const height = (activeLayer + .5) / 12;
      const radius = treeRadius * (1 - height) * .97;
      tail.position.y = treeBottom + height * treeHeight - .025;
      tail.rotation.y = fraction * fullTurn;
      tail.scale.set(radius, 1, radius);
      const first = Math.max(0, Math.ceil((1 - fraction / tailLength) * tailSegments));
      tail.geometry.setDrawRange(first * 2, (tailSegments - first) * 2);
    }
  };
}

function photoBuckets(photos) {
  const buckets = Array.from({ length: 12 }, () => []);
  for (const photo of photos) {
    const date = new Date(photo.date ?? NaN);
    if (Number.isFinite(date.getTime())) buckets[date.getUTCMonth()].push(photo);
  }
  return buckets.map(bucket => bucket.length ? bucket : photos);
}

// The geometry and all reveal states depend only on the requested time and seed.
export function createClockTree(scene, { photos, textures, seed = 2026 }) {
  const random = rng(seed);
  const buckets = photoBuckets(photos);
  const counts = Array.from({ length: 12 }, (_, layer) => Math.max(10, Math.round(100 * (1 - (layer + .5) / 12))));
  const leafCount = counts.reduce((total, count) => total + count, 0);
  const leaves = new PhotoField({ photos, textures, count: leafCount, size: .235, border: .004 });
  const positions = new Float32Array(leafCount * 3);
  const details = [];
  const markers = [];
  const quaternion = new Quaternion();
  let index = 0;

  for (let layer = 0; layer < 12; layer++) {
    const height = (layer + .5) / 12;
    const radius = treeRadius * (1 - height);
    const count = counts[layer];
    const marker = makeMonthMarker(layer + 1);
    marker.position.set(radius + .5, treeBottom + height * treeHeight, .18);
    marker.visible = false;
    scene.add(marker);
    markers.push(marker);
    for (let i = 0; i < count; i++, index++) {
      const fraction = (i + random() * .65) / count;
      const angle = fullTurn * fraction;
      const radial = radius * (.28 + .72 * Math.sqrt(random()));
      const y = treeBottom + height * treeHeight + (random() - .5) * .38;
      positions.set([Math.sin(angle) * radial, y, Math.cos(angle) * radial], index * 3);
      details.push({ angle, height, crown: smoothstep(height, .55, .70), reveal: 1.5 + layer * .5 + fraction * .5 });
      leaves.setPhoto(index, buckets[layer][i % buckets[layer].length]);
      leaves.setScale(index, .78 + random() * .4);
      leaves.setOpacity(index, 0);
      leaves.setTint(index, gold, 1);
      leaves.setQuaternion(index, quaternion.setFromAxisAngle(vertical, angle + Math.PI));
    }
  }
  leaves.setPositions(positions);
  leaves.update(0);
  // On the ride the ribbon photographs are in focus; lift the atlas mip level of the smaller leaves.
  const rideFocus = { value: 0 };
  for (const { material } of leaves.mesh.children) {
    const prepare = material.onBeforeCompile;
    material.onBeforeCompile = function(shader, renderer) {
      prepare.call(this, shader, renderer);
      shader.uniforms.rideFocus = rideFocus;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float rideFocus;')
        .replace('texture(map, atlasUv, photoBlur)', 'texture(map, atlasUv, photoBlur + 2.6 * rideFocus)')
        .replace('diffuseColor.a *= vAlpha;', 'diffuseColor.rgb *= 1. - .57 * rideFocus; diffuseColor.a *= vAlpha;');
    };
  }
  scene.add(leaves.mesh);

  const axis = makeAxis();
  scene.add(axis);
  const { pointer, tip } = makePointer();
  scene.add(pointer);
  const updateTracks = makeClockTracks(scene, seed);
  const star = makeClockStar();
  star.visible = false;
  scene.add(star);

  const lastOpacity = new Float32Array(leafCount).fill(-1);
  const lastTint = new Float32Array(leafCount).fill(-1);
  const lastFlip = new Float32Array(leafCount).fill(-1);

  function update(time, focus = 0, heroIsolation = 0) {
    rideFocus.value = focus;
    const scan = Math.max(0, Math.min(11.999999, (time - 1.5) / .5));
    const activeLayer = Math.floor(scan);
    const fraction = scan - activeLayer;
    pointer.visible = time >= 1.5 && time < 7.5;
    if (pointer.visible) {
      const height = (activeLayer + .5) / 12;
      const radius = treeRadius * (1 - height);
      pointer.position.y = treeBottom + height * treeHeight;
      pointer.rotation.y = fraction * fullTurn - Math.PI / 2;
      pointer.scale.x = radius;
      tip.scale.y = 1 / radius;
    }
    axis.visible = time < 9;
    const axisProgress = Math.min(1, Math.max(.001, time / 1.5));
    axis.scale.y = axisProgress;
    axis.position.y = treeBottom + (treeHeight + .8) * axisProgress / 2;
    axis.material.opacity = (.18 + .30 * smoothstep(time, 0, .5))
      * (1 - .70 * smoothstep(time, 1.5, 2.3)) * (1 - smoothstep(time, 8, 9));
    updateTracks(time, activeLayer, fraction, pointer.visible, heroIsolation);
    markers.forEach((marker, layer) => {
      const elapsed = time - (1.5 + layer * .5);
      const opacity = smoothstep(elapsed, 0, .09) * (1 - smoothstep(elapsed, .43, .75));
      marker.visible = opacity > .001;
      marker.material.opacity = opacity;
    });

    let wave = -2;
    if (time >= 7.5 && time < 8.7) wave = (time - 7.5) / 1;
    else if (time >= 27 && time < 29.5) wave = (time - 27) / 2.3;
    else if (time >= 30) {
      const phase = (time - 30) % 10;
      if (phase < 2.3) wave = phase / 2.3;
    }
    details.forEach((leaf, i) => {
      const elapsed = time - leaf.reveal;
      const opacity = Math.fround(smoothstep(elapsed, 0, .045) * (1 - heroIsolation * leaf.crown));
      const flip = Math.fround(smoothstep(elapsed, .015, .18));
      const highlight = Math.exp(-(((leaf.height - wave) / .075) ** 2));
      const tint = Math.fround(Math.min(1, 1 - .8 * flip + .42 * highlight * flip));
      if (opacity !== lastOpacity[i]) {
        leaves.setOpacity(i, opacity);
        lastOpacity[i] = opacity;
      }
      if (tint !== lastTint[i]) {
        leaves.setTint(i, gold, tint);
        lastTint[i] = tint;
      }
      if (flip !== lastFlip[i]) {
        leaves.setQuaternion(i, quaternion.setFromAxisAngle(vertical, leaf.angle + Math.PI * (1 - flip)));
        lastFlip[i] = flip;
      }
    });
    leaves.update(0);
  }

  update(0);
  return { update, star, leafCount };
}
