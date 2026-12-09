import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial } from 'three';
import { rng } from '../../engine/random.js';
import { treeHeight, treeRadius } from './camera.js';

const count = 120;
const nearCount = 18;
const tau = Math.PI * 2;
const foregroundPaths = [
  [4.25, 1.02], [4.23, .93], [4.09, .955], [4.01, .94], [4.23, .95],
];

export function createFireflies(scene, { seed = 2026 } = {}) {
  const random = rng(seed + 751);
  const positions = new Float32Array(count * 3);
  const motion = new Float32Array(count * 4);
  const appearance = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const duration = 8 + random() * 4;
    const height = .70 + random() * .40;
    const speed = .14 + random() * .08;
    let phase = random();
    let angle = random() * tau;
    if (i < foregroundPaths.length) {
      // Keep a few independently moving lights near the close-up's focal area.
      const [targetHeight, targetAngle] = foregroundPaths[i];
      const desiredHeight = targetHeight + (random() - .5) * .02;
      const desiredRise = (desiredHeight - .05) / (treeHeight * height);
      phase = ((desiredRise - 8.9 / duration) % 1 + 1) % 1;
      angle = targetAngle - 16.5 * speed - desiredRise * 1.6;
    }
    motion.set([phase, duration, height, angle], i * 4);
    appearance.set([1.2 + random() * .2, speed, random(), i < nearCount ? 1 : 0], i * 4);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('motion', new BufferAttribute(motion, 4));
  geometry.setAttribute('appearance', new BufferAttribute(appearance, 4));
  const uniforms = {
    time: { value: 0 },
    landing: { value: 7.6 },
    pixelHeight: { value: 1080 },
    focusAmount: { value: 0 },
    focusDepth: { value: 1 },
  };

  function addPoints(reflected) {
    const material = new ShaderMaterial({
      uniforms,
      defines: reflected ? { ICE_MIRROR: 1 } : {},
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: `
        attribute vec4 motion, appearance;
        uniform float time, landing, pixelHeight, focusAmount, focusDepth;
        varying vec3 glow;
        varying float opacity, softness;
        void main() {
          float elapsed = max(0., time - landing);
          float rise = fract(motion.x + elapsed / motion.y);
          float y = .05 + ${treeHeight.toFixed(2)} * motion.z * rise;
          float radius = ${treeRadius.toFixed(2)} * pow(max(.09, 1. - y / ${treeHeight.toFixed(2)}), .91) * appearance.x;
          float angle = motion.w + time * appearance.y + rise * 1.6;
          vec3 p = vec3(cos(angle) * radius, y, sin(angle) * radius);
          float fading = smoothstep(0., .10, rise) * (1. - smoothstep(.82, 1., rise));
          float reveal = smoothstep(0., 2., elapsed);
          float shimmer = .5 + .5 * sin(time * (.55 + appearance.z * .45) + motion.x * 39.);
          opacity = reveal * fading * mix(.35, .80, shimmer);
          float size = 2. + 2. * appearance.z;
          glow = mix(vec3(1., .480, .107), vec3(1., .665, .254), appearance.z);
          #ifdef ICE_MIRROR
            p.y *= -.34;
            opacity *= .15 * (1. - smoothstep(0., ${treeHeight * .3}, -p.y));
          #endif
          vec4 eye = viewMatrix * vec4(p, 1.);
          gl_Position = projectionMatrix * eye;
          softness = 0.;
          #ifndef ICE_MIRROR
            float depth = (-eye.z - focusDepth) / max(.12, focusDepth);
            float blur = focusAmount * smoothstep(.06, .65, abs(depth));
            float foreground = appearance.w * step(depth, -.05);
            size = mix(size, mix(8., 19., foreground) + 5. * appearance.z, blur);
            opacity *= mix(1., .36, blur);
            softness = blur;
          #endif
          if (eye.z > -.09 || opacity < .001) {
            gl_Position = vec4(2., 2., 2., 1.);
            gl_PointSize = 1.;
            return;
          }
          float pixels = size * pixelHeight / 1080.;
          opacity *= min(1., pixels);
          gl_PointSize = max(1., pixels);
        }
      `,
      fragmentShader: `
        varying vec3 glow;
        varying float opacity, softness;
        void main() {
          float radius = length(gl_PointCoord - .5);
          float core = exp(-radius * radius * mix(13., 6., softness));
          float edge = 1. - smoothstep(.34, .5, radius);
          gl_FragColor = vec4(glow, opacity * core * edge);
        }
      `,
    });
    const points = new Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = reflected ? -6 : -1;
    scene.add(points);
    return points;
  }

  const body = addPoints(false);
  const reflection = addPoints(true);
  return {
    update(time, landing, pixelHeight, focusAmount = 0, focusDepth = 1) {
      uniforms.time.value = time;
      uniforms.landing.value = landing;
      uniforms.pixelHeight.value = pixelHeight;
      uniforms.focusAmount.value = focusAmount;
      uniforms.focusDepth.value = focusDepth;
      body.visible = reflection.visible = time > landing;
    },
  };
}
