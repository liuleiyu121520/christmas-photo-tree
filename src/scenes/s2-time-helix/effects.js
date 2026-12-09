import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Vector3,
} from 'three';
import { rng } from '../../engine/random.js';

const fragment = `
  varying vec3 ink;
  varying float alpha;
  void main() {
    float d = length(gl_PointCoord - .5);
    float light = (1. - smoothstep(.035, .50, d)) * (.65 + .35 * exp(-d*d*42.));
    gl_FragColor = vec4(ink, light * alpha);
  }
`;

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
        ink = phase < .09 ? vec3(1.8, 1.15, .40) : vec3(1.48, .93, .46);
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
