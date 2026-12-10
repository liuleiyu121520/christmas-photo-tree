import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshBasicMaterial,
  PlaneGeometry, Points, RingGeometry, ShaderMaterial, Shape, ShapeGeometry,
} from 'three';
import { rng } from './random.js';

function backdrop(scene, { fragment, transparent = false, order }) {
  const material = new ShaderMaterial({
    uniforms: { time: { value: 0 } },
    depthTest: false,
    depthWrite: false,
    transparent,
    vertexShader: `
      varying vec2 screenUv;
      void main() { screenUv = uv; gl_Position = vec4(position.xy, 0.999, 1.0); }
    `,
    fragmentShader: `
      varying vec2 screenUv;
      uniform float time;
      float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7))) * 43758.5453); }
      void main() { ${fragment} }
    `,
  });
  const object = new Mesh(new PlaneGeometry(2, 2), material);
  object.frustumCulled = false;
  object.renderOrder = order;
  scene.add(object);
  return { object, material, update(time) { material.uniforms.time.value = time; } };
}

export function addStarSky(scene, { seed = 2026, top = '#05070f', horizon = '#0d1330' } = {}) {
  return backdrop(scene, {
    order: -100,
    fragment: `
      vec2 uv = screenUv;
      vec3 sky = mix(vec3(${new Color(horizon).toArray().join(',')}), vec3(${new Color(top).toArray().join(',')}), smoothstep(0.0, 1.0, uv.y));
      sky += vec3(.008, .014, .035) * exp(-11.0 * dot(uv-vec2(.5,.42), uv-vec2(.5,.42)));
      vec2 cell = floor(uv * vec2(74.,108.));
      vec2 center = vec2(hash(cell+171.), hash(cell-13.)) * .74 + .13;
      float brightness = hash(cell + ${(Number(seed) >>> 0) % 10000}.0);
      float star = (1.0 - smoothstep(.03, .13, length(fract(uv * vec2(74.,108.)) - center))) * smoothstep(.89,1.,brightness);
      gl_FragColor = vec4(sky + vec3(.47,.64,1.) * star * (.75 + .25*sin(time*.9 + brightness*210.)), 1.0);
    `,
  });
}

export function addAurora(scene) {
  const aurora = backdrop(scene, {
    order: -90,
    fragment: `
      vec2 uv = screenUv;
      float curve = .762 + .043*sin(uv.x*6.7 + time*.27) + .029*sin(uv.x*11.4 - time*.16);
      float y = uv.y - curve;
      float curtain = exp(-max(y,0.)*20.0 - max(-y,0.)*95.0);
      float threads = .61+.22*sin(uv.x*49. + sin(uv.x*15. + time*.25)*1.5) + .11*sin(uv.x*118. - time*.4);
      float fade = smoothstep(0.,.19,uv.x)*smoothstep(1.,.76,uv.x);
      vec3 hue = mix(vec3(.014,.35,.20), vec3(.18,.048,.38), smoothstep(.13,.86,uv.x));
      float second = exp(-abs(y+.11+.023*sin(uv.x*9.+time*.2))*48.);
      gl_FragColor = vec4((hue*curtain*threads + vec3(.019,.10,.22)*second*.37)*fade, 1.);
    `,
  });
  aurora.material.blending = AdditiveBlending;
  aurora.material.transparent = true;
  aurora.material.premultipliedAlpha = true;
  return aurora;
}

export function addSnow(scene, { count = 440, seed = 2026, width = 86, height = 48, depth = 85, speed = .65 } = {}) {
  const random = rng(seed);
  const geometry = new BufferGeometry();
  const points = new Float32Array(count * 3);
  const flakes = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    points.set([(random() - .5) * width, random() * height, (random() - .5) * depth], i * 3);
    flakes[i] = random();
  }
  geometry.setAttribute('position', new BufferAttribute(points, 3));
  geometry.setAttribute('flake', new BufferAttribute(flakes, 1));
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time: { value: 0 }, height: { value: height }, speed: { value: speed } },
    vertexShader: `
      uniform float time, height, speed;
      attribute float flake;
      varying float glimmer;
      void main() {
        vec3 p = position;
        p.y = mod(p.y - time * speed * (.65 + flake), height) - height * .5;
        p.x += sin(time*.55 + flake*34.) * (1.+flake);
        p.z += cos(time*.43 + flake*42.);
        vec4 eye = modelViewMatrix * vec4(p,1.);
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp((22.0 + flake*95.)/max(1.,-eye.z),1.,4.0);
        glimmer = .2 + .55*flake;
      }
    `,
    fragmentShader: `
      varying float glimmer;
      void main() {
        float light = 1.0-smoothstep(.06,.5,length(gl_PointCoord-.5));
        gl_FragColor = vec4(.60,.77,1.,light*glimmer);
      }
    `,
  });
  const object = new Points(geometry, material);
  object.frustumCulled = false;
  scene.add(object);
  return { object, material, update(time) { material.uniforms.time.value = time; } };
}

export function addIceLake(scene, { y = -5.4, size = 75 } = {}) {
  const object = new Group();
  object.position.y = y;
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main() { vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform float time;
      void main() {
        vec2 p = vUv-.5;
        float r=length(p);
        float wave=pow(.5+.5*cos(r*170.-time*1.6), 12.) * exp(-r*14.);
        float reflection=exp(-length(p*vec2(19.,6.)));
        gl_FragColor=vec4(vec3(.018,.034,.078)+vec3(.07,.15,.28)*(wave*.42+reflection*.48), 1.-smoothstep(.12,.5,r));
      }
    `,
  });
  const plane = new Mesh(new PlaneGeometry(size, size), material);
  plane.rotation.x = -Math.PI / 2;
  object.add(plane);
  scene.add(object);
  return { object, material, update(time) { material.uniforms.time.value = time; } };
}

export function addMountains(scene, { seed = 2026, radius = 47, y = -7 } = {}) {
  const random = rng(seed);
  const object = new Group();
  for (let layer = 0; layer < 2; layer++) {
    const vertices = [];
    const rim = radius + layer * 8;
    const heights = Array.from({ length: 80 }, () => y + random() * (layer ? 7 : 4));
    const point = (i, height) => [
      Math.cos(i * Math.PI / 40) * rim, height, Math.sin(i * Math.PI / 40) * rim,
    ];
    for (let i = 0; i < 80; i++) {
      const a = point(i, heights[i]), b = point(i + 1, heights[(i + 1) % 80]);
      const c = point(i, y - 8), d = point(i + 1, y - 8);
      vertices.push(...a, ...c, ...b, ...b, ...c, ...d);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
    object.add(new Mesh(geometry, new MeshBasicMaterial({ color: layer ? '#111832' : '#0a1023', side: DoubleSide })));
  }
  scene.add(object);
  return object;
}

export function addTreeStar(scene, { radius = .49, color = '#ffcf6b', crisp = false } = {}) {
  const object = new Group();
  const shape = new Shape();
  for (let i = 0; i < 10; i++) {
    const angle = Math.PI / 2 + i * Math.PI / 5;
    const r = radius * (i % 2 ? .42 : 1);
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(angle) * r, Math.sin(angle) * r);
  }
  shape.closePath();
  const material = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(crisp ? .84 : 3.5), side: DoubleSide });
  object.add(new Mesh(new ShapeGeometry(shape), material));
  const rays = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { hue: { value: new Color(color) } },
    vertexShader: `varying vec2 vUv; void main() { vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: crisp ? `
      varying vec2 vUv;
      uniform vec3 hue;
      void main() {
        vec2 p = abs(vUv - .5);
        float radius = length(p);
        float falloff = 1.0 - smoothstep(.18,.49,radius);
        float arms = exp(-p.x*180. - p.y*3.9) + exp(-p.y*180. - p.x*3.9);
        float halo = exp(-radius * 12.0) * .19;
        gl_FragColor = vec4(hue, falloff * (arms * .6 + halo));
      }
    ` : `
      varying vec2 vUv;
      uniform vec3 hue;
      void main() {
        vec2 p = abs(vUv-.5);
        float ray = exp(-p.x*160.-p.y*6.)+exp(-p.y*160.-p.x*6.);
        float halo = exp(-length(p)*11.)*.54;
        gl_FragColor = vec4(hue*1.8,(ray*.7+halo)*(1.-smoothstep(.22,.5,max(p.x,p.y))));
      }
    `,
  });
  const raysSize = radius * (crisp ? 5 : 7);
  const cross = new Mesh(new PlaneGeometry(raysSize, raysSize), rays);
  cross.name = 'rays';
  cross.position.z = crisp ? -.015 : 0;
  object.add(cross);
  if (!crisp) {
    object.add(new Mesh(new RingGeometry(radius * 1.36, radius * 1.39, 52), new MeshBasicMaterial({
      color, transparent: true, opacity: .28, side: DoubleSide, depthWrite: false,
    })));
  }
  object.position.y = 5.6;
  scene.add(object);
  return object;
}
