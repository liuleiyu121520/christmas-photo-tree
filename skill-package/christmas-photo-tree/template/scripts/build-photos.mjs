import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import exifr from 'exifr';
import sharp from 'sharp';
import { rng } from '../src/engine/random.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = join(root, 'photos');
const output = join(root, 'public');
const work = join(root, '.photos-build');
const cell = 256;
const perRow = 16;
const atlasSize = cell * perRow;
const pageSize = perRow ** 2;

const palette = ['#264472', '#6a849e', '#a7b6c7', '#ae7855', '#783545', '#255650', '#342f52'];
function demoImage(id) {
  const random = rng(2026 + id);
  const pick = () => palette[Math.floor(random() * palette.length)];
  const date = new Date(Date.UTC(2026, 0, 1 + Math.round(id * 364 / 239)));
  const number = String(id + 1).padStart(3, '0');
  const spots = Array.from({ length: 8 }, () =>
    `<circle cx="${random() * 512}" cy="${random() * 512}" r="${12 + random() * 90}" fill="#fff1df" opacity="${0.08 + random() * 0.2}"/>`
  ).join('');
  return {
    date,
    name: `demo-${number}.jpg`,
    input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
      <defs><linearGradient id="light" x2="1" y2="1" gradientUnits="objectBoundingBox">
        <stop stop-color="${pick()}"/><stop offset=".53" stop-color="${pick()}"/><stop offset="1" stop-color="${pick()}"/>
      </linearGradient><filter id="blur"><feGaussianBlur stdDeviation="10"/></filter></defs>
      <rect width="512" height="512" fill="url(#light)"/>
      <g filter="url(#blur)">${spots}</g>
      <g text-anchor="middle" fill="#f2f5fa" font-family="sans-serif">
        <text x="256" y="284" font-size="139" font-weight="700">${number}</text>
        <text x="256" y="339" font-size="28" letter-spacing="5">${date.toISOString().slice(0, 10)}</text>
      </g></svg>`),
  };
}

async function readSources() {
  const entries = await readdir(source, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith('_') || !/\.(jpe?g|png|heic)$/i.test(entry.name)) continue;
    const input = join(source, entry.name);
    const [exif, file] = await Promise.all([
      readFile(input).then(bytes => exifr.parse(bytes, ['DateTimeOriginal'])).catch(() => null),
      stat(input),
    ]);
    const date = exif?.DateTimeOriginal;
    results.push({
      input, name: entry.name,
      date: date instanceof Date && Number.isFinite(+date) ? date : file.mtime,
    });
  }
  return results.sort((a, b) => a.date - b.date || a.name.localeCompare(b.name, 'en'));
}

async function build(sources, manifest) {
  let tiles = [];
  async function flush() {
    const name = `atlas-${manifest.atlases.length}.jpg`;
    await sharp({ create: { width: atlasSize, height: atlasSize, channels: 3, background: '#10182e' } })
      .composite(tiles).jpeg({ quality: 85 }).toFile(join(work, 'atlas', name));
    manifest.atlases.push(`atlas/${name}`);
    tiles = [];
  }

  for (const { input, name, date } of sources) {
    const id = manifest.photos.length;
    const col = id % perRow;
    const row = Math.floor(id / perRow) % perRow;
    const photo = sharp(input).rotate().flatten({ background: '#10182e' }).toColourspace('srgb');
    const medium = `photos-medium/${id}.jpg`;
    let size, tile, avgColor;
    try {
      size = await photo.clone().resize(1024, 1024, { fit: 'inside' }).jpeg({ quality: 88 }).toFile(join(work, medium));
      tile = await photo.resize(cell, cell, { fit: 'cover', position: 'centre' }).png().toBuffer();
      const { channels } = await sharp(tile).stats();
      avgColor = channels.slice(0, 3).map(channel => Math.round(channel.mean));
    } catch (error) {
      if (!/\.heic$/i.test(name)) throw error;
      await rm(join(work, medium), { force: true });
      console.warn(`警告：无法处理 HEIC 照片 ${name}，已跳过（${error.message}）。`);
      continue;
    }
    tiles.push({ input: tile, left: col * cell, top: row * cell });
    manifest.photos.push({
      id, atlas: manifest.atlases.length, col, row, date: date.toISOString(),
      avgColor, aspect: Number((size.width / size.height).toFixed(3)), medium, name, isHero: false,
    });
    if (tiles.length === pageSize) await flush();
  }
  if (tiles.length) await flush();
}

async function publish() {
  const backups = [];
  const installed = [];
  try {
    for (const name of ['photos-medium', 'atlas']) {
      const target = join(output, name);
      const backup = join(work, `old-${name}`);
      try {
        await rename(target, backup);
        backups.push([backup, target]);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      await rename(join(work, name), target);
      installed.push(target);
    }
  } catch (error) {
    for (const target of installed.reverse()) await rm(target, { recursive: true, force: true });
    for (const [backup, target] of backups.reverse()) await rename(backup, target);
    throw error;
  }
}

await mkdir(work);
try {
  await mkdir(join(work, 'atlas'));
  await mkdir(join(work, 'photos-medium'));
  const manifest = { version: 1, cell, atlasSize, perRow, atlases: [], photos: [] };
  await build(await readSources(), manifest);
  if (!manifest.photos.length) {
    await build(Array.from({ length: 240 }, (_, id) => demoImage(id)), manifest);
    console.info('没有找到照片，已生成 240 张演示照片。把你的照片放进 photos/ 再运行一次。');
  }
  const hero = manifest.photos.find(photo => /star|hero/i.test(photo.name)) ?? manifest.photos.at(-1);
  hero.isHero = true;
  await writeFile(join(work, 'atlas', 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  await publish();
  console.info(`处理完成：共 ${manifest.photos.length} 张照片，${manifest.atlases.length} 张拼图大图。`);
} finally {
  await rm(work, { recursive: true, force: true });
}
