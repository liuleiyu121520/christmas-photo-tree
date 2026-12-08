import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage,
  InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, Points, ShaderMaterial, Vector3,
} from 'three';
import { capacity } from './show.js';

const matrix = new Matrix4();
const scale = new Vector3();
const rotation = new Matrix4();
const pictureVertex = `
  attribute vec4 tile, ink;
  attribute vec2 finish;
  varying vec4 vTile, vInk;
  varying vec2 vUv, vFinish;
  void main() {
    vUv = uv; vTile = tile; vInk = ink; vFinish = finish;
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

function uploadRange(attribute, length) {
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, length);
  attribute.needsUpdate = true;
}

function upload(item) {
  item.mesh.count = item.used;
  if (!item.used) return;
  uploadRange(item.mesh.instanceMatrix, item.used * 16);
  uploadRange(item.ink, item.used * 4);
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
        varying vec2 vUv, vFinish;
        void main() {
          vec2 edge = abs(vUv-.5);
          float d = max(edge.x,edge.y);
          float rim = smoothstep(.445,.473,d);
          vec2 inset = .5 / vec2(textureSize(atlas, 0));
          vec2 tileUv = clamp((vUv-.036)/.928,0.,1.);
          vec3 picture = texture(atlas, vTile.xy + inset + tileUv*(vTile.zw-2.*inset)).rgb;
          vec3 photoColor = mix(picture*.92, vInk.rgb, vFinish.x);
          float luminance = dot(vInk.rgb, vec3(.2126,.7152,.0722));
          float rimLight = mix(.67,.84,smoothstep(.29,.45,vFinish.x));
          vec3 edgeColor = mix(vec3(rimLight), vInk.rgb * (rimLight / max(luminance,.2)), .58);
          vec3 color = mix(photoColor, edgeColor, rim);
          color = mix(color, vec3(.96,1.02,1.14), vFinish.y*.36);
          gl_FragColor = vec4(color, vInk.a*(1.-smoothstep(.485,.5,d)));
        }
      `,
    });
    const item = batch(scene, cards.length, material, 8);
    const tile = new InstancedBufferAttribute(new Float32Array(cards.length * 4), 4);
    item.finish = new InstancedBufferAttribute(new Float32Array(cards.length * 2), 2).setUsage(DynamicDrawUsage);
    const size = 1 / (texture.userData.perRow ?? 16);
    cards.forEach((photo, i) => tile.setXYZW(i, photo.col * size, 1 - (photo.row + 1) * size, size, size));
    item.geometry.setAttribute('tile', tile);
    item.geometry.setAttribute('finish', item.finish);
    groups.set(atlas, item);
  }
  const batches = slots.map(photo => groups.get(photo.atlas));
  return {
    reset() {
      total = 0;
      for (const item of groups.values()) item.used = 0;
    },
    add(x, y, z, size, spin, color, alpha, tint, highlight) {
      if (total === capacity) return;
      const item = batches[total++];
      item.finish.setXY(item.used, tint, highlight);
      place(item, x, y, z, size, size, spin, color, alpha);
    },
    update() {
      for (const item of groups.values()) {
        upload(item);
        if (item.used) uploadRange(item.finish, item.used * 2);
      }
    },
  };
}

export function makeSparkTrails(scene, dotsPerSpark) {
  const count = capacity * dotsPerSpark;
  const geometry = new BufferGeometry();
  const positions = new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage);
  const colors = new BufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage);
  const sizes = new BufferAttribute(new Float32Array(count), 1).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('ink', colors);
  geometry.setAttribute('diameter', sizes);
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { pixelHeight: { value: 1 } },
    vertexShader: `
      attribute vec4 ink;
      attribute float diameter;
      uniform float pixelHeight;
      varying vec4 vInk;
      void main() {
        vInk = ink;
        vec4 eye = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * eye;
        gl_PointSize = max(1., pixelHeight * diameter * projectionMatrix[1][1] / (-2.*eye.z));
      }
    `,
    fragmentShader: `
      varying vec4 vInk;
      void main() {
        vec2 p = gl_PointCoord * 2. - 1.;
        float radius = dot(p,p);
        float glow = (exp(-4.*radius)*.52 + exp(-14.*radius)*.81) * (1.-smoothstep(.68,1.,radius));
        gl_FragColor = vec4(vInk.rgb*1.65, vInk.a*glow);
      }
    `,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 7;
  scene.add(points);
  let used = 0;
  return {
    reset(pixelHeight) {
      used = 0;
      material.uniforms.pixelHeight.value = pixelHeight;
    },
    add(x, y, z, size, color, alpha) {
      if (used === count) return;
      positions.setXYZ(used, x, y, z);
      colors.setXYZW(used, color.r, color.g, color.b, alpha);
      sizes.setX(used++, size);
    },
    update() {
      geometry.setDrawRange(0, used);
      if (!used) return;
      uploadRange(positions, used * 3);
      uploadRange(colors, used * 4);
      uploadRange(sizes, used);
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
