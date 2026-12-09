import { MathUtils, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { treeBottom } from './route.js';

// A distant curtain above a brushed brass dial. The hours stay fixed in the world as the camera moves.
export function createAtmosphere(scene, seed) {
  const time = { value: 0 };
  const light = { value: 0 };
  const sky = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    depthWrite: false, depthTest: false,
    uniforms: { time, light, skySeed: { value: seed % 10000 } },
    vertexShader: `varying vec2 at;
      void main() { at = uv; gl_Position = vec4(position.xy, .999, 1.); }`,
    fragmentShader: `
      uniform float time, light, skySeed;
      varying vec2 at;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      void main() {
        vec2 p = at;
        float height = .84 + .062*sin(p.x*7.3 + time*.057) + .044*sin(p.x*11.6 - time*.041);
        float d = p.y - height;
        float pleats = .74+.16*sin(41.*p.x + 2.*sin(10.*p.x + time*.067))+.1*sin(83.*p.x-time*.06);
        float veil = exp(-max(d,0.)*12.-max(-d,0.)*42.)*pleats;
        float lobes = .25 + .75 * abs(cos(p.x*3.8-.3));
        vec3 base = mix(vec3(.012,.006,.016),vec3(.003,.002,.009),smoothstep(.2,1.,p.y));
        vec3 hue = mix(vec3(.19,.063,.029),vec3(.082,.037,.116),smoothstep(.12,.88,p.x));
        vec3 sky = base + hue * (veil*.47 + .15*exp(-abs(d+.075)*16.))*lobes;
        vec2 grid = p*vec2(106.,90.);
        vec2 cell = floor(grid);
        float bright = hash(cell+skySeed);
        vec2 center = .15+.7*vec2(hash(cell+19.),hash(cell+71.));
        float dotLight = 1.-smoothstep(.008,.12,length(fract(grid)-center));
        sky += vec3(.84,.66,.48)*dotLight*smoothstep(.918,1.,bright)*(.65+.25*sin(time*.47+bright*90.));
        gl_FragColor = vec4(sky * light, 1.);
      }`,
  }));
  sky.frustumCulled = false;
  sky.renderOrder = -100;
  scene.add(sky);
  const ground = new Mesh(new PlaneGeometry(68, 68), new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { time, light },
    vertexShader: `varying vec2 p;
      void main() { p = position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `
      varying vec2 p; uniform float time, light;
      float line(float x) { float w = max(.011, fwidth(x)); return 1.-smoothstep(0.,w*1.65,abs(x)); }
      void main() {
        float r = length(p);
        float a = atan(p.x,p.y);
        float inner = line(r-3.75);
        float rim = line(r-4.18) + .5*line(r-4.25);
        float tick = sin(a*30.)*r/30.;
        float major = 1.-smoothstep(.11,.26,abs(sin(a*6.)));
        float ticks = line(tick)*smoothstep(3.99-major*.13,4.014-major*.13,r)*(1.-smoothstep(4.12,4.14,r));
        float gleam = .45+.55*pow(.5+.5*cos(a-time*.17),2.);
        float reflected = exp(-dot(p,p*vec2(.22,.05))) * (.80+.20*cos(r*10.-time*.5));
        vec3 brass = vec3(.023,.012,.017) + vec3(.102,.043,.013)*reflected;
        brass += vec3(.32,.16,.055)*(inner*.45 + rim*.75 + ticks)*gleam;
        gl_FragColor = vec4(brass*light,(1.-smoothstep(5.,26.,r))*light);
      }`,
  }));
  ground.rotation.x = -Math.PI/2;
  ground.position.y = treeBottom - .30;
  ground.renderOrder = -50;
  scene.add(ground);
  return t => {
    time.value = t;
    light.value = MathUtils.smoothstep(t, 1.1, 2.6);
  };
}
