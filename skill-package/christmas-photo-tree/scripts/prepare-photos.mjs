import { constants } from 'node:fs';
import { copyFile, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const [directory, mode, sourceFolder, ...extra] = process.argv.slice(2);
const placeholder = mode === 'placeholder';
const importing = mode === 'import';
if (!directory || extra.length || (!placeholder && !importing) || importing !== Boolean(sourceFolder)) {
  throw new Error('用法：node prepare-photos.mjs <项目目录> placeholder | <项目目录> import <照片目录>');
}

const project = resolve(directory);
const photos = join(project, 'photos');
const isPhoto = (entry) => !entry.name.startsWith('_') && /\.(jpe?g|png|heic)$/i.test(entry.name);
if ((await readdir(photos, { withFileTypes: true })).some(isPhoto)) {
  throw new Error('项目的 photos/ 中已有图片，请从新项目运行。');
}

const created = [];
try {
  if (importing) {
    const source = resolve(sourceFolder);
    const inputs = (await readdir(source, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && isPhoto(entry));
    if (!inputs.length) {
      throw new Error('照片目录顶层没有可导入的 JPEG、PNG 或 HEIC 文件。');
    }
    for (const { name } of inputs) {
      const target = join(photos, name);
      await copyFile(join(source, name), target, constants.COPYFILE_EXCL);
      created.push(target);
      const { atime, mtime } = await stat(join(source, name));
      await utimes(target, atime, mtime);
    }
  } else {
    const require = createRequire(join(project, 'package.json'));
    const sharp = require('sharp');
    const colors = ['#2d526a', '#487b87', '#82abb3', '#a97755', '#753f46', '#397466', '#564468'];
    const images = await Promise.all(colors.map((background) =>
      sharp({ create: { width: 512, height: 512, channels: 3, background } }).jpeg().toBuffer(),
    ));
    for (let index = 0; index < 240; index += 1) {
      const target = join(photos, `placeholder-${String(index + 1).padStart(3, '0')}.jpg`);
      await writeFile(target, images[index % images.length], { flag: 'wx' });
      created.push(target);
      const date = new Date(2026, Math.floor(index / 20), 1 + index % 20, 12);
      await utimes(target, date, date);
    }
  }
} catch (error) {
  for (const path of created) await rm(path, { force: true });
  throw error;
}
console.log(`已${placeholder ? '生成' : '导入'} ${created.length} 张${placeholder ? '纯色占位图' : '照片'}。`);
