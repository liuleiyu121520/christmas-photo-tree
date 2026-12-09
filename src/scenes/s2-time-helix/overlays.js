import {
  CanvasTexture, Color, MathUtils, Mesh, PlaneGeometry, ShaderMaterial, Sprite, SpriteMaterial, SRGBColorSpace,
} from 'three';

function makeText(text, { width = 1024, height = 192, font, color = '#edd5a7', align = 'center' }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  const x = align === 'left' ? 18 : width / 2;
  ctx.lineWidth = Math.max(3, height * .018);
  ctx.strokeStyle = '#180d07a8';
  ctx.shadowColor = '#180e08';
  ctx.shadowBlur = height * .075;
  ctx.strokeText(text, x, height / 2, width - 36);
  ctx.fillStyle = color;
  ctx.fillText(text, x, height / 2, width - 36);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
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
    font: '300 103px "Songti SC", "Noto Serif SC", Georgia, serif', color: '#f3d9a4',
  });
  const greeting = makeCaption('Merry Christmas', {
    height: 258, font: '175px "Great Vibes", cursive', color: '#f7dfa8',
  });
  const dedication = name ? makeCaption(`To ${name}`, {
    height: 128, font: '500 68px "PingFang SC", sans-serif', color: '#f3d9a4',
  }) : null;
  const date = heroDate ? makeCaption(heroDate, {
    width: 700, height: 132, font: '300 76px "PingFang SC", sans-serif',
  }) : null;
  const frame = makeLayer(null, 20);
  frame.material.color.set('#f6ecd8');
  const photo = makeLayer(heroTexture, 21);

  const vignette = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    transparent: true, depthTest: true, depthWrite: false,
    uniforms: { opacity: { value: 0 } },
    vertexShader: `
      varying vec2 screenUv;
      void main() { screenUv = uv; gl_Position = vec4(position.xy, 1., 1.); }
    `,
    fragmentShader: `
      varying vec2 screenUv;
      uniform float opacity;
      void main() {
        float edge = smoothstep(.12, .68, length(screenUv - .5));
        float transmission = mix(.25, .12, edge);
        gl_FragColor = vec4(0., 0., 0., opacity * (1. - transmission));
      }
    `,
  }));
  // Behind the clock star and its sparks, over the sky and the brass floor.
  vignette.renderOrder = -25;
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
    width: 520, height: 146, font: '500 89px "Avenir Next", "PingFang SC", sans-serif', align: 'left',
  };
  // Give the month a local shadow even when a pale calendar page crosses the corner.
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 96;
  const shadowContext = shadowCanvas.getContext('2d');
  shadowContext.scale(2.67, 1);
  const gradient = shadowContext.createRadialGradient(36, 48, 0, 36, 48, 58);
  gradient.addColorStop(0, 'rgba(17,10,10,.93)');
  gradient.addColorStop(.60, 'rgba(17,10,10,.83)');
  gradient.addColorStop(1, 'rgba(17,10,10,0)');
  shadowContext.fillStyle = gradient;
  shadowContext.fillRect(0, 0, 96, 96);
  const monthShadow = makeLayer(new CanvasTexture(shadowCanvas), 21);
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

  let heroBounds;
  function update({ titleOpacity, greetingOpacity, reveal, heroIsolation, dateOpacity, heroX, heroY, hud }) {
    viewHeight = 4 * Math.tan(MathUtils.degToRad(camera.fov / 2));
    viewWidth = viewHeight * camera.aspect;
    caption(intro, .5, .17, Math.min(viewWidth * .82, viewHeight * .72), titleOpacity);

    const landscape = camera.aspect > 1;
    const greetingY = landscape ? .865 : .848;
    caption(greeting, .5, greetingY, Math.min(viewWidth * .92, viewHeight * .81), greetingOpacity);
    if (dedication) caption(dedication, .5, greetingY + .057, Math.min(viewWidth * .84, viewHeight * .42), greetingOpacity);

    const hudWidth = Math.min(viewWidth * .46, viewHeight * .37);
    place(monthShadow, .064 + hudWidth / viewWidth * .44, .097, hudWidth * 1.28, hudWidth * .38, hud.opacity);
    month(months[0], hud.previous, hudWidth, .097 - hud.roll * .053, hud.opacity * (1 - hud.roll));
    month(months[1], hud.current, hudWidth, .097 + (1 - hud.roll) * .053, hud.opacity * hud.roll);

    const width = Math.min(viewWidth * .83, viewHeight * .74 * heroAspect) * reveal;
    const height = width / heroAspect;
    heroBounds = reveal > .05 ? {
      x: heroX, y: heroY, halfWidth: width / (2 * viewWidth), halfHeight: height / (2 * viewHeight),
    } : null;
    const border = viewHeight * .0018 * reveal;
    vignette.visible = heroIsolation > 0;
    vignette.material.uniforms.opacity.value = heroIsolation;
    place(frame, heroX, heroY, width + border * 2, height + border * 2, reveal);
    place(photo, heroX, heroY, width, height, Math.min(1, reveal * 1.45));
    if (date) caption(date, .5, heroY + height / (2 * viewHeight) + .044, Math.min(viewWidth * .41, viewHeight * .36), dateOpacity);
  }

  return { update, hitsHero(x, y) {
    return heroBounds && Math.abs(x - heroBounds.x) <= heroBounds.halfWidth
      && Math.abs(y - heroBounds.y) <= heroBounds.halfHeight;
  } };
}
