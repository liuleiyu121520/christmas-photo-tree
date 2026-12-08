import {
  CanvasTexture, DataArrayTexture, DoubleSide, GLSL3, InstancedBufferAttribute, InstancedMesh,
  LinearFilter, LinearMipmapLinearFilter, PlaneGeometry, ShaderMaterial, Texture,
} from 'three';
import { sphereScatter } from '../../engine/layouts.js';
import { assetUrl } from '../../engine/params.js';
import { rng } from '../../engine/random.js';

const detailColumns = 6;
const detailRows = 5;
const detailSize = 384;
const detailLimit = detailColumns * detailRows;

const vertexShader = `
  in vec3 photoA, photoB, colorA, colorB, scatter;
  in float detailSlot, variation, textMask;
  uniform vec2 gridSize, tileSize;
  uniform float seconds;
  flat out vec3 firstPhoto, secondPhoto, firstColor, secondColor;
  flat out float cell, detail, arrival, sparkle, textCoverage;
  out vec2 tileUV;

  vec2 spin(vec2 p, float a) {
    float c = cos(a), s = sin(a);
    return mat2(c, s, -s, c) * p;
  }

  void main() {
    cell = float(gl_InstanceID);
    tileUV = uv;
    firstPhoto = photoA;
    secondPhoto = photoB;
    firstColor = colorA;
    secondColor = colorB;
    detail = detailSlot;
    sparkle = variation;
    textCoverage = textMask;
    vec2 index = vec2(mod(cell, gridSize.x), floor(cell / gridSize.x));
    vec2 relative = (index + .5) / gridSize - .5;
    vec3 center = vec3(relative * gridSize * tileSize * vec2(1., -1.), 0.);
    float rim = length(relative) * 1.4142;
    float flip = smoothstep(13. + rim * .94, 14.06 + rim * .94, seconds);
    float takeoff = smoothstep(15. + variation * .27, 16.42 + variation * .38, seconds);
    float landing = smoothstep(18. + variation * .68, 20.58 + variation * .48, seconds);
    arrival = smoothstep(18. + variation * .68, 19.35 + variation * .68, seconds);
    float flight = takeoff * (1. - landing);
    float flightTime = clamp(seconds - 15., 0., 7.);
    vec3 cloud = scatter;
    cloud.xz = spin(cloud.xz, flightTime * .71);
    cloud.xy = spin(cloud.xy, -.32 + flightTime * .22);
    center = mix(center, cloud, flight);

    float fullTurn = 6.2831853;
    float rotation = mix(flip * 3.14159265 + (4. + 5. * variation) * flightTime, fullTurn * (4. + floor(variation * 3.)), landing);
    vec3 corner = vec3(position.xy * tileSize * (1. - .14 * flight), 0.);
    corner.yz = spin(corner.yz, flight * (2. + 5. * variation) * flightTime);
    corner.xz = spin(corner.xz, rotation);
    corner.xy = spin(corner.xy, flight * (variation - .5) * 8.);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(center + corner, 1.);
  }
`;

const fragmentShader = `
  precision highp sampler2DArray;
  uniform sampler2DArray photoAtlas;
  uniform sampler2D detailAtlas, heroPhoto;
  uniform vec2 tileCrop;
  uniform float atlasRow, seconds, tint, heroCell, heroReady, endPulse;
  uniform bool textEnding;
  flat in vec3 firstPhoto, secondPhoto, firstColor, secondColor;
  flat in float cell, detail, arrival, sparkle, textCoverage;
  in vec2 tileUV;
  out vec4 pixel;

  vec3 atlasColor(vec3 slot, vec2 uv) {
    return texture(photoAtlas, vec3((slot.xy + uv) / atlasRow, slot.z)).rgb;
  }

  vec3 toLinear(vec3 color) {
    return mix(color * .07739938, pow((color + .055) / 1.055, vec3(2.4)), step(.04045, color));
  }

  void main() {
    bool intro = heroCell == cell && seconds < 3.8;
    vec2 local = tileUV - .5;
    float edge = max(abs(local.x), abs(local.y));
    vec2 footprint = max(fwidth(tileUV), vec2(.0001));
    vec2 seam = clamp((abs(local) - .485) / footprint + .5, 0., 1.);
    float grout = max(seam.x, seam.y) * (intro ? smoothstep(3.35, 3.8, seconds) : 1.);
    float fineGrid = smoothstep(.03, .17, max(footprint.x, footprint.y));
    if (!gl_FrontFacing) {
      float bevel = smoothstep(.32, .49, edge);
      float light = .81 + sparkle * .34;
      vec3 ice = mix(vec3(.24, .58, .97), vec3(.51, .87, 1.26), bevel) * light;
      pixel = vec4(mix(ice, vec3(.048, .15, .29), grout * .67), 1.);
      return;
    }
    vec2 uv = clamp(local * tileCrop + .5, .005, .995);
    vec2 atlasUV = vec2(uv.x, 1. - uv.y);
    vec3 photo;
    if (detail >= 0.) {
      vec2 slot = vec2(mod(detail, 6.), floor(detail / 6.));
      photo = texture(detailAtlas, (slot + atlasUV) / vec2(6., 5.)).rgb;
    } else if (arrival >= 1.) {
      photo = atlasColor(secondPhoto, atlasUV);
    } else {
      photo = atlasColor(firstPhoto, atlasUV);
      if (arrival > 0.) photo = mix(photo, atlasColor(secondPhoto, atlasUV), arrival);
    }
    if (intro && heroReady > 0.) {
      float sharpen = 1. - smoothstep(3.35, 3.8, seconds);
      photo = mix(photo, texture(heroPhoto, uv).rgb, sharpen);
    }
    float glyph = smoothstep(.12, .53, textCoverage) * arrival;
    float tileTint = mix(tint, .55, glyph);
    vec3 color = toLinear(mix(photo, mix(firstColor, secondColor, arrival), tileTint));
    const vec3 luma = vec3(.2126, .7152, .0722);
    if (seconds >= 3.) color *= min(1., .77 / max(.001, dot(color, luma)));
    color = mix(color, vec3(.008, .015, .033), grout * mix(.91, .30, fineGrid));
    if (endPulse > 0.) {
      if (textEnding) {
        float brightness = max(dot(color, luma), .001);
        float peak = mix(.805, .855, smoothstep(.46, .80, brightness));
        color *= mix(1., max(1., peak / brightness), endPulse * glyph * (1. - grout));
      } else {
        float white = smoothstep(.66, .92, dot(secondColor, luma));
        float rim = smoothstep(.32, .48, edge) * (1. - grout);
        color += vec3(.54, .39, .23) * endPulse * white * (color * .13 + rim * smoothstep(.79, 1., sparkle));
      }
    }
    pixel = vec4(color, 1.);
  }
`;

function makeArrayTexture(textures, perRow, cell, maxTextureSize) {
  const side = perRow * Math.min(cell, 128, Math.floor(maxTextureSize / perRow));
  const layerSize = side * side * 4;
  const pixels = new Uint8Array(layerSize * textures.length);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  textures.forEach(({ image }, index) => {
    context.drawImage(image, 0, 0, side, side);
    pixels.set(context.getImageData(0, 0, side, side).data, index * layerSize);
  });
  const atlas = new DataArrayTexture(pixels, side, side, textures.length);
  atlas.magFilter = LinearFilter;
  atlas.minFilter = LinearMipmapLinearFilter;
  atlas.generateMipmaps = true;
  atlas.needsUpdate = true;
  return atlas;
}

function loadMedium(photo) {
  const image = new Image();
  image.src = assetUrl(photo.medium);
  return image.decode().then(() => image);
}

function drawSquare(context, image, x, y, size) {
  const side = Math.min(image.width, image.height);
  context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, x, y, size, size);
}

export async function createTiles({ renderer, cols, rows, width, photos, textures, manifest, mosaics, hero, seed }) {
  const count = cols * rows;
  const { first, second } = mosaics;
  const cellWidth = width / cols;
  const imagery = document.createElement('canvas');
  const slotSize = Math.min(detailSize, Math.floor(renderer.capabilities.maxTextureSize / detailColumns));
  imagery.width = detailColumns * slotSize;
  imagery.height = detailRows * slotSize;
  const detailContext = imagery.getContext('2d');
  const detailAtlas = new CanvasTexture(imagery);
  detailAtlas.flipY = false;
  detailAtlas.generateMipmaps = false;
  detailAtlas.minFilter = LinearFilter;
  const geometry = new PlaneGeometry();
  const detail = new InstancedBufferAttribute(new Float32Array(count).fill(-1), 1);
  geometry.setAttribute('detailSlot', detail);
  geometry.setAttribute('textMask', new InstancedBufferAttribute(second.textMask ?? new Uint8Array(count), 1, true));

  for (const [suffix, mosaic] of [['A', first], ['B', second]]) {
    const slots = new Uint16Array(count * 3);
    for (let i = 0; i < count; i++) {
      const photo = photos[mosaic.indices[i]];
      slots.set([photo.col, photo.row, photo.atlas], i * 3);
    }
    geometry.setAttribute('photo' + suffix, new InstancedBufferAttribute(slots, 3));
    geometry.setAttribute('color' + suffix, new InstancedBufferAttribute(mosaic.colors, 3, true));
  }

  const cloud = sphereScatter({ count, radius: rows * .43, seed: seed + 19 });
  for (let i = 0; i < cloud.length; i += 3) {
    cloud[i] *= cols > rows ? 1.32 : .76;
    cloud[i + 1] *= 1.03;
    cloud[i + 2] *= .69;
  }
  const random = rng(seed + 97);
  geometry.setAttribute('scatter', new InstancedBufferAttribute(cloud, 3));
  geometry.setAttribute('variation', new InstancedBufferAttribute(Float32Array.from({ length: count }, random), 1));

  const heroPhoto = new Texture();
  const uniforms = {
    photoAtlas: { value: makeArrayTexture(textures, manifest.perRow, manifest.cell, renderer.capabilities.maxTextureSize) },
    detailAtlas: { value: detailAtlas },
    heroPhoto: { value: heroPhoto },
    heroReady: { value: 0 },
    heroCell: { value: hero },
    gridSize: { value: [cols, rows] },
    tileSize: { value: [cellWidth, 1] },
    tileCrop: { value: [Math.min(cellWidth, 1), Math.min(1 / cellWidth, 1)] },
    atlasRow: { value: manifest.perRow },
    seconds: { value: 0 },
    tint: { value: 0 },
    endPulse: { value: 0 },
    textEnding: { value: Boolean(second.textMask) },
  };
  const opening = await loadMedium(photos[first.indices[hero]]).catch(() => null);
  if (opening) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.min(opening.width, opening.height);
    drawSquare(canvas.getContext('2d'), opening, 0, 0, canvas.width);
    heroPhoto.image = canvas;
    heroPhoto.needsUpdate = true;
    uniforms.heroReady.value = 1;
  }
  const material = new ShaderMaterial({ vertexShader, fragmentShader, uniforms, glslVersion: GLSL3, side: DoubleSide, toneMapped: false });
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;

  const slots = Array(detailLimit).fill(null);
  const cells = new Map();
  const failed = new Set();
  function updateDetail(indices, mosaic) {
    const visible = new Set(indices);
    for (const [index, entry] of cells) {
      if (visible.has(index) && entry.mosaic === mosaic) continue;
      detail.setX(index, -1);
      detail.needsUpdate = true;
      slots[entry.slot] = null;
      cells.delete(index);
    }
    for (const index of indices) {
      const photo = photos[mosaic.indices[index]];
      if (cells.has(index) || failed.has(photo.id)) continue;
      const slot = slots.indexOf(null);
      if (slot < 0) break;
      const entry = { slot, mosaic };
      slots[slot] = entry;
      cells.set(index, entry);
      loadMedium(photo).then(image => {
        if (cells.get(index) !== entry) return;
        drawSquare(detailContext, image, slot % detailColumns * slotSize, Math.floor(slot / detailColumns) * slotSize, slotSize);
        detailAtlas.needsUpdate = true;
        detail.setX(index, slot);
        detail.needsUpdate = true;
      }).catch(() => {
        failed.add(photo.id);
        if (cells.get(index) !== entry) return;
        slots[slot] = null;
        cells.delete(index);
      });
    }
  }

  return { mesh, uniforms, detailLimit, updateDetail };
}
