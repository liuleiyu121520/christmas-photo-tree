import { CanvasTexture, Mesh, PlaneGeometry, ShaderMaterial, SRGBColorSpace } from 'three';
import { ease } from './camera.js';
import { assetUrl } from '../../engine/params.js';

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function makeOverlayMesh(canvas, renderOrder) {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const material = new ShaderMaterial({
    uniforms: {
      image: { value: texture }, opacity: { value: 1 },
      offset: { value: 0 }, blur: { value: 0 },
      scale: { value: 1 }, texel: { value: [1 / canvas.width, 1 / canvas.height] },
    },
    depthTest: false,
    depthWrite: false,
    transparent: true,
    toneMapped: false,
    vertexShader: `
      varying vec2 vUv;
      uniform float offset, scale;
      void main() {
        vUv = uv;
        vec2 anchor = vec2(0.0, -.85);
        gl_Position = vec4(anchor + (position.xy - anchor) * scale + vec2(0.0, offset), 0.0, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D image;
      uniform float opacity, blur;
      uniform vec2 texel;
      void main() {
        vec2 d = texel * blur;
        vec4 color = texture2D(image, vUv) * .4;
        color += texture2D(image, vUv + vec2(d.x, d.y)) * .15;
        color += texture2D(image, vUv + vec2(-d.x, d.y)) * .15;
        color += texture2D(image, vUv + vec2(d.x, -d.y)) * .15;
        color += texture2D(image, vUv - vec2(d.x, d.y)) * .15;
        gl_FragColor = vec4(color.rgb, color.a * opacity);
      }
    `,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  return mesh;
}

function drawCode(canvas, portrait) {
  const ctx = canvas.getContext('2d');
  const lines = [
    'function spiral(progress) {',
    '  const angle = 1.18 - TAU * 4.5 * progress',
    '  const radius = 3.65 * (1 - progress) ** .91',
    '  return [sin(angle) * radius, y, cos(angle) * radius]',
    '}',
    '',
    'function photoToDust(atlas) {',
    '  context.drawImage(atlas, 0, 0)',
    '  return context.getImageData(0, 0, w, h)',
    '}',
    '',
    'function starlight(time) {',
    '  return .86 + .14 * cos(time * 2.4)',
    '}',
    '',
    'float ripple(float life) {',
    '  float elapsed = mod(max(life, 0.), 10.);',
    '  return 3.15 + elapsed * .48;',
    '}',
  ];
  const size = portrait ? 13 : 16;
  ctx.font = `${size}px "SFMono-Regular", Consolas, monospace`;
  ctx.fillStyle = 'rgba(79, 97, 120, 0.20)';
  const lineHeight = size * 1.42;
  const left = canvas.width * (portrait ? .025 : .032);
  const top = canvas.height * (portrait ? .13 : .16);
  for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], left, top + i * lineHeight);
}

function drawGreeting(canvas, text, name, portrait) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f4f9ff';
  ctx.shadowColor = 'rgba(183, 216, 255, .10)';
  ctx.shadowBlur = portrait ? 4 : 5.5;
  ctx.font = `${portrait ? 141 : 105}px "S0 Great Vibes", "PingFang SC", cursive`;
  ctx.fillText(text || 'Merry Christmas', canvas.width / 2, canvas.height * .925, canvas.width * (portrait ? .88 : .66));
  if (name) {
    ctx.shadowBlur = 4;
    ctx.font = `${portrait ? 29 : 26}px "PingFang SC", "Noto Sans SC", sans-serif`;
    ctx.fillText(`给 ${name}`, canvas.width / 2, canvas.height * .958, canvas.width * .8);
  }
}

export function createOverlay(scene, { text = '', name = '', portrait = false } = {}) {
  const width = portrait ? 1080 : 1920;
  const height = portrait ? 1920 : 1080;
  const codeCanvas = makeCanvas(width, height);
  drawCode(codeCanvas, portrait);
  const code = makeOverlayMesh(codeCanvas, 1000);
  scene.add(code);

  const greetingCanvas = makeCanvas(width, height);
  const greeting = makeOverlayMesh(greetingCanvas, 1001);
  greeting.visible = false;
  scene.add(greeting);

  const font = new FontFace('S0 Great Vibes', `url("${assetUrl('fonts/GreatVibes-Regular.ttf')}")`);
  const ready = font.load().then(loaded => {
    document.fonts.add(loaded);
    drawGreeting(greetingCanvas, text.trim(), name.trim(), portrait);
    greeting.material.uniforms.image.value.needsUpdate = true;
  });

  return {
    ready,
    update(time) {
      const progress = Math.max(0, Math.min(1, time - 8.5));
      const eased = progress * progress * (3 - 2 * progress);
      greeting.visible = progress > 0;
      greeting.material.uniforms.opacity.value = eased;
      const push = portrait ? 0 : ease((time - 12) / 6) * (1 - ease((time - 18) / 2));
      greeting.material.uniforms.offset.value = -24 / height * (1 - eased) - .046 * push;
      greeting.material.uniforms.scale.value = 1 - .086 * push;
      greeting.material.uniforms.blur.value = 5 * (1 - eased);
    },
  };
}
