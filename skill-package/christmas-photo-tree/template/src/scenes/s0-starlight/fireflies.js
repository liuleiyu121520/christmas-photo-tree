import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial } from 'three';
import { rng } from '../../engine/random.js';
import { treeHeight, treeRadius } from './camera.js';

const count = 160;
const nearCount = 24;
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
        varying float opacity, softness, lifeAlpha, haloScale;
        void main() {
          float elapsed = max(0., time - landing);
          float rise = fract(motion.x + elapsed / motion.y);
          float y = .05 + ${treeHeight.toFixed(2)} * motion.z * rise;
          float radius = ${treeRadius.toFixed(2)} * pow(max(.09, 1. - y / ${treeHeight.toFixed(2)}), .91) * appearance.x;
          float angle = motion.w + time * appearance.y + rise * 1.6;
          vec3 p = vec3(cos(angle) * radius, y, sin(angle) * radius);
          float fading = smoothstep(0., .10, rise) * (1. - smoothstep(.82, 1., rise));
          float reveal = smoothstep(0., 2., elapsed);
          float period = 2. + 2. * appearance.z;
          float shimmer = .5 + .5 * sin(time * 6.2831853 / period + motion.x * 39.);
          lifeAlpha = reveal * fading;
          opacity = lifeAlpha * mix(.25, .80, shimmer);
          float size = mix(3. + 3. * appearance.z, 2. + 2. * appearance.z, focusAmount);
          glow = mix(vec3(1., .480, .107), vec3(1., .665, .254), appearance.z)
            * mix(2., 1., focusAmount);
          #ifdef ICE_MIRROR
            p.y *= -.34;
            float reflected = .15 * (1. - smoothstep(0., ${treeHeight * .3}, -p.y));
            opacity *= reflected;
            lifeAlpha *= reflected;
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
          haloScale = mix(3., 1., focusAmount);
          float pixels = size * pixelHeight / 1080.;
          opacity *= min(1., pixels);
          gl_PointSize = max(1., pixels * haloScale);
        }
      `,
      fragmentShader: `
        varying vec3 glow;
        varying float opacity, softness, lifeAlpha, haloScale;
        void main() {
          float radius = length(gl_PointCoord - .5);
          float coreRadius = radius * haloScale;
          float core = exp(-coreRadius * coreRadius * mix(13., 6., softness));
          core *= 1. - smoothstep(.34, .5, coreRadius);
          float halo = .15 * lifeAlpha * (1. - (3. - haloScale) * .5);
          halo *= exp(-radius * radius * 14.) * (1. - smoothstep(.34, .5, radius));
          gl_FragColor = vec4(glow, opacity * core + halo);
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
