import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Vector3,
} from 'three';
import { rng } from '../../engine/random.js';
import { treeBottom, treeHeight, treeRadius } from './route.js';

const fragment = `
  varying vec3 ink;
  varying float alpha;
  void main() {
    float d = length(gl_PointCoord - .5);
    float light = (1. - smoothstep(.035, .50, d)) * (.65 + .35 * exp(-d*d*42.));
    gl_FragColor = vec4(ink, light * alpha);
  }
`;

export function addTreeLights(scene, seed) {
  const random = rng(seed);
  const count = 2900;
  const geometry = new BufferGeometry();
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const ice = new Color('#78bfff').multiplyScalar(1.72);
  const silver = new Color('#e4f4ff').multiplyScalar(1.32);
  const gold = new Color('#ffcf6b').multiplyScalar(1.75);
  const ink = new Color();
  for (let i = 0; i < count; i++) {
    const height = random() ** 1.25;
    const angle = random() * Math.PI * 2;
    const edge = i % 3 === 0 ? .86 + random() * .14 : Math.sqrt(random());
    const radius = treeRadius * (1 - height) * edge;
    positions.set([Math.sin(angle) * radius, treeBottom + height * treeHeight, Math.cos(angle) * radius], i * 3);
    phases[i] = random();
    ink.copy(phases[i] < .047 ? gold : phases[i] < .38 ? silver : ice).toArray(colors, i * 3);
  }
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('phase', new BufferAttribute(phases, 1));
  geometry.setAttribute('tint', new BufferAttribute(colors, 3));
  const material = new ShaderMaterial({
    uniforms: { time: { value: 0 } },
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `
      uniform float time;
      attribute float phase;
      attribute vec3 tint;
      varying vec3 ink;
      varying float alpha;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp((17. + phase * 33.) / max(1., -eye.z), 1.2, 4.);
        ink = tint;
        alpha = .20 + .52 * pow(.5 + .5 * sin(time * (1. + phase) + phase * 88.), 2.);
      }
    `,
    fragmentShader: fragment,
  });
  scene.add(new Points(geometry, material));
  return time => { material.uniforms.time.value = time; };
}

export function addStarBurst(scene, origin, seed) {
  const random = rng(seed);
  const count = 168;
  const geometry = new BufferGeometry();
  const velocities = new Float32Array(count * 3);
  const phases = Float32Array.from({ length: count }, random);
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const y = random() * 2 - 1;
    const radius = Math.sqrt(1 - y * y);
    new Vector3(Math.sin(angle) * radius, y, Math.cos(angle) * radius)
      .multiplyScalar(.42 + random() * 2.5)
      .toArray(velocities, i * 3);
  }
  geometry.setAttribute('position', new BufferAttribute(velocities, 3));
  geometry.setAttribute('phase', new BufferAttribute(phases, 1));
  const material = new ShaderMaterial({
    uniforms: { age: { value: 0 } },
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `
      uniform float age;
      attribute float phase;
      varying vec3 ink;
      varying float alpha;
      void main() {
        float t = max(0., age - phase * .16);
        vec3 p = position * (1. - exp(-t * 1.8));
        p.y -= .42 * t*t;
        vec4 eye = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp((7. + 12. * phase) / max(1., -eye.z), 2., 7.);
        ink = phase < .09 ? vec3(1.8, 1.15, .40) : vec3(.65, 1.18, 1.55);
        alpha = (1. - smoothstep(.25 + phase*.18, 1.42, t)) * smoothstep(0., .06, t);
      }
    `,
    fragmentShader: fragment,
  });
  const points = new Points(geometry, material);
  points.position.copy(origin);
  points.frustumCulled = false;
  scene.add(points);
  return age => {
    points.visible = age >= 0 && age <= 1.6;
    material.uniforms.age.value = age;
  };
}
