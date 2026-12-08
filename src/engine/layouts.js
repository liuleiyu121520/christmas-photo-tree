import { rng } from './random.js';

function positions(count, point) {
  const result = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) result.set(point(i), i * 3);
  return result;
}

export function cone({ count, height = 10, radius = 4, seed = 2026 }) {
  const random = rng(seed);
  return positions(count, () => {
    const taper = Math.cbrt(random());
    const r = radius * taper * Math.sqrt(random());
    const angle = random() * 2 * Math.PI;
    return [r * Math.cos(angle), height * (0.5 - taper), r * Math.sin(angle)];
  });
}

export function helix({ count, height = 10, radius = 4, turns = 6 }) {
  return positions(count, i => {
    const t = i / Math.max(1, count - 1);
    const angle = t * turns * 2 * Math.PI;
    return [radius * Math.cos(angle), height * (t - 0.5), radius * Math.sin(angle)];
  });
}

export function sphereScatter({ count, radius = 9, seed = 2026 }) {
  const random = rng(seed);
  return positions(count, () => {
    const y = random() * 2 - 1;
    const angle = random() * Math.PI * 2;
    const r = radius * Math.cbrt(random());
    const horizontal = r * Math.sqrt(1 - y * y);
    return [horizontal * Math.cos(angle), r * y, horizontal * Math.sin(angle)];
  });
}

export function snowfall({ count, width = 12, height = 16, depth = 12, seed = 2026 }) {
  const random = rng(seed);
  return positions(count, () => [(random() - .5) * width, (random() - .5) * height, (random() - .5) * depth]);
}

export function grid({ cols, rows, cellSize = 1 }) {
  return positions(cols * rows, i => [
    (i % cols - (cols - 1) / 2) * cellSize,
    ((rows - 1) / 2 - Math.floor(i / cols)) * cellSize,
    0,
  ]);
}

function context(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d', { willReadFrequently: true });
}

function sampleMask(ctx, { count, width, height, seed, predicate, fit, stratify, stretch }) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const data = ctx.getImageData(0, 0, w, h).data;
  const rows = [];
  const pixels = [];
  let left = w, right = 0, top = h, bottom = 0;
  for (let y = 0; y < h; y++) {
    const line = [];
    for (let x = 0; x < w; x++) {
      if (!predicate(data, (y * w + x) * 4)) continue;
      line.push(x);
      if (!stratify) pixels.push(y * w + x);
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
    if (line.length) {
      top = Math.min(top, y);
      bottom = y;
      if (stratify) rows.push({ y, line });
    }
  }
  if (top === h) throw new Error('图像或文字没有可采样的像素。');
  if (!fit) [left, right, top, bottom] = [0, w - 1, 0, h - 1];
  const spanX = right - left + 1, spanY = bottom - top + 1;
  const scale = Math.min(width / spanX, height / spanY);
  const scaleX = fit ? scale : width / spanX;
  const scaleY = fit && !stretch ? scale : height / spanY;
  const random = rng(seed);
  return positions(count, i => {
    let x, y;
    if (stratify) {
      const row = rows[Math.floor((i + random()) * rows.length / count)];
      y = row.y;
      x = row.line[Math.floor((i * .61803398875 % 1 + random() * .28) % 1 * row.line.length)];
    } else {
      const pixel = pixels[Math.floor(random() * pixels.length)];
      x = pixel % w;
      y = Math.floor(pixel / w);
    }
    return [(x - (left + right) / 2) * scaleX, ((top + bottom) / 2 - y) * scaleY, 0];
  });
}

export function textPoints({
  text, count, width = 20, height = 10, font = '900 160px Arial, "PingFang SC", "Noto Sans SC", sans-serif',
  seed = 2026, stratify = false, stretch = false,
}) {
  const ctx = context(1024, 384);
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const metrics = ctx.measureText(text);
  const baseline = (384 + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
  ctx.fillText(text, 512, baseline, 1000);
  return sampleMask(ctx, { count, width, height, seed, fit: true, stratify, stretch, predicate: (data, i) => data[i + 3] > 128 });
}

export async function imagePoints({ imageUrl, count, width, height, threshold = .5, seed = 2026 }) {
  const image = new Image();
  image.src = imageUrl;
  await image.decode();
  const shrink = Math.min(1, 768 / Math.max(image.width, image.height));
  const ctx = context(Math.max(1, Math.round(image.width * shrink)), Math.max(1, Math.round(image.height * shrink)));
  ctx.drawImage(image, 0, 0, ctx.canvas.width, ctx.canvas.height);
  const minimum = threshold <= 1 ? threshold * 255 : threshold;
  return sampleMask(ctx, {
    count, width, height, seed,
    predicate: (data, i) => data[i + 3] > 128 && .2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2] >= minimum,
  });
}
