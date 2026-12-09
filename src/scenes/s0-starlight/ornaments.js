import {
  BufferGeometry, Color, Float32BufferAttribute, Group, LineSegments, Mesh,
  ShaderMaterial, TextureLoader, Uint16BufferAttribute, Vector3, SRGBColorSpace, PlaneGeometry,
} from 'three';
import { assetUrl } from '../../engine/params.js';
import { rng } from '../../engine/random.js';

const revealVertex = `
  float reveal(float time, float start) {
    float progress = clamp((time - start) / .28, 0.0, 1.0);
    return smoothstep(0.0, .55, progress) * (1.0 + .30 * sin(progress * 3.14159265));
  }
`;

function quadGeometry(items, includeTile = false) {
  const positions = [], centers = [], appearance = [], colors = [], tiles = [], indices = [], photoData = [];
  const corners = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]];
  items.forEach((item, index) => {
    for (const [x, y] of corners) {
      positions.push(x, y, 0);
      centers.push(...item.center);
      appearance.push(item.size, item.start, item.featured ? 1 : 0, item.memoryRank ?? -1);
      if (includeTile) photoData.push(item.id, item.waveRank, item.captureAt);
      colors.push(...item.color);
      if (includeTile) tiles.push(...item.tile);
    }
    const first = index * 4;
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('center', new Float32BufferAttribute(centers, 3));
  geometry.setAttribute('appearance', new Float32BufferAttribute(appearance, 4));
  geometry.setAttribute('ornamentColor', new Float32BufferAttribute(colors, 3));
  if (includeTile) {
    geometry.setAttribute('tile', new Float32BufferAttribute(tiles, 4));
    geometry.setAttribute('photoData', new Float32BufferAttribute(photoData, 3));
  }
  geometry.setIndex(new Uint16BufferAttribute(indices, 1));
  return geometry;
}

const quadVertex = `
  attribute vec3 center, ornamentColor;
  attribute vec4 appearance;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vFeatured, vDefocus;
  uniform float time, focus, focusDepth;
  ${revealVertex}
  void main() {
    vUv = position.xy + .5;
    vColor = ornamentColor;
    vFeatured = appearance.z;
    vec4 eye = modelViewMatrix * vec4(center, 1.0);
    vDefocus = focus * smoothstep(.09, .60, abs(-eye.z - focusDepth));
    eye.xy += position.xy * appearance.x * (1.0 + vDefocus * .28) * reveal(time, appearance.y);
    gl_Position = projectionMatrix * eye;
  }
`;

function photoMaterial(texture) {
  return new ShaderMaterial({
    uniforms: {
      image: { value: texture }, time: { value: 0 },
      selectedIndex: { value: -1 }, selectedMix: { value: 0 }, memories: { value: 1 },
      memoryWave: { value: -1 },
      focus: { value: 0 }, focusDepth: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: quadVertex.replace('attribute vec3 center, ornamentColor;', `
      attribute vec3 center, ornamentColor;
      attribute vec3 photoData;
      attribute vec4 tile;
      varying vec4 vTile;
      varying float vRank, vId, vWaveRank, vCaptureAt;
    `).replace('vColor = ornamentColor;', `
      vColor = ornamentColor;
      vTile = tile;
      vRank = appearance.w;
      vId = photoData.x;
      vWaveRank = photoData.y;
      vCaptureAt = photoData.z;
    `)
      .replace('eye.xy += position.xy * appearance.x', 'eye.xy += vec2(position.x, position.y * 1.18) * appearance.x * 1.42'),
    fragmentShader: `
      uniform sampler2D image;
      uniform float time, selectedIndex, selectedMix, memories, memoryWave;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vFeatured, vRank, vId, vDefocus, vWaveRank, vCaptureAt;
      varying vec4 vTile;
      void main() {
        float visible = 1.0 - selectedMix * (1.0 - step(.5, abs(vId - selectedIndex)));
        if (visible < .001) discard;
        vec2 p = (vUv - .5) * vec2(2.0, 2.36) * 1.42;
        float cap = step(abs(p.x), .13) * step(.92, p.y) * step(p.y, 1.10);
        float handle = (1.0 - smoothstep(.025, .055, abs(length((p - vec2(0.0, 1.10)) * vec2(1.0, 1.4)) - .075)))
          * step(1.065, p.y);
        if (cap + handle > .1) {
          float shine = .76 + .32 * (1.0 - smoothstep(.0,.13,abs(p.x + .035)));
          float capOpacity = pow(1.0 - vDefocus, 2.3);
          gl_FragColor = vec4(vec3(1.12, .77, .29) * shine, visible * clamp(cap + handle, 0.0, 1.0) * capOpacity);
          return;
        }
        float radius = length(p);
        float captureAge = time - vCaptureAt;
        float captureFlash = step(0.0, captureAge) * (1.0 - smoothstep(0.0, .3, captureAge));
        if (radius > 1.0) {
          float waveRadius = 1.02 + .32 * clamp(captureAge / .3, 0.0, 1.0);
          float ring = (1.0 - smoothstep(.018, .045, abs(radius - waveRadius))) * captureFlash;
          if (ring < .001) discard;
          gl_FragColor = vec4(.66, .84, 1.08, visible * ring * .78 * (1.0 - vDefocus));
          return;
        }
        vec2 photoUv = mix(vec2(.025), vec2(.975), p * .5 + .5);
        vec3 photograph = texture2D(image, vTile.xy + photoUv * vTile.zw, vDefocus * 4.0).rgb;
        float luminance = dot(photograph, vec3(.2126, .7152, .0722));
        photograph = clamp(mix(vec3(luminance), photograph, 1.3) * 1.2, 0.0, 1.0);
        float sphere = sqrt(max(0.0, 1.0 - radius * radius));
        float rim = pow(radius, 6.0);
        float highlight = (1.0 - smoothstep(.09, .19 + .28 * vDefocus, length(p - vec2(-.34, .43)))) * (1.0 - .75 * vDefocus);
        float featured = vFeatured * smoothstep(23.0, 23.5, time) * (1.0 - smoothstep(24.3, 24.8, time)) * memories;
        float filled = step(vCaptureAt, time);
        vec3 emptyGlass = vec3(.10, .19, .27) * (.48 + .18 * sphere);
        vec3 glass = mix(emptyGlass, photograph * (.77 + .23 * sphere), filled)
          * (1.0 + featured * .25);
        glass += vec3(.52, .69, .85) * rim * (.70 + featured * .20) + vec3(1.55) * highlight;
        glass *= 1.0 + captureFlash;
        float waveProgress = clamp((memoryWave - vWaveRank * .05) / .3, 0.0, 1.0);
        glass *= 1.0 + .40 * sin(waveProgress * 3.14159265);
        float edge = 1.0 - smoothstep(.91 - .42 * vDefocus, 1.0, radius);
        float glassAlpha = mix(.22 + .38 * rim + .35 * highlight, 1.0, filled);
        gl_FragColor = vec4(glass, visible * edge * mix(.96, .50, vDefocus) * glassAlpha);
      }
    `,
  });
}

function makeFocusedPhoto(root) {
  const material = new ShaderMaterial({
    uniforms: {
      image: { value: null }, center: { value: new Vector3() }, size: { value: .2 },
      alpha: { value: 0 }, aspect: { value: 1 }, time: { value: 0 }, highlight: { value: 1 }, blur: { value: 0 },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      uniform vec3 center;
      uniform float size;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 eye = modelViewMatrix * vec4(center, 1.0);
        eye.xy += position.xy * vec2(1.04, 1.54) * size;
        gl_Position = projectionMatrix * eye;
      }
    `,
    fragmentShader: `
      uniform sampler2D image;
      uniform float alpha, aspect, time, highlight, blur;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - .5) * vec2(2.08, 3.08);
        float r = length(p);
        float wire = (1.0 - smoothstep(.012, .026, abs(p.x))) * smoothstep(1.06,1.10,p.y)
          * (1.0 - smoothstep(1.46,1.51,p.y));
        float cap = (1.0 - smoothstep(.105,.14,abs(p.x))) * smoothstep(.90,.93,p.y)
          * (1.0 - smoothstep(1.075,1.105,p.y));
        float loop = (1.0 - smoothstep(.015,.04,abs(length((p-vec2(0.,1.12))*vec2(1.,1.28))-.065)))
          * step(1.075,p.y);
        if (r > 1.0 && wire + cap + loop < .002) discard;
        if (wire + cap + loop > .001 && p.y > .89) {
          float shine = .70 + .50 * (1. - smoothstep(.0,.16,abs(p.x+.045)));
          gl_FragColor = vec4(vec3(.92,.67,.28) * shine, alpha * clamp(wire+cap+loop,0.,1.));
          return;
        }
        vec2 photoUv = p / 1.64 + .5;
        if (aspect > 1.) photoUv.x = (photoUv.x - .5) / aspect + .5;
        else photoUv.y = (photoUv.y - .5) * aspect + .5;
        vec3 photograph = texture2D(image, clamp(photoUv,0.,1.), blur * 5.).rgb;
        float luminance = dot(photograph, vec3(.2126,.7152,.0722));
        photograph = clamp(mix(vec3(luminance), photograph, 1.20) * 1.08,0.,1.);
        float imageMask = 1. - smoothstep(.805,.837,r);
        vec3 glass = mix(vec3(.045,.102,.165), photograph, imageMask);
        float fresnel = smoothstep(.70,.98,r);
        float rim = exp(-pow((r-.928)*29.,2.));
        float reflection = exp(-pow((r-.82)*58.,2.)) * smoothstep(.02,.48,-p.x) * smoothstep(-.06,.37,p.y);
        float specular = (1. - smoothstep(.055,.115 + .22 * blur,length(p-vec2(-.32,.46)))) * (1. - .6 * blur);
        float streak = exp(-pow((p.y + .53 + .10*sin(p.x*4. + time*.12))*42.,2.))
          * (1.-smoothstep(.52,.87,abs(p.x))) * (1.-smoothstep(.72,.92,r));
        float flecks = pow(max(0.,sin(p.x*92.+time*.37)*sin(p.x*57.-time*.29)),25.)
          * smoothstep(.10,.65,-p.y) * (1.-smoothstep(.74,.98,r));
        glass *= highlight * (.91 + .09 * sqrt(max(0.,1.-r*r)));
        glass += vec3(.30,.49,.66) * fresnel * .46 + vec3(.70,.85,1.) * rim * .60;
        glass += vec3(.75,.90,1.) * reflection*.75 + vec3(1.35,1.45,1.52)*specular*.90;
        glass += vec3(.43,.70,.98) * (streak*.23 + flecks*.16);
        gl_FragColor = vec4(glass, alpha * (1.-smoothstep(.975 - .26 * blur,1.0,r)));
      }
    `,
  });
  const object = new Mesh(new PlaneGeometry(1, 1), material);
  object.frustumCulled = false;
  object.renderOrder = 100;
  object.visible = false;
  root.add(object);
  return object;
}

function baubleMaterial() {
  return new ShaderMaterial({
    uniforms: { time: { value: 0 }, focus: { value: 0 }, focusDepth: { value: 0 } },
    transparent: true,
    depthWrite: false,
    vertexShader: quadVertex,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vDefocus;
      void main() {
        vec2 p = (vUv - .5) * 2.0;
        float radius = length(p);
        if (radius > 1.0) discard;
        float sphere = sqrt(max(0.0, 1.0 - radius * radius));
        float highlight = exp(-dot(p - vec2(-.32, .38), p - vec2(-.32, .38)) * mix(30.0, 7.0, vDefocus));
        vec3 color = vColor * (.32 + .72 * sphere) + vec3(.72) * highlight * (1.0 - .70 * vDefocus);
        float edge = 1.0 - smoothstep(.87 - .40 * vDefocus, 1.0, radius);
        gl_FragColor = vec4(color, edge * mix(1.0, .48, vDefocus));
      }
    `,
  });
}

function lineGeometry(items, makeLines) {
  const positions = [], centers = [], starts = [];
  const lines = makeLines();
  for (const item of items) {
    const tangent = [-Math.sin(item.angle), 0, Math.cos(item.angle)];
    for (const [x, y] of lines) {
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

function lineMaterial(color, bell = false) {
  return new ShaderMaterial({
    uniforms: {
      time: { value: 0 }, color: { value: new Color(color) },
      focus: { value: 0 }, focusDepth: { value: 0 }, dimBell: { value: bell ? 1 : 0 },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec3 center;
      attribute float start;
      uniform float time, focus, focusDepth;
      varying float vDefocus;
      ${revealVertex}
      void main() {
        vec3 point = center + position * reveal(time, start);
        vec4 eye = modelViewMatrix * vec4(point, 1.0);
        vec4 focusEye = modelViewMatrix * vec4(center, 1.0);
        vDefocus = focus * smoothstep(.09, .60, abs(-focusEye.z - focusDepth));
        gl_Position = projectionMatrix * eye;
      }
    `,
    fragmentShader: `
      uniform vec3 color;
      uniform float focus, dimBell;
      varying float vDefocus;
      void main() {
        float opacity = .85 * pow(1.0 - vDefocus, 2.3);
        gl_FragColor = vec4(color * (1.0 - .40 * focus * dimBell), opacity);
      }
    `,
  });
}

export function createOrnaments(group, { photos, textures, seed = 2026 }) {
  const random = rng(seed + 401);
  const root = new Group();
  root.name = 'S0 ornaments';
  group.add(root);
  const materials = [];
  const photoMaterials = [];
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
    const placementIndex = index === 0 ? 5 : index <= 5 ? index - 1 : index;
    const placement = makePlacement(placementIndex, .33);
    if (index === 0) {
      const radius = Math.hypot(placement.center[0], placement.center[2]);
      // The tree rotates during the approach, so this local angle faces the camera at 13 seconds.
      placement.angle = .53;
      placement.center[0] = Math.cos(placement.angle) * radius;
      placement.center[2] = Math.sin(placement.angle) * radius;
    }
    return {
      ...placement, id: index, photo, size: .20, color: [1, 1, 1], featured: index === 0, kind: 'orb',
      captureAt: 0,
      tile: [photo.col / perRow, 1 - (photo.row + 1) / perRow, 1 / perRow, 1 / perRow],
    };
  });
  [...photoItems].sort((a, b) =>
    b.center[1] + .28 * Math.sin(b.id * 2.1) - a.center[1] - .28 * Math.sin(a.id * 2.1))
    .forEach((item, rank) => { item.captureAt = 17 + 3.5 * rank / (photoItems.length - 1); });
  const hero = photoItems[0];
  [...photoItems].sort((a, b) => a.center[1] - b.center[1])
    .forEach((item, rank) => { item.waveRank = rank; });
  const focusPoint = new Vector3().fromArray(hero.center);
  const memorySequence = photoItems
    .filter(item => item !== hero && item.center[0] * .85 + item.center[2] * .53 > 0)
    .sort((a, b) => focusPoint.distanceToSquared(new Vector3().fromArray(a.center))
      - focusPoint.distanceToSquared(new Vector3().fromArray(b.center)));
  memorySequence.forEach((item, rank) => { item.memoryRank = rank; });

  const focusedPhoto = makeFocusedPhoto(root);
  const mediumCache = new Map();
  const loader = new TextureLoader();
  function preparePhoto(item) {
    const path = item.photo.medium;
    if (!mediumCache.has(path)) {
      const pending = loader.loadAsync(assetUrl(path)).then(texture => {
        texture.colorSpace = SRGBColorSpace;
        return texture;
      }).catch(error => {
        mediumCache.delete(path);
        throw error;
      });
      mediumCache.set(path, pending);
    }
    return mediumCache.get(path).then(texture => {
      item.texture = texture;
      return texture;
    });
  }
  const ready = preparePhoto(hero);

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
    photoMaterials.push(material);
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
  const occupied = [...photoItems, ...baubles];

  for (const [count, phase, lines, color] of [
    [8, 2.05, bellLines, '#e5bd72'],
    [14, 3.21, snowflakeLines, '#c9e4f4'],
  ]) {
    const items = Array.from({ length: count }, (_, index) => makePlacement(index, phase));
    occupied.push(...items.map(item => ({ ...item, size: .18 })));
    const material = lineMaterial(color, count === 8);
    const mesh = new LineSegments(lineGeometry(items, lines), material);
    mesh.frustumCulled = false;
    root.add(mesh);
    materials.push(material);
  }

  const point = new Vector3();
  let currentTime = 0;
  return {
    hero,
    items: photoItems,
    occupied,
    ready,
    preparePhoto,
    update(time, shotItem = null, focusAmount = 0, automatic = true, focusDepth = 0, memoryWave = -1, secondary = null) {
      currentTime = time;
      for (const material of materials) {
        material.uniforms.time.value = time;
        if (material.uniforms.focus) material.uniforms.focus.value = focusAmount;
        if (material.uniforms.focusDepth) material.uniforms.focusDepth.value = focusDepth;
      }
      const primary = photoItems.includes(shotItem) ? shotItem : null;
      const secondaryItem = photoItems.includes(secondary?.item) ? secondary.item : null;
      const selected = primary ?? secondaryItem ?? (shotItem ? null : hero);
      const amount = Math.max(0, Math.min(1, focusAmount));
      const featuredAmount = secondary?.featuredAmount ?? (secondaryItem && !primary ? secondary.amount : 1) ?? 1;
      const weight = Math.max(0, Math.min(1, featuredAmount));
      const displayed = selected?.texture && time >= selected.captureAt && amount > .001 ? amount * weight : 0;
      for (const material of photoMaterials) {
        material.uniforms.selectedIndex.value = selected?.id ?? -1;
        material.uniforms.selectedMix.value = displayed;
        material.uniforms.memories.value = automatic ? 1 : 0;
        material.uniforms.memoryWave.value = memoryWave;
      }
      focusedPhoto.visible = displayed > 0;
      if (focusedPhoto.visible) {
        const uniforms = focusedPhoto.material.uniforms;
        uniforms.image.value = selected.texture;
        uniforms.center.value.fromArray(selected.center);
        uniforms.size.value = selected.size;
        uniforms.alpha.value = displayed;
        uniforms.time.value = time;
        uniforms.blur.value = Math.max(0, Math.min(1, secondary?.blur ?? (secondary?.featuredAmount === undefined ? 0 : 1 - weight)));
        const image = selected.texture.image;
        uniforms.aspect.value = image.width / image.height;
        const rise = Math.max(0, Math.min(1, (time - 23) / .5));
        const fade = 1 - Math.max(0, Math.min(1, (time - 24.3) / .5));
        uniforms.highlight.value = automatic && selected === hero ? 1 + .25 * rise * fade : 1;
      }
      root.visible = time >= 8;
    },
    pick(raycaster) {
      let closest = Infinity;
      let selected = null;
      root.updateWorldMatrix(true, false);
      for (const item of photoItems) {
        if (currentTime < item.captureAt) continue;
        point.fromArray(item.center).applyMatrix4(root.matrixWorld);
        const alongRay = point.clone().sub(raycaster.ray.origin).dot(raycaster.ray.direction);
        if (alongRay > 0 && alongRay < closest && raycaster.ray.distanceSqToPoint(point) <= .14 * .14) {
          closest = alongRay;
          selected = item;
        }
      }
      return selected;
    },
  };
}
