// Used only by the embedded scene, so standalone shaders stay unchanged.
export function createS0Dissolve({ tree, reflections }) {
  const progress = { value: 0 };
  const prepared = new WeakSet();
  const ornaments = tree.getObjectByName('S0 ornaments');
  const photos = tree.getObjectByName('S0 photo journey');
  const threads = tree.getObjectByName('S0 photo hanging threads');
  const dust = [
    tree.getObjectByName('S0 tree dust'),
    reflections.getObjectByName('S0 tree reflection'),
  ];
  let startedAt;

  function prepareFade(object) {
    if (!object?.material) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material.isShaderMaterial || prepared.has(material)) continue;
      prepared.add(material);
      material.uniforms.sceneDissolve = progress;
      material.fragmentShader = `
        uniform float sceneDissolve;
        ${material.fragmentShader.replace('void main()', 'void drawUndissolved()')}
        void main() {
          drawUndissolved();
          gl_FragColor.a *= 1. - smoothstep(0., 1., sceneDissolve);
        }
      `;
      material.needsUpdate = true;
    }
  }

  function prepareDecorations() {
    ornaments?.traverse(prepareFade);
    photos?.traverse(prepareFade);
    prepareFade(threads);
  }

  for (const object of dust) {
    if (!object) continue;
    const material = object.material;
    material.uniforms.sceneDissolve = progress;
    material.defines.S0_EMBED_DISSOLVE = 1;
    material.needsUpdate = true;
  }
  prepareDecorations();

  return {
    start() {
      startedAt ??= performance.now() / 1000;
      prepareDecorations();
    },
    update(now) {
      if (startedAt === undefined) return;
      progress.value = Math.min(1, Math.max(0, (now - startedAt) / .9));
      prepareDecorations();
    },
  };
}
