import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial,
} from 'three';
import { rng } from '../../engine/random.js';

const dustCount = 2000;

export function createTreeDust(scene, count, seed) {
  const random = rng(seed + 146);
  const positions = new BufferAttribute(new Float32Array(dustCount * 3), 3)
    .setUsage(DynamicDrawUsage);
  const offsets = new Float32Array(dustCount * 3);
  const sparkle = new Float32Array(dustCount * 2);

  for (let i = 0; i < dustCount; i++) {
    const angle = random() * Math.PI * 2;
    const height = random() * 2 - 1;
    const radius = .12 + random() * .19;
    const horizontal = Math.sqrt(1 - height * height) * radius;
    offsets.set([Math.cos(angle) * horizontal, height * radius, Math.sin(angle) * horizontal], i * 3);
    sparkle.set([random() * Math.PI * 2, 1.3 + random() * 2.8], i * 2);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', positions);
  geometry.setAttribute('offset', new BufferAttribute(offsets, 3));
  geometry.setAttribute('sparkle', new BufferAttribute(sparkle, 2));
  const material = new ShaderMaterial({
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    uniforms: {
      time: { value: 0 },
      fade: { value: 1 },
      resolution: { value: 1 },
    },
    vertexShader: `
      attribute vec3 offset;
      attribute vec2 sparkle;
      uniform float time, resolution;
      varying float brightness;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position + offset, 1.0);
        gl_Position = projectionMatrix * eye;
        gl_PointSize = max(1.0, .042 * resolution * projectionMatrix[1][1] / (2.0 * max(1.0, -eye.z)));
        brightness = .5 + .5 * sin(time * sparkle.y + sparkle.x);
      }
    `,
    fragmentShader: `
      uniform float fade;
      varying float brightness;
      void main() {
        float light = 1.0 - smoothstep(.07, .5, length(gl_PointCoord - .5));
        vec3 color = vec3(.59, .98, 1.34) * (.85 + .65 * brightness);
        gl_FragColor = vec4(color, light * fade * (.50 + .32 * brightness));
      }
    `,
  });
  const object = new Points(geometry, material);
  // The moving point cloud has no stable depth-sort center. Render it after
  // the photo field even when the first frame is a seek into a transition.
  object.renderOrder = 3;
  object.frustumCulled = false;
  scene.add(object);

  let initialized = false;
  return {
    update({ positions: photos, moved, transform, time, spread, grip, resolution }) {
      const wasVisible = object.visible;
      const fade = (1 - spread) * (1 - grip);
      object.visible = fade > 0;
      if (!object.visible) return;
      if (moved || !initialized || !wasVisible) {
        const data = positions.array;
        for (let i = 0; i < dustCount; i++) {
          const from = (i % count) * 3;
          const to = i * 3;
          data[to] = photos[from];
          data[to + 1] = photos[from + 1];
          data[to + 2] = photos[from + 2];
        }
        positions.needsUpdate = true;
        initialized = true;
      }
      object.quaternion.copy(transform.quaternion);
      object.scale.copy(transform.scale);
      material.uniforms.time.value = time;
      material.uniforms.fade.value = fade;
      material.uniforms.resolution.value = resolution;
    },
  };
}
