import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, NormalBlending, Points, ShaderMaterial,
} from 'three';
import { rng } from '../../engine/random.js';
import { ease } from './camera.js';

function crystalTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  context.translate(64, 64);
  context.strokeStyle = '#ffffff';
  context.lineWidth = 3.2;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.beginPath();
  for (let arm = 0; arm < 6; arm++) {
    context.moveTo(0, 0);
    context.lineTo(0, -52);
    for (const y of [-20, -34]) {
      context.moveTo(0, y);
      context.lineTo(-10, y - 8);
      context.moveTo(0, y);
      context.lineTo(10, y - 8);
    }
    context.rotate(Math.PI / 3);
  }
  context.stroke();
  return new CanvasTexture(canvas);
}

function makeSnow(scene, count, layer, random, extraRandom, texture) {
  const total = count * 3;
  const positions = new Float32Array(total * 3);
  const flakes = new Float32Array(total * 3);
  const kind = new Float32Array(total * 2);
  for (let i = 0; i < total; i++) {
    const source = i < count ? random : extraRandom;
    positions.set([source() * 2 - 1, source() * 2 - 1, 0], i * 3);
    flakes.set([source(), source(), source()], i * 3);
    kind.set([i < count ? -1 : extraRandom(), layer === 2 && i % 10 < 3 ? 1 : 0], i * 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('flake', new BufferAttribute(flakes, 3));
  geometry.setAttribute('kind', new BufferAttribute(kind, 2));
  const material = new ShaderMaterial({
    uniforms: {
      time: { value: 0 }, pixelHeight: { value: 1080 }, layer: { value: layer },
      added: { value: 0 }, winter: { value: 0 }, focus: { value: 0 },
      crystal: { value: texture },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      attribute vec3 flake;
      attribute vec2 kind;
      uniform float time, pixelHeight, layer, added, winter, focus;
      varying float opacity, crystalMix, crystalAngle;
      void main() {
        float presence = kind.x < 0.0 ? 1.0 : smoothstep(kind.x - .06, kind.x + .06, added);
        if (presence < .001 || (kind.x >= 0.0 && added < .001)) {
          gl_Position = vec4(2., 2., 2., 1.);
          gl_PointSize = 1.;
          opacity = 0.;
          crystalMix = 0.;
          crystalAngle = 0.;
          return;
        }
        float fall = mix(.014, .040, flake.x) * mix(.45, 1.0, layer / 2.0);
        float x = position.x + sin(time * (.12 + .08 * flake.y) + flake.x * 15.0) * (.015 + .04 * layer);
        float y = mod(position.y + 1.0 - time * fall, 2.0) - 1.0;
        x += winter * .025 * sin(time * .19 + flake.y * 4.);
        float gust = smoothstep(9.5, 10.55, time) * (1. - smoothstep(13.2, 14.0, time));
        vec2 origin = vec2(-.72 + .23 * sin((time - 10.5) * .78), -.52);
        vec2 relative = vec2(x, y) - origin;
        float field = gust * exp(-dot(relative, relative) * 1.7);
        float curl = (time - 9.5) * 1.42 + flake.y * .4;
        float c = cos(curl), s = sin(curl);
        vec2 rotating = mat2(c, s, -s, c) * relative;
        vec2 wind = mix(relative, rotating, field * .55);
        x = wind.x + origin.x;
        y = wind.y + origin.y;
        gl_Position = vec4(x, y, -.8, 1.0);
        float size = layer < .5 ? 1.0 : (layer < 1.5 ? 2.0 + flake.y : 10.0 + 14.0 * flake.y);
        gl_PointSize = max(1.0, size * pixelHeight / 1080.0);
        opacity = layer < .5 ? (.12 + .16 * flake.z) :
          (layer < 1.5 ? (.13 + .23 * flake.z) : (.15 + .20 * flake.z));
        float clearPhoto = 1. - smoothstep(.17, .33, length(vec2(x * .56, y)));
        opacity *= presence * (1. - focus * .55 * clearPhoto);
        crystalMix = kind.y * winter;
        crystalAngle = time * (.16 + .08 * flake.y) + flake.z * 6.2831853;
      }
    `,
    fragmentShader: `
      uniform float layer;
      uniform sampler2D crystal;
      varying float opacity, crystalMix, crystalAngle;
      void main() {
        vec2 p = gl_PointCoord - .5;
        float distanceToCenter = length(p);
        float shape = layer > 1.5 ? exp(-distanceToCenter * distanceToCenter * 15.0) :
          1.0 - smoothstep(.05, .50, distanceToCenter);
        float glint = 0.;
        if (crystalMix > .001) {
          float c = cos(crystalAngle), s = sin(crystalAngle);
          vec2 rotated = mat2(c, -s, s, c) * p + .5;
          float frost = texture2D(crystal, rotated).a;
          shape = mix(shape, frost, crystalMix);
          glint = pow(max(0., cos(crystalAngle * 6.)), 32.) * crystalMix * frost;
        }
        vec3 color = mix(vec3(.48, .68, .86), vec3(3.2, 4.0, 4.8), glint);
        gl_FragColor = vec4(color, shape * opacity);
      }
    `,
  });
  const snow = new Points(geometry, material);
  snow.name = `S0 snow layer ${layer}`;
  snow.frustumCulled = false;
  snow.renderOrder = layer === 0 ? -10 : 29 + layer;
  scene.add(snow);
  return material;
}

function makeIceFall(scene, seed) {
  const count = 40;
  const random = rng(seed + 1812);
  const positions = new Float32Array(count * 3);
  const timing = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const radius = 1.1 + 11 * Math.sqrt(random());
    positions.set([Math.cos(angle) * radius, .025, Math.sin(angle) * radius], i * 3);
    timing.set([random(), random(), random()], i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('timing', new BufferAttribute(timing, 3));
  const uniforms = { time: { value: 0 }, pixelHeight: { value: 1080 }, strength: { value: 0 } };
  function createPoints(impact) {
    const material = new ShaderMaterial({
      uniforms,
      defines: impact ? { ICE_IMPACT: 1 } : {},
      transparent: true,
      depthWrite: false,
      blending: impact ? AdditiveBlending : NormalBlending,
      vertexShader: `
        attribute vec3 timing;
        uniform float time, pixelHeight, strength;
        varying float opacity, nearBlur;
        void main() {
          float period = 3.5 + 2.5 * timing.y;
          float age = mod(time + period * timing.x, period);
          vec3 p = position;
          p.x += .10 * sin(time * .19 + timing.z * 6.283);
          #ifdef ICE_IMPACT
            opacity = strength * .38 * (1. - smoothstep(0., .5, age));
            float size = 1.5 + .9 * timing.z;
            nearBlur = 0.;
          #else
            p.y += (period - age) * (1.25 + .3 * timing.z);
            opacity = strength * (.13 + .16 * timing.z);
            float size = 1.3 + 1.4 * timing.z;
            vec4 view = modelViewMatrix * vec4(p, 1.);
            nearBlur = 1. - smoothstep(2., 20., -view.z);
            size *= mix(.65, 4., nearBlur);
            opacity *= mix(1., .6, nearBlur);
          #endif
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
          gl_PointSize = max(1., size * pixelHeight / 1080.);
        }
      `,
      fragmentShader: `
        varying float opacity, nearBlur;
        void main() {
          float r = length(gl_PointCoord - .5);
          float crisp = 1. - smoothstep(.10, .5, r);
          float blurred = exp(-r * r * 8.) * (1. - smoothstep(.30, .5, r));
          gl_FragColor = vec4(.56, .77, .97, opacity * mix(crisp, blurred, nearBlur));
        }
      `,
    });
    const points = new Points(geometry, material);
    points.name = impact ? 'S0 ice snow impacts' : 'S0 snow falling to ice';
    points.frustumCulled = false;
    points.renderOrder = impact ? 6 : 30;
    points.visible = false;
    scene.add(points);
    return points;
  }
  const falling = createPoints(false);
  const impacts = createPoints(true);
  return {
    update(time, pixelHeight, strength) {
      uniforms.time.value = time;
      uniforms.pixelHeight.value = pixelHeight;
      uniforms.strength.value = strength;
      falling.visible = impacts.visible = strength > .001;
    },
  };
}

export function createSnow(scene, random, seed) {
  const texture = crystalTexture();
  const snow = [800, 300, 25].map((count, layer) =>
    makeSnow(scene, count, layer, random, rng(seed + 2015 + layer), texture));
  const ice = makeIceFall(scene, seed);
  return {
    update(time, pixelHeight, focus) {
      const increase = ease((time - 9.5) / 3);
      const decrease = ease((time - 18) / 3);
      const added = increase - .6 * decrease;
      for (const material of snow) {
        material.uniforms.time.value = time;
        material.uniforms.pixelHeight.value = pixelHeight;
        material.uniforms.added.value = added;
        material.uniforms.winter.value = increase;
        material.uniforms.focus.value = focus;
      }
      ice.update(time, pixelHeight, Math.min(1, increase));
    },
  };
}
