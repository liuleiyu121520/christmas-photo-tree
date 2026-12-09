import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';

const smooth = value => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

export function screenSprite(camera, order, map = null) {
  const material = new SpriteMaterial({
    map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const sprite = new Sprite(material);
  sprite.renderOrder = order;
  sprite.visible = false;
  camera.add(sprite);
  return {
    material,
    place(x, y, width, height, opacity = 1) {
      const depth = 2;
      const viewHeight = 2 * depth * Math.tan(camera.fov * Math.PI / 360);
      const viewWidth = viewHeight * camera.aspect;
      sprite.visible = opacity > 0;
      material.opacity = opacity;
      sprite.position.set((x - .5) * viewWidth, (.5 - y) * viewHeight, -depth);
      sprite.scale.set(width * viewWidth, height * viewHeight, 1);
    },
  };
}

function canvasSprite(camera, width, height, order) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return { ctx: canvas.getContext('2d'), texture, ...screenSprite(camera, order, texture) };
}

export function createGreeting(camera, { text, name }) {
  const recipient = name.trim();
  const height = recipient ? 275 : 195;
  const { ctx, texture, place } = canvasSprite(camera, 1024, height, 51);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '147px "Great Vibes", "PingFang SC", cursive';
  ctx.fillStyle = '#f5e4c9';
  ctx.shadowColor = '#88b7eb9a';
  ctx.shadowBlur = 15;
  ctx.fillText(text.trim() || 'Merry Christmas', 512, 108, 977);
  if (recipient) {
    ctx.shadowBlur = 4;
    ctx.font = '500 48px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillStyle = '#e1efff';
    ctx.fillText(`To ${recipient}`, 512, 222, 940);
  }
  texture.needsUpdate = true;
  return time => {
    const width = Math.min(.9, .8 / camera.aspect, .112 * 1024 / (height * camera.aspect));
    const blockHeight = width * camera.aspect * height / 1024;
    place(.5, .945 - blockHeight / 2, width, blockHeight, smooth((time - 27.35) / 1.15));
  };
}
