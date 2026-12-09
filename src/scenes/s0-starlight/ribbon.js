import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3,
} from 'three';
import { flight, flightProgress, flightStart, groundStart, spiral } from './camera.js';

const steps = 720;
const groundSteps = 125;

export function createRibbon(group, reflections) {
  const geometry = new BufferGeometry();
  const coordinates = [];
  const previous = [];
  const following = [];
  const edges = [];
  const indices = [];
  const point = new Vector3();
  const curve = Array.from({ length: steps + 1 }, (_, i) => spiral(i / steps, point).clone());
  const ground = Array.from({ length: groundSteps }, (_, i) => {
    const time = groundStart + (flightStart - groundStart) * i / groundSteps;
    return flight(time, 7.6, point).clone();
  });
  curve.unshift(...ground);
  const vertices = steps + groundSteps;
  for (let i = 0; i <= vertices; i++) {
    for (const side of [-1, 1]) {
      coordinates.push(...curve[i]);
      previous.push(...curve[Math.max(i - 1, 0)]);
      following.push(...curve[Math.min(i + 1, vertices)]);
      const t = groundStart + (flightStart - groundStart) * i / groundSteps;
      edges.push(i < groundSteps ? flightProgress(t, 7.6) : (i - groundSteps) / steps, side);
    }
    if (i < vertices) {
      const a = 2 * i;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(coordinates), 3));
  geometry.setAttribute('before', new BufferAttribute(new Float32Array(previous), 3));
  geometry.setAttribute('after', new BufferAttribute(new Float32Array(following), 3));
  geometry.setAttribute('edge', new BufferAttribute(new Float32Array(edges), 2));
  geometry.setIndex(indices);

  const uniforms = {
    progress: { value: 0 },
    viewportAspect: { value: 16 / 9 },
    clock: { value: 0 },
  };

  function make(parent, mirror) {
    const material = new ShaderMaterial({
      uniforms: { ...uniforms, reflected: { value: mirror ? 1 : 0 } },
      transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      vertexShader: `
        attribute vec3 before, after;
        attribute vec2 edge;
        uniform float viewportAspect, progress, reflected, clock;
        varying vec2 coords;
        varying float front, silhouette;
        vec3 surface(vec3 p) {
          if (reflected > .5) {
            p.x += sin(p.y*18.+clock*.85)*.025*p.y;
            p.z += cos(p.y*13.-clock*.61)*.022*p.y;
            p.y *= -.58;
          }
          return p;
        }
        void main() {
          vec4 eye = modelViewMatrix * vec4(surface(position), 1.);
          vec4 clip = projectionMatrix * eye;
          vec4 a = projectionMatrix * modelViewMatrix * vec4(surface(before), 1.);
          vec4 b = projectionMatrix * modelViewMatrix * vec4(surface(after), 1.);
          vec2 aspect = vec2(viewportAspect, 1.);
          vec2 tangent = normalize((b.xy/b.w-a.xy/a.w)*aspect);
          vec2 normal = vec2(-tangent.y, tangent.x)/aspect;
          vec3 observer = normalize(cameraPosition - (modelMatrix * vec4(0.,position.y,0.,1.)).xyz);
          vec3 radial = normalize(mat3(modelMatrix) * vec3(position.x,0.,position.z+.0001));
          float viewDot = dot(observer,radial);
          silhouette = smoothstep(-.99,-.06,viewDot);
          front = smoothstep(-.22,.58,viewDot);
          float taper = (.32+.68*smoothstep(-.21,-.16,edge.x)) * (.32+.68*smoothstep(0.,.028,progress-edge.x));
          float halfWidth = mix(4.5,7.6,front) * taper * mix(1.,1.8,reflected);
          clip.xy += normal * edge.y * (2. * halfWidth / 1080.) * clip.w;
          coords = edge;
          gl_Position = clip;
        }
      `,
      fragmentShader: `
        uniform float progress, clock, reflected;
        varying vec2 coords;
        varying float front, silhouette;
        void main() {
          if (coords.x > progress) discard;
          float x = abs(coords.y);
          float core = exp(-x*x*40.);
          float glow = exp(-x*x*6.)*(1.-smoothstep(.72,1.,x));
          float light = 0.;
          for(int i=0;i<3;i++) {
            float at = fract(clock*.137 + float(i)*.333);
            float focus = abs(coords.x-at);
            float life = smoothstep(0.,.04,at) * (1.-smoothstep(.94,1.,at));
            light += exp(-focus*focus*39000.) * life;
          }
          float lit = mix(.35,1.,front) * mix(.34,1.,silhouette);
          float lead = 1. - smoothstep(0., .030, progress - coords.x);
          lit = mix(lit, .98, lead*lead);
          float alpha = (core*.96 + glow*.145) * lit;
          vec3 hue = mix(vec3(.24,.46,.75),vec3(.83,.93,1.06),core);
          hue *= 1.04 + light * (.70 + .83 * front);
          float foundation = mix(1.0 - .83 * smoothstep(2.55,3.6,clock),1.0,smoothstep(-.035,.006,coords.x));
          alpha *= foundation;
          if (reflected > .5) {
            alpha = glow * lit * .12 * exp(-max(0.,coords.x)*4.5) * foundation;
            hue *= vec3(.42,.60,.73);
          }
          gl_FragColor = vec4(hue,alpha);
        }
      `,
    });
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = mirror ? -5 : 5;
    parent.add(mesh);
    return mesh;
  }
  const ribbon = make(group, false);
  const reflection = make(reflections, true);
  return {
    update(time, landing, aspect) {
      uniforms.progress.value = flightProgress(time, landing);
      uniforms.viewportAspect.value = aspect;
      uniforms.clock.value = time;
      ribbon.visible = reflection.visible = time > groundStart;
    },
  };
}
