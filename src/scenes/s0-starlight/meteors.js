import { Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector4 } from 'three';
import { rng } from '../../engine/random.js';

const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => {
  const x = clamp(value);
  return x * x * (3 - 2 * x);
};

export function createMeteors(scene, { seed = 2026 } = {}) {
  const spacing = rng(Number(seed) + 52);
  const appearance = rng(Number(seed) + 1207);
  const events = [];
  let nextStart = 9.5;

  function addEvent() {
    const event = {
      start: nextStart,
      duration: .6 + appearance() * .3,
      angle: (8 + appearance() * 12) * Math.PI / 180,
      length: .08 + appearance() * .06,
      offset: appearance(),
      height: appearance(),
      right: appearance() > .5,
    };
    events.push(event);
    nextStart += 4 + spacing() * 3;
    return event;
  }

  const material = new ShaderMaterial({
    uniforms: {
      bounds: { value: new Vector4() },
      head: { value: new Vector2() },
      direction: { value: new Vector2() },
      trailLength: { value: 0 },
      width: { value: 0 },
      trailOpacity: { value: 0 },
      headOpacity: { value: 0 },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      uniform vec4 bounds;
      void main() {
        vec2 point = mix(bounds.xy, bounds.zw, position.xy * .5 + .5);
        gl_Position = vec4(point, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec2 head, direction;
      uniform float trailLength, width, trailOpacity, headOpacity;
      void main() {
        vec2 delta = gl_FragCoord.xy - head;
        float along = dot(delta, direction);
        float across = abs(dot(delta, vec2(-direction.y, direction.x)));
        float line = 1.0 - smoothstep(width * .28, width * .8 + .45, across);
        float taper = pow(1.0 - clamp(along / trailLength, 0.0, 1.0), 1.3);
        float trail = line * taper * step(0.0, along) * step(along, trailLength);
        float glow = exp(-dot(delta, delta) / (width * width * 2.0 + 1.0));
        float alpha = trail * trailOpacity + glow * headOpacity;
        gl_FragColor = vec4(.72, .87, 1.0, min(alpha, .82));
      }
    `,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  mesh.visible = false;
  scene.add(mesh);

  function update(time, camera, pixelHeight, focusAmount = 0) {
    while (nextStart <= time) addEvent();
    let low = 0, high = events.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (events[mid].start <= time) low = mid + 1;
      else high = mid;
    }
    const event = events[low - 1];
    const progress = event ? (time - event.start) / event.duration : 1;
    const focusVisibility = 1 - smooth((focusAmount - .15) / .55);
    mesh.visible = Boolean(event && progress >= 0 && progress < 1 && focusVisibility > .001);
    if (!mesh.visible) return;

    const height = pixelHeight;
    const width = height * camera.aspect;
    const dx = Math.cos(event.angle), dy = Math.sin(event.angle);
    const distance = (1 - (1 - clamp(progress / .85)) ** 2) * width * .12;
    const x = (event.right ? .86 : .245) * width + (event.offset - .5) * width * .025 - dx * distance;
    const y = (.86 + event.height * .08) * height - dy * distance;
    const length = event.length * width * smooth(progress / .22);
    const thickness = (1.1 + event.offset * .7) * height / 1080;
    const margin = Math.max(3, thickness * 3);
    const tailX = x + dx * length, tailY = y + dy * length;
    const bounds = material.uniforms.bounds.value;
    bounds.set((x - margin) / width * 2 - 1, (y - margin) / height * 2 - 1,
      (tailX + margin) / width * 2 - 1, (tailY + margin) / height * 2 - 1);
    material.uniforms.head.value.set(x, y);
    material.uniforms.direction.value.set(dx, dy);
    material.uniforms.trailLength.value = Math.max(length, .001);
    material.uniforms.width.value = thickness;
    const fade = smooth(progress / .12) * (1 - smooth((progress - .72) / .28)) * focusVisibility;
    material.uniforms.trailOpacity.value = .50 * fade;
    material.uniforms.headOpacity.value = .40 * fade * (1 - smooth((progress - .66) / .25));
  }

  return { update };
}
