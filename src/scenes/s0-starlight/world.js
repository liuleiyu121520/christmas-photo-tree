import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, Mesh, PlaneGeometry, Points, ShaderMaterial,
} from 'three';
import { rng } from '../../engine/random.js';

function color(hex) {
  return new Color(hex).toArray().map(value => value.toFixed(7)).join(', ');
}

function makeBackdrop(scene, seed) {
  const material = new ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      aspect: { value: 16 / 9 },
      focus: { value: 0 },
      auroraPulse: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, .9999, 1.0);
      }
    `,
    fragmentShader: `
      uniform float time, aspect, focus, auroraPulse;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float ridge(float x) {
        float i = floor(x);
        float f = fract(x);
        float a = hash(vec2(i, 13.3));
        float b = hash(vec2(i + 1.0, 13.3));
        float top = .3 + .7 * hash(vec2(i, 42.7));
        float rise = mix(a * .28, top, clamp(f / .53, 0.0, 1.0));
        float fall = mix(top, b * .28, clamp((f - .53) / .47, 0.0, 1.0));
        return mix(rise, fall, step(.53, f));
      }
      vec3 aurora(vec2 uv) {
        float x = uv.x;
        float t = time * .12;
        float leftMask = 1.0 - smoothstep(.30, .48, x);
        float leftCurve = .91 - .14 * smoothstep(.02, .46, x)
          + .025 * sin(x * 14.0 + t) + .012 * sin(x * 32.0 - t * .9);
        float leftDistance = uv.y - leftCurve;
        float leftEdge = exp(-abs(leftDistance) * 29.0);
        float leftCurtain = exp(-max(leftDistance, 0.0) * 7.0 - max(-leftDistance, 0.0) * 49.0);
        float leftFolds = .72 + .16 * sin(x * 52.0 + sin(x * 12.0 + t) * 2.4)
          + .12 * sin(x * 119.0 - t * 2.0);
        vec3 leftColor = mix(vec3(.003, .083, .052), vec3(.038, .010, .077), smoothstep(.16, .48, x));
        vec3 light = leftColor * leftMask * leftFolds * (leftEdge * .72 + leftCurtain * .40);

        float rightMask = smoothstep(.57, .74, x);
        float bend = sin((x - .59) * 7.0 + t * .72);
        float foldCenter = .77 + .038 * sin(t * .63);
        float trough = exp(-pow((x - foldCenter) * 10.5, 2.0));
        float rightCurve = .87 - .125 * trough + .020 * bend + .014 * sin(x * 29.0 - t);
        float d = uv.y - rightCurve;
        float edge = exp(-abs(d) * 26.0);
        float curtain = exp(-max(d, 0.0) * 9.5 - max(-d, 0.0) * 42.0);
        float folds = .69 + .17 * sin(x * 45.0 + sin(x * 16.0 + t) * 2.0)
          + .12 * sin(x * 116.0 - t * 1.7);
        float teal = smoothstep(.70, .92, x);
        vec3 greenBlue = mix(vec3(.006, .060, .070), vec3(.008, .152, .087), teal);
        light += greenBlue * rightMask * folds * (edge * .85 + curtain * .48);
        float violet = exp(-pow((uv.y - (1.015 - .063 * trough - .025 * bend)) * 13.0, 2.0));
        light += vec3(.103, .012, .106) * violet * rightMask * (1.0 - .5 * teal) * folds;
        float lowerBlue = exp(-pow((uv.y - rightCurve + .071 + .018 * bend) * 23.0, 2.0));
        light += vec3(.004, .030, .088) * lowerBlue * rightMask * folds;
        return light * (1.0 + auroraPulse);
      }
      void main() {
        vec2 uv = vUv;
        const float horizon = .38;
        vec3 sky = mix(vec3(${color('#0f1b33')}), vec3(${color('#070d1c')}), smoothstep(.0, 1.0, uv.y));
        float air = exp(-pow((uv.y - horizon) * 2.6, 2.0));
        sky += aurora(uv) + vec3(.004, .009, .016) * air;
        sky *= .93 + .07 * smoothstep(0.0,.4,min(uv.x,1.0-uv.x));
        vec2 grid = vec2(64.0 * max(aspect, .5), 64.0);
        vec2 id = floor(uv * grid);
        vec2 cell = fract(uv * grid);
        vec2 center = vec2(hash(id + 23.7), hash(id + 51.3)) * .8 + .1;
        float sparkle = hash(id + ${Math.abs(Number(seed) || 2026).toFixed(1)});
        float star = (1.0 - smoothstep(.018, .085, length(cell - center))) * smoothstep(.964, .995, sparkle);
        sky += vec3(.18, .28, .42) * star * (.72 + .28 * sin(time * .65 + sparkle * 71.0));


        float banks = max(1.0 - smoothstep(.04,.32,uv.x), smoothstep(.58,.92,uv.x));
        float farMountain = horizon + .012 + (.020 + .046 * banks) * ridge(uv.x * 5.2 + 4.0);
        float middleMountain = horizon + .004 + (.015 + .040 * banks) * ridge(uv.x * 9.0 + 15.0);
        float nearMountain = horizon - .004 + (.013 + .040 * banks) * ridge(uv.x * 14.0 + 30.0);
        if (uv.y < farMountain && uv.y > horizon - .02) {
          float face = fract(uv.x * 5.2 + 4.0);
          sky = vec3(${color('#1a2640')}) * mix(.82, 1.10, step(.53, face));
          sky += vec3(.004, .008, .012) * (1.0 - smoothstep(.000, .002, abs(uv.y - farMountain)));
        }
        if (uv.y < middleMountain && uv.y > horizon - .02) {
          float face = fract(uv.x * 9.0 + 15.0);
          sky = vec3(${color('#223149')}) * mix(.76, 1.12, step(.53, face));
          sky += vec3(.005, .009, .013) * (1.0 - smoothstep(.000, .002, abs(uv.y - middleMountain)));
        }
        if (uv.y < nearMountain && uv.y > horizon - .02) {
          float face = fract(uv.x * 14.0 + 30.0);
          sky = vec3(${color('#2a3a52')}) * mix(.68, 1.10, step(.53, face));
          sky += vec3(.007, .012, .017) * (1.0 - smoothstep(.000, .0018, abs(uv.y - nearMountain)));
        }

        // The displaced samples soften the vertically stretched sky reflection.
        float iceDepth = clamp((horizon - uv.y) / horizon, 0.0, 1.0);
        float reflectedY = horizon + (horizon - uv.y) / 1.3 + .307;
        float ripple = .010 * sin(uv.y * 31.0 + time * .18);
        vec2 reflectedUv = vec2(uv.x + ripple, reflectedY);
        vec3 reflection = vec3(0.0);
        if (uv.y < horizon + .002) {
          reflection = aurora(reflectedUv) * .40;
          reflection += aurora(reflectedUv + vec2(.016, -.032)) * .30;
          reflection += aurora(reflectedUv + vec2(-.016, .032)) * .30;
        }

        vec3 ice = mix(vec3(.0055, .012, .021), vec3(.012, .024, .038), iceDepth);
        ice += reflection * .45;
        float frost = .5 + .5 * sin(uv.x * 25.0 + sin(uv.y * 23.0) * 1.3 + time * .08);
        float crossLight = exp(-abs(uv.y - .10 - .018 * sin(uv.x * 8.0 + time * .1)) * 35.0);
        float horizonMist = exp(-abs(uv.y - horizon + .013) * 67.0);
        float crackLine = abs(uv.y - .055 - .018 * sin(uv.x * 17.0) - .005 * sin(uv.x * 61.0));
        float crack = exp(-crackLine * 1700.0) * smoothstep(.56, .74, uv.x) * (1.0 - smoothstep(.88, 1.0, uv.x));
        float grain = hash(gl_FragCoord.xy);
        ice += vec3(.001, .003, .006) * frost + vec3(.002, .006, .011) * crossLight;
        ice += vec3(.008, .014, .023) * horizonMist * .5 + vec3(.011, .017, .024) * crack;
        ice += (grain - .5) * .0012;
        float iceEdge = smoothstep(horizon - .006, horizon + .002, uv.y);
        vec3 landscape = mix(ice, sky, iceEdge);
        vec3 haze = mix(vec3(.008,.016,.031),vec3(.015,.027,.048),1.-uv.y);
        gl_FragColor = vec4(mix(landscape,haze,focus*.94), 1.0);
      }
    `,
  });
  const backdrop = new Mesh(new PlaneGeometry(2, 2), material);
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -1000;
  scene.add(backdrop);
  return material;
}

function makeSnow(scene, count, layer, random) {
  const positions = new Float32Array(count * 3);
  const flakes = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions.set([random() * 2 - 1, random() * 2 - 1, 0], i * 3);
    flakes.set([random(), random(), random()], i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('flake', new BufferAttribute(flakes, 3));
  const material = new ShaderMaterial({
    uniforms: { time: { value: 0 }, pixelHeight: { value: 1080 }, layer: { value: layer } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      attribute vec3 flake;
      uniform float time, pixelHeight, layer;
      varying float opacity;
      void main() {
        float fall = mix(.014, .040, flake.x) * mix(.45, 1.0, layer / 2.0);
        float x = position.x + sin(time * (.12 + .08 * flake.y) + flake.x * 15.0) * (.015 + .04 * layer);
        float y = mod(position.y + 1.0 - time * fall, 2.0) - 1.0;
        gl_Position = vec4(x, y, -.8, 1.0);
        float size = layer < .5 ? 1.0 : (layer < 1.5 ? 2.0 + flake.y : 10.0 + 14.0 * flake.y);
        gl_PointSize = max(1.0, size * pixelHeight / 1080.0);
        opacity = layer < .5 ? (.12 + .16 * flake.z) :
          (layer < 1.5 ? (.13 + .23 * flake.z) : (.15 + .20 * flake.z));
      }
    `,
    fragmentShader: `
      uniform float layer;
      varying float opacity;
      void main() {
        vec2 p = gl_PointCoord - .5;
        float distanceToCenter = length(p);
        float shape = layer > 1.5 ? exp(-distanceToCenter * distanceToCenter * 15.0) :
          1.0 - smoothstep(.05, .50, distanceToCenter);
        gl_FragColor = vec4(.48, .68, .86, shape * opacity);
      }
    `,
  });
  const snow = new Points(geometry, material);
  snow.frustumCulled = false;
  snow.renderOrder = layer === 0 ? -10 : 29 + layer;
  scene.add(snow);
  return material;
}

function makeRipples(scene, random) {
  const ringCount = 4;
  const perRing = 1050;
  const positions = new Float32Array(ringCount * perRing * 3);
  const particles = new Float32Array(ringCount * perRing * 3);
  for (let ring = 0; ring < ringCount; ring++) {
    for (let i = 0; i < perRing; i++) {
      const index = ring * perRing + i;
      const angle = random() * Math.PI * 2;
      const offset = (random() + random() - 1) * .075;
      positions.set([Math.cos(angle) * (1 + offset), .035, Math.sin(angle) * (1 + offset)], index * 3);
      particles.set([ring, random(), random()], index * 3);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('particle', new BufferAttribute(particles, 3));
  const material = new ShaderMaterial({
    uniforms: {
      time: { value: 0 }, pixelHeight: { value: 1080 },
      beatRings: { value: 0 }, ringAges: { value: new Float32Array(ringCount) },
    },
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec3 particle;
      uniform float time, pixelHeight, beatRings;
      uniform vec4 ringAges;
      varying float opacity;
      void main() {
        float life = time - 2.1;
        float elapsed = mod(max(life, 0.0) + (3.0 - particle.x) * 2.5, 10.0);
        if (beatRings > .5) elapsed = ringAges[int(particle.x)];
        float radius = 3.15 + elapsed * .48;
        vec3 p = vec3(position.x * radius, position.y + particle.y * .018, position.z * radius);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = max(1.0, (1.3 + particle.y * 1.2) * pixelHeight / 1080.0);
        float appear = smoothstep(0.0, 1.2, life);
        float sparkle = .82 + .18 * sin(time * 1.3 + particle.y * 39.0 + particle.x * 4.0);
        opacity = appear * smoothstep(0.0, .5, elapsed)
          * (1.0 - smoothstep(7.0, 10.0, elapsed)) * (.42 + .72 * particle.z) * sparkle;
        opacity *= (.58 + .42 * pow(.5 + .5 * cos(atan(position.z, position.x) * 7.0 + particle.x * 1.3), 2.0));
      }
    `,
    fragmentShader: `
      varying float opacity;
      void main() {
        float r = length(gl_PointCoord - .5);
        float shape = 1.0 - smoothstep(.03, .5, r);
        gl_FragColor = vec4(.94, 1.05, 1.18, shape * opacity);
      }
    `,
  });
  const ripples = new Points(geometry, material);
  ripples.frustumCulled = false;
  ripples.renderOrder = 5;
  scene.add(ripples);
  return material;
}

export function createWorld(scene, { seed = 2026 } = {}) {
  const random = rng(seed + 409);
  const backdrop = makeBackdrop(scene, seed);
  const snow = [makeSnow(scene, 800, 0, random), makeSnow(scene, 300, 1, random), makeSnow(scene, 25, 2, random)];
  const ripples = makeRipples(scene, random);
  return {
    update(time, camera, pixelHeight, focus, rhythm) {
      backdrop.uniforms.focus.value = focus;
      backdrop.uniforms.auroraPulse.value = rhythm.aurora;
      backdrop.uniforms.time.value = time;
      backdrop.uniforms.aspect.value = camera.aspect;
      for (const material of snow) {
        material.uniforms.time.value = time;
        material.uniforms.pixelHeight.value = pixelHeight;
      }
      ripples.uniforms.time.value = time;
      ripples.uniforms.pixelHeight.value = pixelHeight;
      ripples.uniforms.beatRings.value = rhythm.ringAges ? 1 : 0;
      if (rhythm.ringAges) ripples.uniforms.ringAges.value = rhythm.ringAges;
    },
  };
}
