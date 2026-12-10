import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, Mesh, PlaneGeometry, ShaderMaterial,
} from 'three';
import { ease, tau } from './camera.js';

export function starlight(time) {
  return .86 + .14 * Math.cos(time * 2.4);
}

function crystal() {
  const xyz = [];
  const colors = [];
  const rim = Array.from({ length: 10 }, (_, i) => {
    const a = Math.PI / 2 + i * tau / 10;
    const r = i % 2 === 0 ? .428 : .191;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
  const tone = new Color();
  function face(a, b, c, hue) {
    xyz.push(...a, ...b, ...c);
    tone.set(hue).multiplyScalar(.86);
    for (let v = 0; v < 3; v++) colors.push(tone.r, tone.g, tone.b);
  }
  const cool = ['#92abc0', '#e2f7ff', '#8398b1', '#c6e6f8', '#6f8fa8', '#c9e7ed', '#9db8cd', '#e8fbff', '#adc9dc', '#7a99b8'];
  for (let i = 0; i < 10; i++) {
    const a = rim[i], b = rim[(i + 1) % 10];
    const A = a.map(v => v * .83), B = b.map(v => v * .83);
    face([0, 0, .164], [...A, .051], [...B, .051], cool[i]);
    face([...A, .051], [...a, .005], [...b, .005], i % 2 ? '#aacbdc' : '#ecfaff');
    face([...A, .051], [...b, .005], [...B, .051], i % 2 ? '#dff8ff' : '#acd2e3');
    face([0, 0, -.127], [...b, .005], [...a, .005], cool[(i + 3) % 10]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(xyz), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  const material = new ShaderMaterial({
    vertexColors: true,
    uniforms: { light: { value: 1 } },
    vertexShader: `
      varying vec3 stone;
      varying vec3 local;
      void main() {
        stone = color;
        local = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec3 stone;
      varying vec3 local;
      uniform float light;
      void main() {
        float caustic = .84 + .27 * exp(-length(local.xy)*5.);
        float frost = .95 + .09 * sin(local.x*30.-local.y*22.);
        gl_FragColor = vec4(stone*caustic*frost*light,1.);
      }
    `,
  });
  return new Mesh(geometry, material);
}

function createReflection(scene) {
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { time: { value: 0 }, opacity: { value: 0 } },
    vertexShader: `
      varying vec2 lake;
      void main() {
        lake = (uv-.5)*2.;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec2 lake;
      uniform float time, opacity;
      void main() {
        vec2 p = vec2(lake.x + sin(lake.y*17.+time*.78)*.046, lake.y);
        float radius = length(p);
        float petal = pow(.5+.5*cos(5.*atan(p.y,p.x)+1.57),1.7);
        float star = 1.-smoothstep(.19+.21*petal,.36+.29*petal,radius);
        float wash = exp(-dot(p,p)*5.5);
        gl_FragColor = vec4(.56,.75,.91,opacity * (.54*star + .39*wash));
      }
    `,
  });
  const shadow = new Mesh(new PlaneGeometry(2.4, 1.45), material);
  shadow.renderOrder = -7;
  scene.add(shadow);
  return shadow;
}

export function createCrystalStar(scene) {
  const mirror = createReflection(scene);
  const root = new Group();
  scene.add(root);
  const form = crystal();
  root.add(form);
  const uniforms = { reach: { value: .5 }, intensity: { value: .6 } };
  const material = new ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
    vertexShader: `
      varying vec2 plane;
      void main() {
        plane = (uv-.5)*2.;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: `
      uniform float reach, intensity;
      varying vec2 plane;
      float spike(vec2 p, float angle, float length) {
        vec2 axis = vec2(cos(angle),sin(angle));
        float x = dot(p,axis);
        float y = abs(dot(p,vec2(-axis.y,axis.x)));
        float width = .0045 * (1.-smoothstep(.05,length,max(0.,x)))+.0007;
        return exp(-y/width) * exp(-max(0.,x)*2.4/length)
          * smoothstep(-.009,.006,x) * (1.-smoothstep(length*.62,length,x));
      }
      void main() {
        float radius = length(plane);
        float haze = .095*exp(-radius*12.) + .047*exp(-radius*radius*8.5);
        float streaks = spike(plane,.04,.98*reach) + .76*spike(plane,3.18,.94*reach)
          + .83*spike(plane,1.47,.79*reach) + .64*spike(plane,4.61,.75*reach)
          + .50*spike(plane,.78,.66*reach) + .44*spike(plane,2.35,.64*reach)
          + .46*spike(plane,3.90,.53*reach) + .44*spike(plane,5.47,.57*reach);
        float vignette = 1.-smoothstep(.82,1.,radius);
        gl_FragColor = vec4(vec3(.53,.76,1.06),intensity*(haze+streaks)*vignette);
      }
    `,
  });
  const flare = new Mesh(new PlaneGeometry(4.35, 4.35), material);
  flare.renderOrder = 11;
  root.add(flare);
  return {
    update(time, landing, camera, position, portrait) {
      mirror.position.set(position.x, -.34 * position.y, position.z);
      mirror.quaternion.copy(camera.quaternion);
      mirror.material.uniforms.time.value = time;
      mirror.material.uniforms.opacity.value = .20 * Math.exp(-position.y * .41);
      root.position.copy(position);
      root.quaternion.copy(camera.quaternion);
      form.rotation.set(.14 * Math.cos(time * .79), .32 * Math.sin(time * .91), -.08 + .10 * Math.sin(time * 1.32));
      const flash = Math.max(0, 1 - Math.abs(time - .8) / .19, 1 - Math.abs(time - 1.6) / .19);
      const hit = ease((time - landing + .018) / .076) * (1 - ease((time - landing + .005) / .4));
      const canopyFlash = time >= 14.5 && time <= 14.8 ? 1 - ease((time - 14.5) / .3) : 0;
      const opened = ease((time - landing + .015) / .19);
      const radius = (.56 + opened * .41) * (1 + flash * .50 + hit * .24);
      uniforms.reach.value = Math.min(1.22, radius * starlight(time));
      uniforms.intensity.value = (.51 + flash * .45 + opened * .46 + hit * .9) * (1 + .6 * canopyFlash);
      form.material.uniforms.light.value = (1 + .37 * flash + .30 * hit) * (1 + .6 * canopyFlash);
      root.scale.setScalar((portrait ? 1.19 : 1) * (1 + .04 * hit));
      return hit;
    },
  };
}
