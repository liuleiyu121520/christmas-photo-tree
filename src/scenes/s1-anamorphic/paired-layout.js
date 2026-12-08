import { textPoints } from '../../engine/layouts.js';
import { rng } from '../../engine/random.js';

export const photoCount = 900;
export const dustCount = 4000;
export const lightCount = 60;
export const defaultText = 'I ❤︎ U';

const halfHeight = 5;
const halfWidth = 4;
const trunkTop = -3.9;
const trunkHalfWidth = .49;

export function treeRadius(y) {
  return y < trunkTop ? trunkHalfWidth : halfWidth * (halfHeight - y) / (halfHeight - trunkTop);
}

function chooseEdges(count, random) {
  const order = Uint32Array.from({ length: count }, (_, i) => i);
  const edges = new Uint8Array(count);
  const edgeCount = Math.round(.4 * count);
  for (let i = 0; i < edgeCount; i++) {
    const picked = i + Math.floor(random() * (count - i));
    const selected = order[picked];
    order[picked] = order[i];
    edges[selected] = 1;
  }
  return edges;
}

function pairLayer(text, count, seed) {
  const standard = text === defaultText;
  const glyphs = textPoints({
    text: standard ? 'I ❤︎ U' : text,
    font: standard ? '900 160px Georgia, "Times New Roman", serif' : undefined,
    count, width: halfWidth * 2, height: halfHeight * 2, seed, stratify: true,
  });
  const rows = Array.from({ length: count }, (_, i) => ({ x: glyphs[i * 3], y: glyphs[i * 3 + 1] }));
  rows.sort((a, b) => a.y - b.y);
  const spread = Math.max(rows.at(-1).y - rows[0].y, .01);
  const average = (rows.at(-1).y + rows[0].y) / 2;
  const random = rng(seed + 31);
  const edges = chooseEdges(count, random);

  // 在同一高度带内交错分配左右位置，让 45° 投影时树和文字相互叠合。
  const bands = Array.from({ length: 30 }, () => []);
  rows.forEach((point, i) => {
    point.y = Math.max(-4.94, Math.min(4.94, (point.y - average) * 10 / spread));
    const band = Math.min(29, Math.floor((point.y + halfHeight) * 3));
    bands[band].push(i);
  });

  const layout = new Float32Array(count * 3);
  for (const band of bands) {
    band.sort((a, b) => rows[a].x - rows[b].x);
    band.forEach((i, rank) => {
      const { x, y } = rows[i];
      const radius = treeRadius(y);
      const limit = Math.max(0, radius - Math.min(.16, radius * .34));
      const sign = (rank + .5) / band.length < .5 ? 1 : -1;
      const edgeWidth = Math.min(.23, limit);
      const distance = edges[i]
        ? limit - random() * edgeWidth
        : random() * Math.max(0, limit - edgeWidth);
      const side = random() < .18 ? -sign : sign;
      layout.set([distance * side, y, -x], i * 3);
    });
  }

  return { layout, spread };
}

export function buildCoordinates(text, seed) {
  const photos = pairLayer(text, photoCount, seed + 385);
  return {
    layout: photos.layout,
    dust: pairLayer(text, dustCount, seed + 1021).layout,
    lights: pairLayer(text, lightCount, seed + 1847).layout,
    // 共同高度用于配对，侧面镜头恢复字形原本的宽高比例。
    sideHeight: Math.min(1, Math.max(.16, photos.spread / 10)),
  };
}
