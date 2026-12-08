import {
  AdditiveBlending, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh,
  Matrix4, PlaneGeometry, ShaderMaterial, Vector3,
} from 'three';
import { capacity } from './show.js';

const matrix = new Matrix4();
const scale = new Vector3();
const rotation = new Matrix4();
const pictureVertex = `
  attribute vec4 tile, ink;
  varying vec4 vTile, vInk;
  varying vec2 vUv;
  void main() {
    vUv = uv; vTile = tile; vInk = ink;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
  }
`;

function batch(scene, count, material, order) {
  const geometry = new PlaneGeometry();
  const ink = new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage);
  geometry.setAttribute('ink', ink);
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.count = 0;
  scene.add(mesh);
  return { mesh, geometry, ink, used: 0 };
}

function place(item, x, y, z, w, h, spin, color, alpha, horizontal = false) {
  const i = item.used++;
  matrix.makeRotationZ(spin).scale(scale.set(w, h, 1));
  if (horizontal) matrix.premultiply(rotation.makeRotationX(-Math.PI / 2));
  matrix.setPosition(x, y, z);
  item.mesh.setMatrixAt(i, matrix);
  item.ink.setXYZW(i, color.r, color.g, color.b, alpha);
}

function upload(item) {
  item.mesh.count = item.used;
  if (!item.used) return;
  item.mesh.instanceMatrix.clearUpdateRanges();
  item.mesh.instanceMatrix.addUpdateRange(0, item.used * 16);
  item.mesh.instanceMatrix.needsUpdate = true;
  item.ink.clearUpdateRanges();
  item.ink.addUpdateRange(0, item.used * 4);
  item.ink.needsUpdate = true;
}

export function makePhotoSparks(scene, photos, textures, random) {
  const order = [...photos];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const slots = Array.from({ length: capacity }, (_, i) => order[i % order.length]);
  const groups = new Map();
  let total = 0;
  for (const [atlas, texture] of textures.entries()) {
    const cards = slots.filter(photo => photo.atlas === atlas);
    if (!cards.length) continue;
    const material = new ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { atlas: { value: texture } },
      vertexShader: pictureVertex,
      fragmentShader: `
        uniform sampler2D atlas;
        varying vec4 vTile, vInk;
        varying vec2 vUv;
        void main() {
          vec2 edge = abs(vUv-.5);
          float d = max(edge.x,edge.y);
          float rim = smoothstep(.438,.468,d);
          vec2 inset = .5 / vec2(textureSize(atlas, 0));
          vec2 tileUv = clamp((vUv-.036)/.928,0.,1.);
          vec3 picture = texture(atlas, vTile.xy + inset + tileUv*(vTile.zw-2.*inset)).rgb;
          vec3 color = mix(picture*.87 + vInk.rgb*.045, vInk.rgb*1.48+.06, rim);
          gl_FragColor = vec4(color, vInk.a*(1.-smoothstep(.478,.5,d)));
        }
      `,
    });
    const item = batch(scene, cards.length, material, 8);
    const tile = new InstancedBufferAttribute(new Float32Array(cards.length * 4), 4);
    const size = 1 / (texture.userData.perRow ?? 16);
    cards.forEach((photo, i) => tile.setXYZW(i, photo.col * size, 1 - (photo.row + 1) * size, size, size));
    item.geometry.setAttribute('tile', tile);
    groups.set(atlas, item);
  }
  const batches = slots.map(photo => groups.get(photo.atlas));
  return {
    reset() {
      total = 0;
      for (const item of groups.values()) item.used = 0;
    },
    add(x, y, z, size, spin, color, alpha) {
      if (total === capacity) return;
      place(batches[total++], x, y, z, size, size, spin, color, alpha);
    },
    update() {
      for (const item of groups.values()) upload(item);
    },
  };
}

export function makeGlow(scene, count, horizontal = false) {
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { onIce: { value: horizontal }, clock: { value: 0 } },
    vertexShader: `
      attribute vec4 ink;
      varying vec4 vInk;
      varying vec2 vUv;
      varying vec3 world;
      void main() {
        vUv = uv; vInk = ink;
        vec4 p = modelMatrix * instanceMatrix * vec4(position,1.);
        world = p.xyz;
        gl_Position = projectionMatrix * viewMatrix * p;
      }
    `,
    fragmentShader: `
      uniform bool onIce;
      uniform float clock;
      varying vec4 vInk;
      varying vec2 vUv;
      varying vec3 world;
      void main() {
        vec2 p = vUv * 2. - 1.;
        float radius = length(p);
        float alpha = exp(-5.0*radius*radius) * (1.-smoothstep(.63,1.,radius));
        if (onIce) {
          float ripples = pow(.5+.5*sin(world.z*13.+sin(world.x*2.+clock)*1.5+clock*2.),5.);
          alpha *= .23 + .77*ripples;
        } else {
          alpha = alpha*.46 + exp(-32.*radius*radius);
        }
        gl_FragColor = vec4(vInk.rgb, vInk.a * alpha);
      }
    `,
  });
  const item = batch(scene, count, material, horizontal ? 1 : 9);
  return {
    reset(time) {
      item.used = 0;
      material.uniforms.clock.value = time;
    },
    add(x, y, z, width, length, color, alpha) {
      if (item.used < count) place(item, x, y, z, width, length, 0, color, alpha, horizontal);
    },
    update() { upload(item); },
  };
}

export const iceWhite = new Color('#d3eaff');
export const warmWhite = new Color('#ffe1a6');
