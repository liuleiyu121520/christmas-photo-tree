import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Points, ShaderMaterial,
} from 'three';
import { addIceLake } from '../../engine/environment.js';
import { snowfall } from '../../engine/layouts.js';
import { rng } from '../../engine/random.js';

export const lakeY = -5.12;

export function createGlowLayer(scene, layout, { seed, diameter, lamps = false }) {
  const count = layout.length / 3;
  const random = rng(seed);
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(layout.slice(), 3).setUsage(DynamicDrawUsage);
  const seedData = new Float32Array(count * 2);
  for (let i = 0; i < seedData.length; i++) seedData[i] = random();
  geometry.setAttribute('position', position);
  geometry.setAttribute('scatter', new BufferAttribute(snowfall({ count, width: 10.8, height: 14, depth: 11, seed }), 3));
  geometry.setAttribute('sparkSeed', new BufferAttribute(seedData, 2));

  const uniforms = {
    motionTime: { value: 0 }, assembly: { value: 0 }, jitter: { value: 0 }, fade: { value: 0 },
    pixelWidth: { value: 1 }, diameter: { value: diameter },
    firstColor: { value: new Color(lamps ? '#ffcf6b' : '#c5e6ff') },
    secondColor: { value: new Color(lamps ? '#ff3b4a' : '#e3f5ff') },
    lamp: { value: lamps ? 1 : 0 },
  };
  const material = new ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `
      attribute vec3 scatter;
      attribute vec2 sparkSeed;
      uniform float motionTime, assembly, jitter, pixelWidth, diameter;
      varying float sparkle;
      varying float palette;
      void main() {
        float mixPoint = smoothstep(0.0, 1.0, assembly * 1.28 - sparkSeed.y * 0.28);
        float phase = sparkSeed.x * 6.2831853;
        vec3 p = mix(scatter, position, mixPoint);
        p += (1.0 - mixPoint) * vec3(sin(phase + motionTime * 0.7) * .16, -motionTime * .15, 0.0);
        p += jitter * vec3(sin(phase + motionTime * 5.0), cos(phase + motionTime * 5.0) * .64, cos(phase + motionTime * 5.0) * .76);
        vec4 eye = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * eye;
        gl_PointSize = max(1.0, diameter * pixelWidth * projectionMatrix[0][0] / (max(1.0,-eye.z) * 2.0));
        sparkle = pow(0.5 + 0.5 * sin(motionTime * mix(1.4,4.8,sparkSeed.y) + phase), 1.65);
        palette = mod(float(gl_VertexID), 2.0);
      }
    `,
    fragmentShader: `
      uniform vec3 firstColor, secondColor;
      uniform float fade, lamp;
      varying float sparkle;
      varying float palette;
      void main() {
        float r = length(gl_PointCoord - .5);
        float core = 1.0 - smoothstep(.12,.30,r);
        float halo = (1.0 - smoothstep(.05, .5, r)) * .39;
        vec3 hue = mix(firstColor, secondColor, palette);
        float strength = mix(.26 + sparkle * .55, .62 + sparkle * 1.25, lamp);
        vec3 light = mix(hue, vec3(1.0,.93,.87), core * sparkle * lamp * .34);
        gl_FragColor = vec4(light * mix(1.0, 2.05, lamp), fade * strength * (core + halo));
      }
    `,
  });
  const object = new Points(geometry, material);
  object.frustumCulled = false;
  object.renderOrder = 2;
  scene.add(object);
  return {
    update({ ambience, assembly, jitter, fade, pixelWidth }) {
      uniforms.motionTime.value = ambience;
      uniforms.assembly.value = assembly;
      uniforms.jitter.value = jitter;
      uniforms.fade.value = fade;
      uniforms.pixelWidth.value = pixelWidth;
      object.visible = fade > 0;
    },
    blend(from, to, progress) {
      const data = position.array;
      for (let i = 0; i < data.length; i++) data[i] = from[i] + (to[i] - from[i]) * progress;
      position.needsUpdate = true;
    },
  };
}

export function createLake(scene) {
  const lake = addIceLake(scene, { y: lakeY, size: 145 });
  const { material } = lake;
  lake.object.children[0].renderOrder = -30;
  Object.assign(material.uniforms, {
    timelineTime: { value: 0 }, pixelHeight: { value: 1 }, fade: { value: 0 },
  });
  material.fragmentShader = `
    varying vec2 vUv;
    uniform float time, timelineTime, pixelHeight, fade;
    void main() {
      float height = gl_FragCoord.y / pixelHeight;
      float lakeFade = 1.0 - smoothstep(.195,.24,height);
      if (lakeFade <= .0) discard;
      vec2 p = (vUv - .5) * 145.0;
      float r = length(p);
      float light = exp(-r * .066);
      float ripples = 0.0;
      for (int i = 0; i < 3; i++) {
        float elapsed = timelineTime - 6.0 - float(i) * .27;
        float opacity = smoothstep(0.0,.21,elapsed) * (1.0 - smoothstep(2.2,4.5,elapsed));
        float wave = exp(-abs(r - .35 - max(0.0, elapsed) * 3.3) * 3.5);
        ripples += wave * opacity;
      }
      float frost = sin(p.y * 3.1 + sin(p.x * .32 + time * .35)) * sin(p.x * 1.8 + p.y * .57);
      vec3 ice = vec3(.012,.024,.050) + vec3(.030,.064,.123) * light * (.78 + frost * .19);
      ice += vec3(.12,.28,.49) * ripples * .52;
      gl_FragColor = vec4(ice, fade * lakeFade * .86);
    }
  `;
  return {
    update(time, ambience, pixelHeight, fade) {
      lake.update(ambience);
      material.uniforms.timelineTime.value = time;
      material.uniforms.pixelHeight.value = pixelHeight;
      material.uniforms.fade.value = fade;
      lake.object.visible = fade > 0;
    },
  };
}
