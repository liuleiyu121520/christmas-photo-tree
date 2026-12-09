import { Color } from 'three';

const originalLighting = 'diffuseColor.rgb *= mix(photo, vPaint.rgb, vPaint.a);';

export function prepareCardLighting(field) {
  const uniforms = {
    s2Closeup: { value: 0 },
    s2ExposureLimit: { value: .78 },
    s2FrameColor: { value: new Color('#f6ecd8') },
    s2Defocus: { value: 0 },
  };
  field.update(0);
  for (const { material } of field.mesh.children) {
    const prepareBatch = material.onBeforeCompile;
    material.onBeforeCompile = function (shader, renderer) {
      prepareBatch.call(this, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      // 沿用引擎的图集取样、实例透明度和全景配色。
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
        #include <common>
        uniform float s2Closeup, s2ExposureLimit, s2Defocus;
        uniform vec3 s2FrameColor;
      `).replace(originalLighting, `
        bool isFrame = any(notEqual(imageUv, clamp(imageUv, 0.0, 1.0)));
        vec3 cardColor = isFrame
          ? s2FrameColor
          : mix(photo / 0.72, vPaint.rgb, vPaint.a);
        if (s2Closeup > 0.0) {
          vec3 closeup = isFrame
            ? s2FrameColor
            : (photo / 0.72) * mix(0.85, 1.0, vPaint.a);
          cardColor = mix(cardColor, closeup, s2Closeup);
          float peak = max(max(cardColor.r, cardColor.g), cardColor.b);
          cardColor *= min(1.0, s2ExposureLimit / max(peak, 0.001));
        }
        if (s2Defocus > 0.0 && !isFrame) {
          vec3 soft = texture(map, atlasUv, 2.2).rgb * 0.72;
          cardColor = mix(cardColor, soft, s2Defocus);
        }
        diffuseColor.rgb *= cardColor;
      `);
    };
  }
  return (closeup, threshold, defocus) => {
    uniforms.s2Closeup.value = closeup;
    uniforms.s2ExposureLimit.value = threshold - .015;
    uniforms.s2Defocus.value = defocus;
  };
}
