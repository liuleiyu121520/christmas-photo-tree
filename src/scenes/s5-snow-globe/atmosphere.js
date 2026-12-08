import {
  CanvasTexture, Color, Mesh, MeshPhysicalMaterial, ShaderMaterial, SphereGeometry,
  SRGBColorSpace, Vector3,
} from 'three';
import { rng } from '../../engine/random.js';

export function paintedTexture(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'), width, height);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function createBackdrop(seed, wide) {
  const random = rng(seed + 18);
  return paintedTexture(wide ? 1200 : 720, wide ? 720 : 1280, (ctx, width, height) => {
    const base = ctx.createLinearGradient(0, 0, width * .65, height);
    base.addColorStop(0, '#170c0a');
    base.addColorStop(.52, '#3a1410');
    base.addColorStop(1, '#1a0d08');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, width, height);
    const pools = [
      [.39, .42, .65, '144,64,30', .49],
      [.85, .27, .34, '130,50,31', .34],
      [.20, .68, .44, '165,84,38', .19],
    ];
    for (const [x, y, radius, rgb, alpha] of pools) {
      const glow = ctx.createRadialGradient(x * width, y * height, 0, x * width, y * height, radius * width);
      glow.addColorStop(0, `rgba(${rgb},${alpha})`);
      glow.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);
    }

    const lamps = [
      [.06, .31, .060, .39], [.14, .23, .023, .62], [.23, .32, .039, .33],
      [.06, .51, .045, .32], [.17, .52, .020, .43], [.13, .40, .037, .34],
      [.86, .22, .035, .34], [.96, .27, .050, .58], [.83, .38, .040, .31],
      [.92, .47, .040, .42], [.78, .21, .017, .44], [.95, .58, .067, .26],
      [.26, .14, .014, .40], [.71, .14, .022, .28],
    ];
    for (const [x, y, size, alpha] of lamps) {
      const px = (x + (random() - .5) * .045) * width;
      const py = (y + (random() - .5) * .055) * height;
      const radius = size * width;
      const lamp = ctx.createRadialGradient(px, py, 0, px, py, radius);
      const amber = random() < .65 ? '255,169,85' : '255,209,139';
      lamp.addColorStop(0, `rgba(${amber},${alpha})`);
      lamp.addColorStop(.36, `rgba(${amber},${alpha * .8})`);
      lamp.addColorStop(.65, `rgba(${amber},${alpha * .25})`);
      lamp.addColorStop(1, `rgba(${amber},0)`);
      ctx.fillStyle = lamp;
      ctx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
    }

    const vignette = ctx.createRadialGradient(width / 2, height * .48, width * .18, width / 2, height * .48, height * .71);
    vignette.addColorStop(0, '#10060400');
    vignette.addColorStop(1, '#100604c4');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);

    for (let i = 0; i < 14000; i++) {
      const opacity = random() * .037;
      ctx.fillStyle = i % 2 ? `rgba(255,203,163,${opacity})` : `rgba(8,2,1,${opacity})`;
      ctx.fillRect(random() * width, random() * height, 1, 1);
    }
  });
}

export function createGlass(group) {
  // The wooden collar conceals the lower part of the sphere.
  const geometry = new SphereGeometry(3, 64, 40, 0, Math.PI * 2, 0, Math.acos(-1.98 / 3));
  const transmission = new Mesh(geometry, new MeshPhysicalMaterial({
    color: '#fff4e9', transmission: 1, roughness: .05, thickness: .5, ior: 1.3,
    attenuationColor: new Color('#ffe2c6'), attenuationDistance: 13,
    depthWrite: false, transparent: true,
  }));
  const highlights = new Mesh(geometry, new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      visibility: { value: 1 },
      fallback: { value: 0 },
      keyDirection: { value: new Vector3(-.67, .66, .49).normalize() },
      rimDirection: { value: new Vector3(.82, .29, .14).normalize() },
    },
    vertexShader: `
      varying vec3 worldPosition;
      varying vec3 worldNormal;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        worldPosition = world.xyz;
        worldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform float visibility, fallback;
      uniform vec3 keyDirection, rimDirection;
      varying vec3 worldPosition, worldNormal;

      float softbox(vec3 n, vec3 direction, vec2 halfSize, float edge) {
        vec3 horizontal = normalize(cross(vec3(0., 1., 0.), direction));
        vec3 vertical = cross(direction, horizontal);
        vec2 delta = abs(vec2(dot(n, horizontal), dot(n, vertical)));
        vec2 border = smoothstep(halfSize - edge, halfSize + edge, delta);
        return (1. - border.x) * (1. - border.y) * smoothstep(.4, .9, dot(n, direction));
      }

      void main() {
        vec3 n = normalize(worldNormal);
        vec3 view = normalize(cameraPosition - worldPosition);
        vec3 reflection = reflect(-view, n);
        float edge = 1. - max(0., dot(n, view));
        float rim = pow(edge, 3.1) * (.12 + .56 * max(0., dot(n, rimDirection)));
        float key = softbox(reflection, keyDirection, vec2(.24, .58), .12);
        float keyCore = softbox(reflection, keyDirection, vec2(.15, .46), .052);
        float side = softbox(reflection, rimDirection, vec2(.075, .52), .085);
        float sky = pow(max(0., reflection.y), 3.) * .12;
        float alpha = rim + key * .20 + keyCore * .24 + side * .29 + sky + fallback * .024;
        vec3 amber = vec3(.78, .30, .095);
        vec3 cream = vec3(1., .82, .59);
        gl_FragColor = vec4(mix(amber, cream, clamp(.42 + keyCore * .54 + side * .39, 0., 1.)),
          min(.66, alpha) * visibility);
        #include <colorspace_fragment>
      }`,
  }));
  highlights.renderOrder = 5;
  group.add(transmission, highlights);
  return {
    update(visibility, physical) {
      transmission.visible = physical && visibility > .001;
      transmission.material.opacity = visibility;
      highlights.visible = visibility > .001;
      highlights.material.uniforms.visibility.value = visibility;
      highlights.material.uniforms.fallback.value = Number(!transmission.visible);
    },
  };
}
