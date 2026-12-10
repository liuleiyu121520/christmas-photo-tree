import { constants } from 'node:fs';
import { copyFile, cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [directory, ...extra] = process.argv.slice(2);
if (!directory || extra.length) {
  throw new Error('用法：node create-project.mjs <新项目目录>');
}

const target = resolve(directory);
const template = new URL('../template/', import.meta.url);
const flattened = new URL('../templates/', import.meta.url);
await mkdir(target);
try {
  const hasTemplate = await stat(template).then(() => true, (error) => {
    if (error.code === 'ENOENT') return false;
    throw error;
  });
  if (hasTemplate) {
    for (const name of await readdir(template)) {
      await cp(join(fileURLToPath(template), name), join(target, name), {
        recursive: true,
        force: false,
        errorOnExist: true,
      });
    }
  } else {
    const entries = await readdir(flattened, { withFileTypes: true });
    if (!entries.length) throw new Error('技能包的模板目录为空。');
    for (const entry of entries) {
      const parts = entry.name.startsWith('file-') ? entry.name.slice(5).split('__') : [];
      if (!entry.isFile() || !parts.length || parts.some((part) =>
        !/^[A-Za-z0-9._-]+$/.test(part) || part === '.' || part === '..' ||
        part.endsWith('.') || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(part))) {
        throw new Error(`技能包中的模板文件名无效：${entry.name}`);
      }
      const destination = join(target, ...parts);
      await mkdir(dirname(destination), { recursive: true });
      await copyFile(join(fileURLToPath(flattened), entry.name), destination, constants.COPYFILE_EXCL);
    }
  }
} catch (error) {
  await rm(target, { recursive: true, force: true });
  throw error;
}
console.log(`已复制项目：${target}`);
