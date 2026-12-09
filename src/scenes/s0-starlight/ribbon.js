import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3,
} from 'three';
import { flight, flightProgress, flightStart, spiral } from './camera.js';

const steps = 720;
const groundSteps = 125;
const ribbonGroundStart = 2.30;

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
    const time = ribbonGroundStart + (flightStart - ribbonGroundStart) * i / groundSteps;
    return flight(time, 7.6, point).clone();
  });
  curve.unshift(...ground);
  const vertices = steps + groundSteps;
  for (let i = 0; i <= vertices; i++) {
    for (const side of [-1, 1]) {
      coordinates.push(...curve[i]);
      previous.push(...curve[Math.max(i - 1, 0)]);
      following.push(...curve[Math.min(i + 1, vertices)]);
      const t = ribbonGroundStart + (flightStart - ribbonGroundStart) * i / groundSteps;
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

  let currentLanding = 7.6;
  function updateGround(landing) {
    const position = geometry.getAttribute('position');
    const before = geometry.getAttribute('before');
    const after = geometry.getAttribute('after');
    const edge = geometry.getAttribute('edge');
    for (let i = 0; i < groundSteps; i++) {
      const time = ribbonGroundStart + (flightStart - ribbonGroundStart) * i / groundSteps;
      curve[i].copy(flight(time, landing, point));
    }
    for (let i = 0; i <= groundSteps; i++) {
      for (let side = 0; side < 2; side++) {
        const vertex = i * 2 + side;
        position.setXYZ(vertex, ...curve[i]);
        before.setXYZ(vertex, ...curve[Math.max(0, i - 1)]);
        after.setXYZ(vertex, ...curve[i + 1]);
        if (i < groundSteps) {
          const time = ribbonGroundStart + (flightStart - ribbonGroundStart) * i / groundSteps;
          edge.setX(vertex, flightProgress(time, landing));
        }
      }
    }
    position.needsUpdate = before.needsUpdate = after.needsUpdate = edge.needsUpdate = true;
  }

  const uniforms = {
    progress: { value: 0 },
    viewportAspect: { value: 16 / 9 },
    clock: { value: 0 },
    focus: { value: 0 },
    focusDepth: { value: 1 },
    glide: { value: 0 },
    glideProgress: { value: 0 },
    glideDirection: { value: 1 },
  };

  function make(parent, mirror) {
    const material = new ShaderMaterial({
      uniforms: { ...uniforms, reflected: { value: mirror ? 1 : 0 } },
      transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      vertexShader: `
        attribute vec3 before, after;
        attribute vec2 edge;
        uniform float viewportAspect, progress, reflected, clock, focus, focusDepth, glide;
        varying vec2 coords;
        varying float front, silhouette, softness;
        vec3 surface(vec3 p) {
          if (reflected > .5) {
            p.x += sin(p.y*18.+clock*.85)*.025*p.y;
            p.z += cos(p.y*13.-clock*.61)*.022*p.y;
            p.y *= -.34;
            p.y += sin(p.x*9. + p.z*13. + clock*.66) * .019 * (1. + abs(p.y));
          }
          return p;
        }
        void main() {
          vec4 eye = modelViewMatrix * vec4(surface(position), 1.);
          vec4 clip = projectionMatrix * eye;
          vec4 a = projectionMatrix * modelViewMatrix * vec4(surface(before), 1.);
          vec4 b = projectionMatrix * modelViewMatrix * vec4(surface(after), 1.);
          vec2 aspect = vec2(viewportAspect, 1.);
          vec2 tangent = normalize((b.xy/max(.09,b.w)-a.xy/max(.09,a.w))*aspect);
          vec2 normal = vec2(-tangent.y, tangent.x)/aspect;
          vec3 observer = normalize(cameraPosition - (modelMatrix * vec4(0.,position.y,0.,1.)).xyz);
          vec3 radial = normalize(mat3(modelMatrix) * vec3(position.x,0.,position.z+.0001));
          float viewDot = dot(observer,radial);
          silhouette = smoothstep(-.99,-.06,viewDot);
          front = smoothstep(-.22,.58,viewDot);
          float taper = (.32+.68*smoothstep(-.129,-.110,edge.x)) * (.32+.68*smoothstep(0.,.028,progress-edge.x));
          float depth = max(.15,-eye.z);
          float closeView = focus * (1.-reflected);
          float apparentWidth = clamp(9.0 / depth, 1., 3.7);
          softness = smoothstep(.08,.90,abs(depth-focusDepth)/max(.12,focusDepth)) * closeView;
          float halfWidth = mix(4.5,7.6,front) * taper * mix(1.,1.8,reflected);
          halfWidth *= mix(1.,apparentWidth,closeView) * (1.+softness*.38);
          halfWidth *= 1. + .48 * glide * (1. - reflected);
          clip.xy += normal * edge.y * (2. * halfWidth / 1080.) * clip.w;
          coords = edge;
          gl_Position = clip;
        }
      `,
      fragmentShader: `
        uniform float progress, clock, reflected, focus, glide, glideProgress, glideDirection;
        varying vec2 coords;
        varying float front, silhouette, softness;
        void main() {
          if (coords.x > progress) discard;
          float x = abs(coords.y);
          float core = exp(-x*x*mix(40.,19.,softness));
          float glow = exp(-x*x*mix(6.,4.2,softness))*(1.-smoothstep(.72,1.,x));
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
          float trailDistance = (glideProgress - coords.x) * glideDirection;
          float trail = smoothstep(-.027, .006, trailDistance) * exp(-max(0.,trailDistance) * 8.)
            * (1. - smoothstep(.14,.23,trailDistance));
          float glideLight = glide * trail * (1. - reflected);
          float alpha = (core*(.96-softness*.28) + glow*(.145+.22*focus)) * mix(lit,max(lit,.57),focus);
          vec3 hue = mix(vec3(.24,.46,.75),vec3(.83,.93,1.06),core);
          hue *= (1.04 + light * (.70 + .83 * front)) * (1. + .8 * glideLight);
          alpha *= 1. + .6 * glideLight;
          alpha += .27 * glow * glideLight;
          float foundation = mix(1.0 - .83 * smoothstep(2.55,3.6,clock),1.0,smoothstep(-.035,.006,coords.x));
          alpha *= foundation;
          if (reflected > .5) {
            alpha = glow * lit * .20 * exp(-max(0.,coords.x)*5.0) * foundation;
            hue *= vec3(.65,.78,.88);
          }
          gl_FragColor = vec4(hue,alpha*(1.-mix(.35,.81,reflected)*focus));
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
    update(time, landing, aspect, focus = 0, focusDepth = 1, glide = null) {
      if (landing !== currentLanding) {
        updateGround(landing);
        currentLanding = landing;
      }
      uniforms.progress.value = flightProgress(time, landing);
      uniforms.viewportAspect.value = aspect;
      uniforms.clock.value = time;
      uniforms.focus.value = focus;
      uniforms.focusDepth.value = focusDepth;
      uniforms.glide.value = glide?.amount ?? 0;
      uniforms.glideProgress.value = glide?.progress ?? 0;
      uniforms.glideDirection.value = glide?.direction ?? 1;
      ribbon.material.depthTest = focus > .05;
      ribbon.visible = reflection.visible = time > ribbonGroundStart;
    },
  };
}
