import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial,
  Points, RingGeometry, ShaderMaterial,
} from 'three';
import { addAurora, addIceLake, addSnow, addStarSky, addTreeStar } from '../../engine/environment.js';
import { rng } from '../../engine/random.js';

export function createScenery(scene, camera, field, seed) {
  const sky = addStarSky(scene, { seed, top: '#05070f', horizon: '#101834' });
  const aurora = addAurora(scene);
  aurora.material.uniforms.intensity = { value: 1 };
  aurora.material.fragmentShader = aurora.material.fragmentShader
    .replace('uniform float time;', 'uniform float time, intensity;')
    .replace('*fade, 1.);', '*fade*intensity, 1.);');
  const snow = addSnow(scene, { count: 640, width: 29, height: 25, depth: 25, seed: seed + 88 });
  const lake = addIceLake(scene, { y: -4.18, size: 65 });
  const star = addTreeStar(scene, { radius: .43, color: '#fff5df', crisp: true });
  const cross = star.getObjectByName('rays');
  star.position.y = 4.09;
  // 给极光叠加留出亮度余量，避免星面的尖角被全屏辉光抹平。
  star.children[0].material.color.multiplyScalar(.82);
  cross.material.uniforms.hue.value.multiplyScalar(.82);
  cross.scale.setScalar(.94);
  const rings = Array.from({ length: 3 }, () => {
    const material = new MeshBasicMaterial({
      color: '#79c3ff', side: DoubleSide, transparent: true, depthWrite: false, blending: AdditiveBlending,
    });
    const ring = new Mesh(new RingGeometry(.984, 1, 96), material);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -4.15;
    scene.add(ring);
    return ring;
  });

  const random = rng(seed + 71);
  const lightGeometry = new BufferGeometry();
  const positions = new Float32Array(360 * 3);
  const phases = new Float32Array(360);
  const accents = new Float32Array(360);
  for (let i = 0; i < phases.length; i++) {
    const h = i / phases.length;
    const angle = h * Math.PI * 2 * 5.25;
    const radius = (1 - h) * 2.82 + (random() - .5) * .17;
    const y = -3.5 + 7.06 * h + (random() - .5) * .21;
    positions.set([radius * Math.cos(angle), y, radius * Math.sin(angle)], i * 3);
    phases[i] = random() * Math.PI * 2;
    accents[i] = i % 11 === 0 ? 1 : i % 17 === 0 ? 2 : 0;
  }
  lightGeometry.setAttribute('position', new BufferAttribute(positions, 3));
  lightGeometry.setAttribute('phase', new BufferAttribute(phases, 1));
  lightGeometry.setAttribute('accent', new BufferAttribute(accents, 1));
  const lightsMaterial = new ShaderMaterial({
    blending: AdditiveBlending, transparent: true, depthWrite: false,
    uniforms: { time: { value: 0 }, glow: { value: 1 }, pixelScale: { value: 1 } },
    vertexShader: `
      uniform float time, pixelScale;
      attribute float phase, accent;
      varying float tint, sparkle;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * eye;
        sparkle = .45 + .55 * (.5 + .5 * sin(time * 2.5 + phase));
        tint = accent;
        gl_PointSize = (accent > .5 ? 150. : 61.) * pixelScale * (.78 + .22 * sparkle) / -eye.z;
      }
    `,
    fragmentShader: `
      varying float tint, sparkle;
      uniform float glow;
      void main() {
        float dotLight = 1. - smoothstep(.075, .46, length(gl_PointCoord - .5));
        vec3 color = tint > 1.5 ? vec3(1.7,.10,.17) : tint > .5 ? vec3(1.45,.81,.29) : vec3(.30,.74,1.28);
        gl_FragColor = vec4(color, dotLight * sparkle * glow);
      }
    `,
  });
  const lights = new Points(lightGeometry, lightsMaterial);
  scene.add(lights);

  return (time, spread, pulse, resolution, heart) => {
    sky.update(time);
    aurora.update(time);
    aurora.material.uniforms.intensity.value = .83 + spread * .64 + pulse * .34;
    snow.update(time);
    lake.update(time);
    const hidden = Math.max(spread, heart);
    star.visible = hidden < .15;
    star.position.set(0, 4.09, 0).applyMatrix4(field.mesh.matrixWorld);
    star.scale.setScalar(field.mesh.scale.x * Math.max(.001, 1 - hidden / .15));
    star.quaternion.copy(camera.quaternion);
    cross.rotation.z = .18 + time * .19;
    lights.quaternion.copy(field.mesh.quaternion);
    lights.scale.copy(field.mesh.scale);
    lights.visible = hidden < .42;
    lightsMaterial.uniforms.time.value = time;
    lightsMaterial.uniforms.pixelScale.value = Math.max(.65, resolution / 900);
    lightsMaterial.uniforms.glow.value = (1 - Math.min(1, hidden / .42)) * .88;
    rings.forEach((ring, i) => {
      const loop = (time * .38 + i / rings.length) % 1;
      ring.scale.setScalar(.8 + loop * 5.7);
      ring.material.opacity = Math.sin(Math.PI * loop) * (.27 * (1 - spread) + pulse * .18);
    });
  };
}
