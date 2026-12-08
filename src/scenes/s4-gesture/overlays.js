import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';

const mix = (a, b, t) => a + (b - a) * t;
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
    place(.5, .02 + blockHeight / 2, width, blockHeight, smooth((time - 18) / .8));
  };
}

const open = [
  [104, 163], [78, 144], [58, 126], [41, 104], [27, 90],
  [74, 108], [64, 76], [56, 47], [51, 22],
  [98, 101], [94, 65], [91, 34], [89, 11],
  [123, 105], [128, 73], [130, 47], [132, 27],
  [146, 118], [158, 93], [167, 73], [175, 57],
];
const fist = [
  [104, 163], [79, 148], [68, 131], [77, 115], [98, 110],
  [75, 103], [72, 82], [89, 84], [91, 105],
  [99, 97], [100, 74], [116, 78], [116, 100],
  [123, 101], [127, 80], [140, 86], [136, 106],
  [144, 112], [150, 95], [158, 103], [151, 120],
];
const pinch = [
  [104, 163], [81, 148], [61, 132], [50, 111], [54, 86],
  [76, 109], [61, 75], [47, 70], [54, 86],
  [101, 103], [97, 69], [98, 43], [100, 25],
  [124, 108], [130, 79], [137, 60], [145, 45],
  [145, 121], [155, 103], [165, 90], [174, 79],
];
const bones = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12],
  [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [17, 0]];

export function createSimulatedHand(camera, viewport) {
  const { ctx, texture, place } = canvasSprite(camera, 360, 216, 52);
  let lastTime = -1;
  return (time, visible, yaw) => {
    if (visible && time !== lastTime) {
      lastTime = time;
      let from = open, to = fist, amount = smooth((time - 3) / .32);
      if (time >= 9 && time < 12) {
        from = fist; to = pinch; amount = smooth((time - 9) / .38);
      } else if (time >= 12 && time < 13) {
        from = pinch; to = fist; amount = smooth((time - 12) / .35);
      } else if (time >= 13 && time < 15) {
        from = fist; to = open; amount = smooth((time - 13) / .28);
      } else if (time >= 15) {
        amount = smooth((time - 15) / .32);
      }

      ctx.clearRect(0, 0, 360, 216);
      ctx.beginPath();
      ctx.roundRect(2, 2, 356, 212, 18);
      ctx.fillStyle = '#071429f2';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#608eb2';
      ctx.stroke();
      ctx.fillStyle = '#85c9ed';
      ctx.beginPath();
      ctx.arc(24, 24, 4, 0, 2 * Math.PI);
      ctx.fill();

      const offset = yaw * 64;
      const sway = Math.sin(time * 2.8) * .8;
      const points = from.map(([x, y], i) => [
        64 + mix(x, to[i][0], amount) * 1.13 + offset + (y - 150) * sway * .09,
        19 + mix(y, to[i][1], amount) * 1.08,
      ]);
      ctx.strokeStyle = '#9bdff5';
      ctx.shadowColor = '#32baf3';
      ctx.shadowBlur = 9;
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const bone of bones) {
        ctx.beginPath();
        bone.forEach((i, joint) => ctx[joint ? 'lineTo' : 'moveTo'](...points[i]));
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#d4f3ff';
      for (const [x, y] of points) {
        ctx.beginPath();
        ctx.arc(x, y, 3.3, 0, Math.PI * 2);
        ctx.fill();
      }
      texture.needsUpdate = true;
    }
    const width = Math.min(.30, 140 / Math.max(1, viewport.clientWidth));
    const height = width * camera.aspect * .6;
    place(.973 - width / 2, .972 - height / 2, width, height, Number(visible));
  };
}
