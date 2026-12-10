import { SRGBColorSpace, TextureLoader } from 'three';
import { assetUrl } from './params.js';

export async function loadPhotos() {
  const response = await fetch(assetUrl('atlas/manifest.json'));
  if (!response.ok || !response.headers.get('content-type')?.includes('json')) {
    throw new Error('找不到照片清单，请先运行 npm run photos。');
  }
  const manifest = await response.json();
  if (manifest.version !== 1 || !manifest.photos?.length || !manifest.atlases?.length) {
    throw new Error('照片清单格式无效，请重新运行 npm run photos。');
  }
  const loader = new TextureLoader();
  const textures = await Promise.all(manifest.atlases.map(async path => {
    const texture = await loader.loadAsync(assetUrl(path));
    texture.colorSpace = SRGBColorSpace;
    texture.userData.perRow = manifest.perRow;
    return texture;
  }));
  return { photos: manifest.photos, textures, manifest };
}
