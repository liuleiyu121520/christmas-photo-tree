import {
  CanvasTexture, Color, MathUtils, Mesh, PlaneGeometry, ShaderMaterial, Sprite, SpriteMaterial, SRGBColorSpace,
} from 'three';

function makeText(text, { width = 1024, height = 192, font, color = '#e6efff', align = 'center' }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  const x = align === 'left' ? 18 : width / 2;
  ctx.lineWidth = Math.max(3, height * .018);
  ctx.strokeStyle = '#070c1ec9';
  ctx.shadowColor = '#070c1e';
  ctx.shadowBlur = height * .075;
  ctx.strokeText(text, x, height / 2, width - 36);
  ctx.fillStyle = color;
  ctx.fillText(text, x, height / 2, width - 36);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const metrics = ctx.measureText(text);
  const padding = ctx.lineWidth / 2 + ctx.shadowBlur;
  texture.userData.inkBounds = {
    top: Math.max(0, .5 - ((metrics.actualBoundingBoxAscent || height * .3) + padding) / height),
    bottom: Math.min(1, .5 + ((metrics.actualBoundingBoxDescent || height * .3) + padding) / height),
  };
  return texture;
}

export function makeMonthMarker(text) {
  const map = makeText(text, { width: 256, height: 96, font: '500 52px "PingFang SC", sans-serif' });
  const marker = new Sprite(new SpriteMaterial({
    map, color: new Color('#deecff').multiplyScalar(1.16), depthWrite: false,
  }));
  marker.scale.set(.62, .62 * 96 / 256, 1);
  marker.renderOrder = 2;
  return marker;
}

export function createOverlays(camera, { title, name, heroTexture, heroAspect, heroDate }) {
  function makeLayer(map, order = 22) {
    const sprite = new Sprite(new SpriteMaterial({
      map, color: new Color(.81, .81, .81), depthTest: false, depthWrite: false, toneMapped: false,
    }));
    sprite.renderOrder = order;
    sprite.frustumCulled = false;
    camera.add(sprite);
    return sprite;
  }

  function makeCaption(text, options) {
    return makeLayer(makeText(text, options));
  }

  const intro = makeCaption(title, {
    font: '500 103px "Songti SC", "Noto Serif SC", Georgia, serif', color: '#f3f6ff',
  });
  const greeting = makeCaption('Merry Christmas', {
    height: 258, font: '175px "Great Vibes", cursive', color: '#f7dfa8',
  });
  const dedication = name ? makeCaption(`To ${name}`, {
    height: 128, font: '500 68px "PingFang SC", sans-serif', color: '#deecff',
  }) : null;
  const date = heroDate ? makeCaption(heroDate, {
    width: 700, height: 132, font: '300 76px "PingFang SC", sans-serif',
  }) : null;
  const frame = makeLayer(null, 20);
  frame.material.color.set('#a7bedb');
  const photo = makeLayer(heroTexture, 21);

  const vignette = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { opacity: { value: 0 } },
    vertexShader: `
      varying vec2 screenUv;
      void main() { screenUv = uv; gl_Position = vec4(position.xy, 0., 1.); }
    `,
    fragmentShader: `
      varying vec2 screenUv;
      uniform float opacity;
      void main() {
        float edge = smoothstep(.17, .70, length(screenUv - .5));
        gl_FragColor = vec4(0., 0., 0., opacity * (.75 + edge * .04));
      }
    `,
  }));
  vignette.renderOrder = 19;
  vignette.frustumCulled = false;
  camera.add(vignette);

  let viewHeight, viewWidth;
  function place(sprite, x, y, width, height, opacity) {
    sprite.visible = opacity > 0;
    if (!sprite.visible) return;
    sprite.material.opacity = opacity;
    sprite.position.set((x - .5 + camera.projectionMatrix.elements[8] * .5) * viewWidth, (.5 - y) * viewHeight, -2);
    sprite.scale.set(width, height, 1);
  }

  function caption(sprite, x, y, width, opacity, alignLeft = false) {
    const { width: pixels, height } = sprite.material.map.image;
    place(sprite, alignLeft ? x + width / viewWidth / 2 : x, y, width, width * height / pixels, opacity);
  }

  const monthOptions = {
    width: 520, height: 146, font: '300 89px "Avenir Next", "PingFang SC", sans-serif', align: 'left',
  };
  const months = [makeLayer(null), makeLayer(null)];
  const monthTextures = new Map();
  function month(sprite, label, width, y, opacity) {
    if (opacity > 0) {
      if (!monthTextures.has(label)) monthTextures.set(label, makeText(label, monthOptions));
      if (sprite.material.map !== monthTextures.get(label)) {
        sprite.material.map = monthTextures.get(label);
        sprite.material.needsUpdate = true;
      }
    } else {
      sprite.visible = false;
      return;
    }
    caption(sprite, .064, y, width, opacity, true);
  }

  return function update({ titleOpacity, greetingOpacity, reveal, dateOpacity, heroX, heroY, starY = .18, hud }) {
    viewHeight = 4 * Math.tan(MathUtils.degToRad(camera.fov / 2));
    viewWidth = viewHeight * camera.aspect;
    const { width: titlePixels, height: titlePixelHeight } = intro.material.map.image;
    const titleBounds = intro.material.map.userData.inkBounds;
    const availableHeight = Math.max(.02, starY - .035 - .014);
    const titleWidth = Math.min(
      viewWidth * .93,
      viewHeight * .85,
      viewHeight * availableHeight / (titleBounds.bottom - titleBounds.top) * titlePixels / titlePixelHeight,
    );
    const titleHeight = titleWidth / viewHeight * titlePixelHeight / titlePixels;
    const titleY = Math.max(
      .014 + titleHeight * (.5 - titleBounds.top),
      Math.min(.18, starY - .035 - titleHeight * (titleBounds.bottom - .5)),
    );
    caption(intro, .5, titleY, titleWidth, titleOpacity);

    const landscape = camera.aspect > 1;
    const greetingY = landscape ? .865 : .848;
    caption(greeting, .5, greetingY, Math.min(viewWidth * .92, viewHeight * .81), greetingOpacity);
    if (dedication) caption(dedication, .5, greetingY + .057, Math.min(viewWidth * .84, viewHeight * .42), greetingOpacity);

    const hudWidth = Math.min(viewWidth * .46, viewHeight * .37);
    month(months[0], hud.previous, hudWidth, .097 - hud.roll * .053, hud.opacity * (1 - hud.roll));
    month(months[1], hud.current, hudWidth, .097 + (1 - hud.roll) * .053, hud.opacity * hud.roll);

    const width = Math.min(viewWidth * .83, viewHeight * .74 * heroAspect) * reveal;
    const height = width / heroAspect;
    const border = viewHeight * .0018 * reveal;
    vignette.visible = reveal > 0;
    vignette.material.uniforms.opacity.value = reveal;
    place(frame, heroX, heroY, width + border * 2, height + border * 2, reveal);
    place(photo, heroX, heroY, width, height, Math.min(1, reveal * 1.45));
    if (date) caption(date, .5, heroY + height / (2 * viewHeight) + .044, Math.min(viewWidth * .41, viewHeight * .36), dateOpacity);
  };
}
