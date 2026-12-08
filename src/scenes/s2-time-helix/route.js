import { Curve, Vector3 } from 'three';

export const treeHeight = 8.8;
export const treeRadius = 3.15;
export const treeBottom = -4.4;

export class RibbonCurve extends Curve {
  getPoint(s, target = new Vector3()) {
    const angle = Math.PI * 2 * 6 * s;
    const radius = treeRadius * 1.15 * (1 - s);
    return target.set(
      Math.sin(angle) * radius,
      treeBottom + treeHeight * s,
      Math.cos(angle) * radius,
    );
  }
}

export function monthLabel(photo) {
  const date = new Date(photo.date ?? NaN);
  if (!Number.isFinite(date.getTime())) return '日期未知';
  return `${date.getUTCFullYear()} · ${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function fillEvenly(candidates, selected, limit) {
  while (selected.size < limit) {
    const ordered = [...selected].sort((a, b) => a - b);
    let cursor = 0;
    let bestIndex = -1;
    let bestDistance = -1;
    for (const index of candidates) {
      if (selected.has(index)) continue;
      while (cursor < ordered.length - 1 && ordered[cursor + 1] < index) cursor++;
      const distance = Math.min(
        Math.abs(index - ordered[cursor]),
        Math.abs((ordered[cursor + 1] ?? Infinity) - index),
      );
      if (distance > bestDistance) {
        bestIndex = index;
        bestDistance = distance;
      }
    }
    if (bestIndex < 0) break;
    selected.add(bestIndex);
  }
}

export function samplePhotos(photos) {
  const sorted = photos.map((photo, index) => {
    const date = new Date(photo.date ?? NaN);
    const timestamp = date.getTime();
    return { photo, index, date, timestamp: Number.isFinite(timestamp) ? timestamp : Infinity };
  }).sort((a, b) => a.timestamp - b.timestamp || a.index - b.index);

  if (sorted.length <= 120) return sorted.map(entry => entry.photo);

  const selected = new Set([0, sorted.length - 1]);
  const calendarMonths = new Set();
  const yearMonths = new Set();
  const monthStarts = [];
  sorted.forEach(({ date, timestamp }, index) => {
    if (!Number.isFinite(timestamp)) return;
    const month = date.getUTCMonth();
    const yearMonth = `${date.getUTCFullYear()}-${month}`;
    if (!calendarMonths.has(month)) {
      calendarMonths.add(month);
      selected.add(index);
    }
    if (!yearMonths.has(yearMonth)) {
      yearMonths.add(yearMonth);
      monthStarts.push(index);
    }
  });

  fillEvenly(monthStarts, selected, 120);
  const remaining = 120 - selected.size;
  const candidates = sorted.map((_, index) => index).filter(index => !selected.has(index));
  for (let i = 0; i < remaining; i++) {
    selected.add(candidates[Math.floor((i + .5) * candidates.length / remaining)]);
  }
  return [...selected].sort((a, b) => a - b).map(index => sorted[index].photo);
}
