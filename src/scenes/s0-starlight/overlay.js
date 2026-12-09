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
      scale: { value: 1 }, thin: { value: 0 }, texel: { value: [1 / canvas.width, 1 / canvas.height] },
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
      uniform float opacity, blur, thin;
      uniform vec2 texel;
      void main() {
        vec4 color = texture2D(image, vUv);
        if (blur > .001) {
          vec2 d = texel * blur;
          color *= .4;
          color += texture2D(image, vUv + vec2(d.x, d.y)) * .15;
          color += texture2D(image, vUv + vec2(-d.x, d.y)) * .15;
          color += texture2D(image, vUv + vec2(d.x, -d.y)) * .15;
          color += texture2D(image, vUv - vec2(d.x, d.y)) * .15;
        }
        float fineAlpha = color.a;
        if (thin > .001) {
          float inner = texture2D(image, vUv).a;
          inner = min(inner, texture2D(image, vUv + vec2(texel.x * 2.4, 0.0)).a);
          inner = min(inner, texture2D(image, vUv - vec2(texel.x * 2.4, 0.0)).a);
          inner = min(inner, texture2D(image, vUv + vec2(0.0, texel.y * 2.4)).a);
          inner = min(inner, texture2D(image, vUv - vec2(0.0, texel.y * 2.4)).a);
          // Reduce residual edge opacity while keeping the original hairlines visible.
          fineAlpha = mix(color.a, min(color.a, max(inner, color.a * .18)), thin);
        }
        gl_FragColor = vec4(color.rgb, fineAlpha * opacity);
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

function drawGreeting(canvas, text, portrait, signatureTop = Infinity) {
  const ctx = canvas.getContext('2d');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f4f9ff';
  ctx.shadowColor = 'rgba(183, 216, 255, .04)';
  ctx.shadowBlur = portrait ? 2 : 2.75;
  ctx.font = `${portrait ? 141 : 105}px "S0 Great Vibes", "PingFang SC", cursive`;
  const greeting = text || 'Merry Christmas';
  const descent = ctx.measureText(greeting).actualBoundingBoxDescent * .90;
  const baseline = Math.min(canvas.height * .925, signatureTop - canvas.height * .015 - descent);
  ctx.save();
  ctx.translate(canvas.width / 2, baseline);
  ctx.transform(1.08, 0, -.12, .90, 0, 0);
  ctx.fillText(greeting, 0, 0, canvas.width * (portrait ? .88 : .66) / 1.08);
  ctx.restore();
}

function drawName(canvas, name, hero) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f4f9ff';
  ctx.shadowColor = 'rgba(183, 216, 255, .04)';
  ctx.shadowBlur = 2;
  const size = canvas.height * (hero ? .035 : .020);
  const baseline = canvas.height * (hero ? .745 : .985);
  ctx.font = `300 ${size}px "Songti SC", "STSong", "PingFang SC", serif`;
  const message = `给 ${name}`;
  const glyphs = typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter('zh', { granularity: 'grapheme' }).segment(message), part => part.segment)
    : Array.from(message);
  const measurements = glyphs.map(glyph => ctx.measureText(glyph));
  const spacing = size * .25;
  const width = measurements.reduce((total, measure) => total + measure.width, 0) + Math.max(0, glyphs.length - 1) * spacing;
  const horizontalScale = Math.min(1, canvas.width * .8 / Math.max(width, 1));
  const ascent = measurements.reduce((height, measure) => Math.max(height, measure.actualBoundingBoxAscent || size * .85), 0);
  ctx.save();
  ctx.translate((canvas.width - width * horizontalScale) / 2, baseline);
  ctx.scale(horizontalScale, 1);
  let x = 0;
  for (let i = 0; i < glyphs.length; i++) {
    ctx.fillText(glyphs[i], x, 0);
    x += measurements[i].width + spacing;
  }
  ctx.restore();
  return baseline - ascent;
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
  // Trim the high-resolution raster edges without outlining or changing the typeface.
  greeting.material.uniforms.thin.value = .98;
  greeting.visible = false;
  scene.add(greeting);

  const cleanName = name.trim();
  let initialName, closeName;
  if (cleanName) {
    const initialCanvas = makeCanvas(width, height);
    const closeCanvas = makeCanvas(width, height);
    initialName = makeOverlayMesh(initialCanvas, 1002);
    closeName = makeOverlayMesh(closeCanvas, 1003);
    initialName.visible = closeName.visible = false;
    scene.add(initialName, closeName);
  }

  const font = new FontFace('S0 Great Vibes', `url("${assetUrl('fonts/GreatVibes-Regular.ttf')}")`);
  const ready = font.load().then(loaded => {
    document.fonts.add(loaded);
    let signatureTop = Infinity;
    if (cleanName) {
      signatureTop = drawName(initialName.material.uniforms.image.value.image, cleanName, false);
      drawName(closeName.material.uniforms.image.value.image, cleanName, true);
      initialName.material.uniforms.image.value.needsUpdate = true;
      closeName.material.uniforms.image.value.needsUpdate = true;
    }
    drawGreeting(greetingCanvas, text.trim(), portrait, signatureTop);
    greeting.material.uniforms.image.value.needsUpdate = true;
  });

  return {
    ready,
    update(time, interactiveFocus = 0) {
      const entrance = ease((time - 8.5) / 1);
      const departure = 1 - ease((time - 13) / .8);
      const returnFade = ease((time - 19.5) / .8);
      const interactiveFade = 1 - ease(interactiveFocus);
      const codeFade = Math.max(departure, ease(time - 19.5)) * interactiveFade;
      code.visible = codeFade > .001;
      code.material.uniforms.opacity.value = codeFade;
      const firstAppearance = entrance * departure;
      const visible = Math.max(firstAppearance, returnFade) * interactiveFade;
      greeting.visible = visible > .001;
      greeting.material.uniforms.opacity.value = visible;
      greeting.material.uniforms.offset.value = -24 / height * (1 - entrance);
      greeting.material.uniforms.scale.value = 1;
      greeting.material.uniforms.blur.value = 5 * (1 - entrance);
      if (!cleanName) return;
      initialName.visible = firstAppearance * interactiveFade > .001;
      initialName.material.uniforms.opacity.value = firstAppearance * interactiveFade;
      initialName.material.uniforms.offset.value = -24 / height * (1 - entrance);
      const heroAlpha = ease((time - 16.5) / .6) * interactiveFade;
      const move = ease((time - 18) / 1.5);
      const scale = 1 - (1 - .020 / .035) * move;
      const target = -.49 - .48 * move;
      closeName.visible = heroAlpha > .001;
      closeName.material.uniforms.opacity.value = heroAlpha;
      closeName.material.uniforms.scale.value = scale;
      closeName.material.uniforms.offset.value = target - (-.85 + .36 * scale);
    },
  };
}
