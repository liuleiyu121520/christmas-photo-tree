import { cp, mkdir, rename, rm, writeFile } from 'node:fs/promises';

const models = new URL('../public/models/', import.meta.url);
const wasm = new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url);
const modelUrl = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const temporary = new URL(`hand_landmarker.${process.pid}.tmp`, models);

await mkdir(models, { recursive: true });
try {
  await cp(wasm, new URL('wasm/', models), { recursive: true });
  const response = await fetch(modelUrl);
  if (!response.ok) throw new Error(`模型下载失败（HTTP ${response.status}）`);
  await writeFile(temporary, Buffer.from(await response.arrayBuffer()));
  await rename(temporary, new URL('hand_landmarker.task', models));
  console.info('已准备本地手势模型和 WebAssembly 文件。');
} finally {
  await rm(temporary, { force: true });
}
