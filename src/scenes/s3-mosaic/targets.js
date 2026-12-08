import { assetUrl } from '../../engine/params.js';
import { rng } from '../../engine/random.js';

function loadTarget(path) {
  return new Promise(resolve => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = assetUrl(path);
  });
}

function drawCover(ctx, image, width, height) {
  const scale = Math.max(width / image.width, height / image.height);
  const scaledWidth = image.width * scale;
  const scaledHeight = image.height * scale;
  ctx.drawImage(image, (width - scaledWidth) / 2, (height - scaledHeight) / 2, scaledWidth, scaledHeight);
}

function starPath(ctx, x, y, radius) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + i * Math.PI / 5;
    const length = radius * (i % 2 ? .43 : 1);
    const pointX = x + Math.cos(angle) * length;
    const pointY = y + Math.sin(angle) * length;
    if (i === 0) ctx.moveTo(pointX, pointY);
    else ctx.lineTo(pointX, pointY);
  }
  ctx.closePath();
  ctx.fill();
}

function drawTree(ctx, width, height, seed) {
  const random = rng(seed);
  const center = width / 2;
  const treeWidth = Math.min(width * .88, height * .82);
  const background = ctx.createLinearGradient(0, 0, 0, height);
  background.addColorStop(0, '#020917');
  background.addColorStop(.65, '#06152a');
  background.addColorStop(1, '#102239');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  const halo = ctx.createRadialGradient(center, height * .48, 0, center, height * .48, height * .51);
  halo.addColorStop(0, 'rgba(35, 105, 110, .20)');
  halo.addColorStop(1, 'rgba(4, 13, 30, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, width, height);

  for (let i = 0; i < 76; i++) {
    const x = random() * width;
    const y = random() * height * .82;
    const radius = (.0007 + random() * .0015) * height;
    ctx.fillStyle = `rgba(204, 229, 255, ${.32 + random() * .48})`;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#513b31';
  ctx.fillRect(center - treeWidth * .055, height * .76, treeWidth * .11, height * .105);
  const tiers = [
    { top: .14, bottom: .46, half: .30 },
    { top: .29, bottom: .64, half: .40 },
    { top: .45, bottom: .82, half: .50 },
  ];
  for (const tier of tiers) {
    const fill = ctx.createLinearGradient(center, height * tier.top, center + treeWidth * tier.half * .28, height * tier.bottom);
    fill.addColorStop(0, '#2f9e5a');
    fill.addColorStop(.48, '#2c9655');
    fill.addColorStop(1, '#14532d');
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(center, height * tier.top);
    ctx.lineTo(center - treeWidth * tier.half, height * tier.bottom);
    ctx.lineTo(center + treeWidth * tier.half, height * tier.bottom);
    ctx.closePath();
    ctx.fill();
  }

  const ornamentsPerRow = [3, 3, 4, 5, 5, 6, 7, 7];
  ornamentsPerRow.forEach((count, row) => {
    const y = .24 + row * .075;
    const half = Math.max(...tiers.map(tier => {
      if (y < tier.top || y > tier.bottom) return 0;
      return treeWidth * tier.half * (y - tier.top) / (tier.bottom - tier.top);
    }));
    for (let col = 0; col < count; col++) {
      const position = (col + .5 + (random() - .5) * .12) / count * 2 - 1;
      const x = center + position * half * .88;
      ctx.fillStyle = (row + col) % 2 ? '#ffcf6b' : '#ff3b4a';
      ctx.beginPath();
      ctx.arc(x, (y + (random() - .5) * .008) * height, height * (.0095 + random() * .001), 0, Math.PI * 2);
      ctx.fill();
    }
  });

  ctx.fillStyle = '#f9df9b';
  starPath(ctx, center, height * .13, height * .026);
  ctx.fillStyle = '#d9e7ed';
  ctx.beginPath();
  ctx.moveTo(0, height * .90);
  ctx.quadraticCurveTo(width * .26, height * .865, center, height * .90);
  ctx.quadraticCurveTo(width * .76, height * .865, width, height * .90);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();
  return { x: .5, y: .13 };
}

function drawText(ctx, width, height, text) {
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(width / 2, height / 2);
  const background = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.15);
  background.addColorStop(0, '#a12536');
  background.addColorStop(.63, '#641629');
  background.addColorStop(1, '#35091b');
  ctx.fillStyle = background;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();

  const lettering = document.createElement('canvas');
  lettering.width = width;
  lettering.height = height;
  const textContext = lettering.getContext('2d');
  textContext.textAlign = 'center';
  textContext.textBaseline = 'middle';
  const font = size => `900 ${size}px "PingFang SC", "Noto Sans SC", sans-serif`;
  const label = text.trim() || '2027';
  const maxSize = height * .63;
  textContext.font = font(maxSize);
  const widthRatio = width * .85 / Math.max(1, textContext.measureText(label).width);
  textContext.font = font(Math.min(maxSize, maxSize * widthRatio));
  textContext.fillStyle = '#fff1c9';
  textContext.fillText(label, width / 2, height / 2, width * .85);
  ctx.drawImage(lettering, 0, 0);
  return lettering;
}

function assignPhotos({ colors, cols, rows, indices, photoColors, filled }) {
  const marks = new Int32Array(photoColors.length);
  const nearest = new Uint8Array(photoColors.length);
  let hasRepeats = false;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cell = row * cols + col;
      const mark = cell + 1;
      const offset = cell * 3;
      const r = colors[offset];
      const g = colors[offset + 1];
      const b = colors[offset + 2];

      for (let dy = -3; dy <= (filled ? 3 : 0); dy++) {
        const neighborRow = row + dy;
        if (neighborRow < 0 || neighborRow >= rows) continue;
        for (let dx = -3; dx <= 3; dx++) {
          const neighborCol = col + dx;
          if (neighborCol < 0 || neighborCol >= cols || (dy === 0 && (filled ? dx === 0 : dx >= 0))) continue;
          const photo = indices[neighborRow * cols + neighborCol];
          const distance = Math.max(Math.abs(dx), Math.abs(dy));
          if (marks[photo] !== mark) {
            marks[photo] = mark;
            nearest[photo] = distance;
          } else {
            nearest[photo] = Math.min(nearest[photo], distance);
          }
        }
      }

      let best = -1;
      let bestDistance = Infinity;
      let fallback = -1;
      let fallbackGap = -1;
      let fallbackDistance = Infinity;
      for (let i = 0; i < photoColors.length; i++) {
        const color = photoColors[i];
        const dr = r - color[0];
        const dg = g - color[1];
        const db = b - color[2];
        const distance = dr * dr + dg * dg + db * db;
        if (marks[i] !== mark) {
          if (distance < bestDistance) {
            best = i;
            bestDistance = distance;
          }
        } else if (nearest[i] > fallbackGap || (nearest[i] === fallbackGap && distance < fallbackDistance)) {
          fallback = i;
          fallbackGap = nearest[i];
          fallbackDistance = distance;
        }
      }
      indices[cell] = best < 0 ? fallback : best;
      hasRepeats ||= best < 0;
    }
  }
  return hasRepeats;
}

function matchColors(imageData, cols, rows, photos) {
  const count = cols * rows;
  const indices = new Uint16Array(count);
  const colors = new Uint8Array(count * 3);
  const photoColors = photos.map(photo => photo.avgColor);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = imageData[i * 4];
    colors[i * 3 + 1] = imageData[i * 4 + 1];
    colors[i * 3 + 2] = imageData[i * 4 + 2];
  }
  const needsRepair = assignPhotos({ colors, cols, rows, indices, photoColors, filled: false });
  if (needsRepair && photos.length >= 16) {
    // 先铺满一个无重复的 4×4 循环，再从全部邻格未用的照片里选色。
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) indices[row * cols + col] = (row % 4) * 4 + col % 4;
    }
    assignPhotos({ colors, cols, rows, indices, photoColors, filled: true });
  }
  return { indices, colors };
}

export async function buildMosaics({ cols, rows, photos, text = '', seed = 2026 }) {
  const [target, target2] = await Promise.all([
    loadTarget('scenes/s3/target.jpg'),
    loadTarget('scenes/s3/target2.jpg'),
  ]);
  const canvas = document.createElement('canvas');
  canvas.height = 1080;
  canvas.width = Math.round(canvas.height * (cols > rows ? 16 / 9 : 9 / 16));
  const ctx = canvas.getContext('2d');
  let star = null;
  if (target) drawCover(ctx, target, canvas.width, canvas.height);
  else star = drawTree(ctx, canvas.width, canvas.height, seed);

  const sample = document.createElement('canvas');
  sample.width = cols;
  sample.height = rows;
  const sampleContext = sample.getContext('2d', { willReadFrequently: true });
  sampleContext.drawImage(canvas, 0, 0, cols, rows);
  const first = matchColors(sampleContext.getImageData(0, 0, cols, rows).data, cols, rows, photos);

  const lettering = target2 ? null : drawText(ctx, canvas.width, canvas.height, text);
  if (target2) drawCover(ctx, target2, canvas.width, canvas.height);
  sampleContext.drawImage(canvas, 0, 0, cols, rows);
  const second = matchColors(sampleContext.getImageData(0, 0, cols, rows).data, cols, rows, photos);
  second.textMask = null;
  if (lettering) {
    sampleContext.clearRect(0, 0, cols, rows);
    sampleContext.drawImage(lettering, 0, 0, cols, rows);
    const pixels = sampleContext.getImageData(0, 0, cols, rows).data;
    second.textMask = Uint8Array.from({ length: cols * rows }, (_, i) => pixels[i * 4 + 3]);
  }
  return { first, second, star };
}
