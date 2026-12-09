import {
  BufferGeometry, Color, Float32BufferAttribute, Group, LineSegments, Mesh,
  ShaderMaterial, Uint16BufferAttribute, Vector3,
} from 'three';
import { rng } from '../../engine/random.js';

const revealVertex = `
  float reveal(float time, float start) {
    float progress = clamp((time - start) / .28, 0.0, 1.0);
    return smoothstep(0.0, .55, progress) * (1.0 + .30 * sin(progress * 3.14159265));
  }
`;

function quadGeometry(items, includeTile = false) {
  const positions = [], centers = [], appearance = [], colors = [], tiles = [], indices = [];
  const corners = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]];
  items.forEach((item, index) => {
    for (const [x, y] of corners) {
      positions.push(x, y, 0);
      centers.push(...item.center);
      appearance.push(item.size, item.start, item.featured ? 1 : 0);
      colors.push(...item.color);
      if (includeTile) tiles.push(...item.tile);
    }
    const first = index * 4;
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('center', new Float32BufferAttribute(centers, 3));
  geometry.setAttribute('appearance', new Float32BufferAttribute(appearance, 3));
  geometry.setAttribute('ornamentColor', new Float32BufferAttribute(colors, 3));
  if (includeTile) geometry.setAttribute('tile', new Float32BufferAttribute(tiles, 4));
  geometry.setIndex(new Uint16BufferAttribute(indices, 1));
  return geometry;
}

const quadVertex = `
  attribute vec3 center, appearance, ornamentColor;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vFeatured;
  uniform float time;
  ${revealVertex}
  void main() {
    vUv = position.xy + .5;
    vColor = ornamentColor;
    vFeatured = appearance.z;
    vec4 eye = modelViewMatrix * vec4(center, 1.0);
    eye.xy += position.xy * appearance.x * reveal(time, appearance.y);
    gl_Position = projectionMatrix * eye;
  }
`;

function photoMaterial(texture) {
  return new ShaderMaterial({
    uniforms: { image: { value: texture }, time: { value: 0 } },
    transparent: true,
    depthWrite: false,
    vertexShader: quadVertex.replace('attribute vec3 center, appearance, ornamentColor;', `
      attribute vec3 center, appearance, ornamentColor;
      attribute vec4 tile;
      varying vec4 vTile;
    `).replace('vColor = ornamentColor;', 'vColor = ornamentColor; vTile = tile;')
      .replace('eye.xy += position.xy * appearance.x', 'eye.xy += vec2(position.x, position.y * 1.18) * appearance.x'),
    fragmentShader: `
      uniform sampler2D image;
      uniform float time;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vFeatured;
      varying vec4 vTile;
      void main() {
        vec2 p = (vUv - .5) * vec2(2.0, 2.36);
        float cap = step(abs(p.x), .13) * step(.92, p.y) * step(p.y, 1.10);
        float handle = (1.0 - smoothstep(.025, .055, abs(length((p - vec2(0.0, 1.10)) * vec2(1.0, 1.4)) - .075)))
          * step(1.065, p.y);
        if (cap + handle > .1) {
          float shine = .76 + .32 * (1.0 - smoothstep(.0,.13,abs(p.x + .035)));
          gl_FragColor = vec4(vec3(1.12, .77, .29) * shine, clamp(cap + handle, 0.0, 1.0));
          return;
        }
        float radius = length(p);
        if (radius > 1.0) discard;
        vec2 photoUv = mix(vec2(.025), vec2(.975), p * .5 + .5);
        vec3 photograph = texture2D(image, vTile.xy + photoUv * vTile.zw).rgb;
        float luminance = dot(photograph, vec3(.2126, .7152, .0722));
        photograph = clamp(mix(vec3(luminance), photograph, 1.3) * 1.2, 0.0, 1.0);
        float sphere = sqrt(max(0.0, 1.0 - radius * radius));
        float rim = pow(radius, 6.0);
        float highlight = 1.0 - smoothstep(.09, .19, length(p - vec2(-.34, .43)));
        float featured = vFeatured * smoothstep(12.0, 13.0, time) * (1.0 - smoothstep(17.0, 18.0, time));
        vec3 glass = photograph * (.77 + .23 * sphere + featured * .40);
        glass += vec3(.52, .69, .85) * rim * (.70 + featured * .20) + vec3(1.55) * highlight;
        gl_FragColor = vec4(glass, (1.0 - smoothstep(.91, 1.0, radius)) * .96);
      }
    `,
  });
}

function baubleMaterial() {
  return new ShaderMaterial({
    uniforms: { time: { value: 0 } },
    transparent: true,
    depthWrite: false,
    vertexShader: quadVertex,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vec2 p = (vUv - .5) * 2.0;
        float radius = length(p);
        if (radius > 1.0) discard;
        float sphere = sqrt(max(0.0, 1.0 - radius * radius));
        float highlight = exp(-dot(p - vec2(-.32, .38), p - vec2(-.32, .38)) * 30.0);
        vec3 color = vColor * (.32 + .72 * sphere) + vec3(.72) * highlight;
        gl_FragColor = vec4(color, 1.0 - smoothstep(.87, 1.0, radius));
      }
    `,
  });
}

function lineGeometry(items, makeLines) {
  const positions = [], centers = [], starts = [];
  for (const item of items) {
    const tangent = [-Math.sin(item.angle), 0, Math.cos(item.angle)];
    for (const [x, y] of makeLines()) {
      positions.push(tangent[0] * x, y, tangent[2] * x);
      centers.push(...item.center);
      starts.push(item.start);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('center', new Float32BufferAttribute(centers, 3));
  geometry.setAttribute('start', new Float32BufferAttribute(starts, 1));
  return geometry;
}

function addLine(points, a, b) {
  points.push(a, b);
}

function bellLines() {
  const points = [];
  const arc = (xRadius, yRadius, cx, cy, begin, end, steps) => {
    for (let i = 0; i < steps; i++) {
      const a = begin + (end - begin) * i / steps;
      const b = begin + (end - begin) * (i + 1) / steps;
      addLine(points, [cx + Math.cos(a) * xRadius, cy + Math.sin(a) * yRadius],
        [cx + Math.cos(b) * xRadius, cy + Math.sin(b) * yRadius]);
    }
  };
  arc(.035, .035, 0, .18, 0, Math.PI * 2, 10);
  arc(.135, .16, 0, -.015, 0, Math.PI, 12);
  arc(.148, .035, 0, -.15, Math.PI, Math.PI * 2, 9);
  arc(.148, .035, 0, -.15, 0, Math.PI, 9);
  arc(.045, .035, 0, -.185, Math.PI, Math.PI * 2, 6);
  addLine(points, [-.135, -.015], [-.148, -.15]);
  addLine(points, [.135, -.015], [.148, -.15]);
  addLine(points, [-.07, -.15], [-.055, .095]);
  addLine(points, [.07, -.15], [.055, .095]);
  addLine(points, [0, -.15], [0, .145]);
  return points;
}

function snowflakeLines() {
  const points = [];
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3;
    const x = Math.cos(angle), y = Math.sin(angle);
    addLine(points, [0, 0], [x * .18, y * .18]);
    for (const side of [-1, 1]) {
      const branch = angle + side * 2.32;
      addLine(points, [x * .12, y * .12], [x * .12 + Math.cos(branch) * .055, y * .12 + Math.sin(branch) * .055]);
    }
  }
  return points;
}

function lineMaterial(color) {
  return new ShaderMaterial({
    uniforms: { time: { value: 0 }, color: { value: new Color(color) } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec3 center;
      attribute float start;
      uniform float time;
      ${revealVertex}
      void main() {
        vec3 point = center + position * reveal(time, start);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(point, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 color;
      void main() { gl_FragColor = vec4(color, .85); }
    `,
  });
}

export function createOrnaments(group, { photos, textures, seed = 2026 }) {
  const random = rng(seed + 401);
  const root = new Group();
  group.add(root);
  const materials = [];
  const orderedPhotos = [...photos].sort((a, b) => Number(Boolean(b.isHero)) - Number(Boolean(a.isHero)));
  const makePlacement = (index, phase) => {
    const layer = index % 10;
    const y = .47 + layer * .73 + (random() - .5) * .18;
    const radius = 3.65 * Math.pow(1 - y / 8, .91) * (.90 + random() * .067);
    const angle = index * 2.399963 + phase;
    return {
      center: [Math.cos(angle) * radius, y, Math.sin(angle) * radius],
      angle,
      start: 8 + .6 * y / 8,
    };
  };

  const photoItems = Array.from({ length: 32 }, (_, index) => {
    const photo = orderedPhotos[index % orderedPhotos.length];
    const perRow = textures[photo.atlas].userData.perRow ?? 16;
    const placementIndex = index === 0 ? 4 : index <= 4 ? index - 1 : index;
    const placement = makePlacement(placementIndex, .33);
    if (index === 0) {
      const radius = Math.hypot(placement.center[0], placement.center[2]);
      placement.angle = .28;
      placement.center[0] = Math.cos(placement.angle) * radius;
      placement.center[2] = Math.sin(placement.angle) * radius;
    }
    return {
      ...placement, photo, size: .20, color: [1, 1, 1], featured: index === 0,
      tile: [photo.col / perRow, 1 - (photo.row + 1) / perRow, 1 / perRow, 1 / perRow],
    };
  });
  const photosByAtlas = new Map();
  for (const item of photoItems) {
    const items = photosByAtlas.get(item.photo.atlas) ?? [];
    items.push(item);
    photosByAtlas.set(item.photo.atlas, items);
  }
  for (const [atlas, items] of photosByAtlas) {
    const material = photoMaterial(textures[atlas]);
    const mesh = new Mesh(quadGeometry(items, true), material);
    mesh.frustumCulled = false;
    root.add(mesh);
    materials.push(material);
  }

  const palette = ['#cd1f38', '#efbf51', '#cbd8e5', '#4b9b73'].map(value => new Color(value).toArray());
  const baubles = Array.from({ length: 30 }, (_, index) => ({
    ...makePlacement(index, 1.37), size: .068 + random() * .016,
    color: palette[index % palette.length],
  }));
  const baubleShader = baubleMaterial();
  const baubleMesh = new Mesh(quadGeometry(baubles), baubleShader);
  baubleMesh.frustumCulled = false;
  root.add(baubleMesh);
  materials.push(baubleShader);

  for (const [count, phase, lines, color] of [
    [8, 2.05, bellLines, '#e5bd72'],
    [14, 3.21, snowflakeLines, '#c9e4f4'],
  ]) {
    const items = Array.from({ length: count }, (_, index) => makePlacement(index, phase));
    const material = lineMaterial(color);
    const mesh = new LineSegments(lineGeometry(items, lines), material);
    mesh.frustumCulled = false;
    root.add(mesh);
    materials.push(material);
  }

  const point = new Vector3();
  let currentTime = 0;
  return {
    update(time) {
      currentTime = time;
      for (const material of materials) material.uniforms.time.value = time;
      root.visible = time >= 8;
    },
    pick(raycaster) {
      let closest = Infinity;
      let selected = null;
      root.updateWorldMatrix(true, false);
      for (const item of photoItems) {
        if (currentTime < item.start) continue;
        point.fromArray(item.center).applyMatrix4(root.matrixWorld);
        const alongRay = point.clone().sub(raycaster.ray.origin).dot(raycaster.ray.direction);
        if (alongRay > 0 && alongRay < closest && raycaster.ray.distanceSqToPoint(point) <= .14 * .14) {
          closest = alongRay;
          selected = item.photo;
        }
      }
      return selected;
    },
  };
}
