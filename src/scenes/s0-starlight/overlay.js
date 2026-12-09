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

const codeListing = `function spiral(progress, target) {
  const a = 1.18 - tau * 4.5 * progress;
  const radius = treeRadius * Math.pow(1 - progress, .91);
  const y = .26 + (treeHeight - .26) * progress;
  return target.set(Math.sin(a) * radius, y, Math.cos(a) * radius);
}

function starlight(time) {
  return .86 + .14 * Math.cos(time * 2.4);
}

function photoToDust(textures) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  return textures.map(({ image, userData }) => {
    canvas.width = image.width;
    canvas.height = image.height;

float ridge(float x) {
  float i = floor(x);
  float f = fract(x);
  float a = hash(vec2(i, 13.3));
  float b = hash(vec2(i + 1.0, 13.3));
  float top = .3 + .7 * hash(vec2(i, 42.7));

function updateGround(landing) {
  const position = geometry.getAttribute('position');
  const before = geometry.getAttribute('before');
  const after = geometry.getAttribute('after');
  const edge = geometry.getAttribute('edge');

float spike(vec2 p, float angle, float length) {
  vec2 axis = vec2(cos(angle),sin(angle));
  float x = dot(p,axis);
  float y = dot(p,vec2(-axis.y,axis.x));
  float width = .0045 * (1.-smoothstep(.05,length,max(0.,x)))+.0007;
  return exp(-y/width) * exp(-max(0.,x)*2.4/length)

function addEvent() {
  const event = {
    start: nextStart,
    duration: .6 + appearance() * .3,
    angle: (8 + appearance() * 12) * Math.PI / 180,

function addPoints(reflected) {
  const material = new ShaderMaterial({
    uniforms,
    defines: reflected ? { ICE_MIRROR: 1 } : {},
    transparent: true,

function beatAt(index) {
  const cycle = Math.floor(index / beats.length);
  return entry + cycle * period + beats[index - cycle * beats.length];
}

float reveal(float time, float start) {
  float progress = clamp((time - start) / .28, 0.0, 1.0);
  return smoothstep(0.0, .55, progress) * (1.0 + .30 * sin(progress * 3.14159265));
}

function power2(value) {
  const x = unit(value);
  return x < .5 ? 4 * x ** 3 : 1 - 4 * (1 - x) ** 3;
}

function cameraTurn(time) {
  return MathUtils.degToRad(4 * Math.max(0, Math.min(filmDuration, time) - 8)
    + 5 * Math.max(0, time - filmDuration));
}

function orbitResumeIntegral(elapsed) {
  const progress = unit(elapsed / 1.5);
  return 1.5 * progress ** 3 * (1 - .5 * progress) + Math.max(0, elapsed - 1.5);
}

function assetUrl(path) {
  const root = document.querySelector('meta[name="asset-root"]')?.content ?? './';
  return new URL(path, new URL(root, document.baseURI)).href;
}
`;

function createCodeOverlay(width, height, portrait) {
  const left = portrait ? .025 : .032;
  const right = portrait ? .35 : .368;
  const top = portrait ? .07 : .118;
  const bottom = portrait ? .307 : .575;
  const size = portrait ? 13 : 16;
  const rowHeight = Math.round(size * 1.42);
  const lines = codeListing.split('\n');
  const canvas = makeCanvas(Math.round((right - left) * width), rowHeight * lines.length);
  const ctx = canvas.getContext('2d');
  ctx.font = `${size}px "SFMono-Regular", Consolas, monospace`;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#4f6178';
  lines.forEach((line, index) => ctx.fillText(line, 0, (index + .5) * rowHeight));

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const material = new ShaderMaterial({
    uniforms: {
      image: { value: texture },
      bounds: { value: [left, 1 - bottom, right, 1 - top] },
      opacity: { value: 1 }, scrollRows: { value: 0 },
      windowRows: { value: (bottom - top) * height / rowHeight },
      totalRows: { value: lines.length },
    },
    depthTest: false,
    depthWrite: false,
    transparent: true,
    toneMapped: false,
    vertexShader: `
      uniform vec4 bounds;
      varying vec2 panel;
      void main() {
        panel = vec2(uv.x, 1. - uv.y);
        gl_Position = vec4(mix(bounds.xy, bounds.zw, uv) * 2. - 1., 0., 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D image;
      uniform float opacity, scrollRows, windowRows, totalRows;
      varying vec2 panel;
      void main() {
        float row = scrollRows + panel.y * windowRows;
        vec4 glyph = texture2D(image, vec2(panel.x, 1. - fract(row / totalRows)));
        float mask = smoothstep(0., .15, panel.y) * (1. - smoothstep(.80, 1., panel.y));
        mask *= 1. - smoothstep(.96, 1., panel.x);
        float distanceToLine = abs(floor(row) + .5 - scrollRows - .60 * windowRows);
        float highlight = 1. - smoothstep(0., .75, distanceToLine);
        gl_FragColor = vec4(glyph.rgb, glyph.a * opacity * mask * mix(.20, .35, highlight));
      }
    `,
  });
  const code = new Mesh(new PlaneGeometry(2, 2), material);
  code.name = 'S0 scrolling code';
  code.frustumCulled = false;
  code.renderOrder = 1000;
  return {
    mesh: code,
    update(time, opacity) {
      code.visible = opacity > .001;
      material.uniforms.opacity.value = opacity;
      material.uniforms.scrollRows.value = (time * height * .005 / rowHeight) % lines.length;
    },
  };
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
  const code = createCodeOverlay(width, height, portrait);
  scene.add(code.mesh);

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
    update(time, interactiveFocus = 0, scrollTime = time) {
      const entrance = ease((time - 8.5) / 1);
      const departure = 1 - ease((time - 13) / .8);
      const returnFade = ease((time - 19.5) / .8);
      const interactiveFade = 1 - ease(interactiveFocus);
      const codeFade = Math.max(departure, ease(time - 19.5)) * interactiveFade;
      code.update(scrollTime, codeFade);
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
