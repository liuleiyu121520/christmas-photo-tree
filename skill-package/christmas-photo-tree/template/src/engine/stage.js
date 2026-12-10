import { Color, PerspectiveCamera, Scene, Vector2, WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { readParams } from './params.js';
import './stage.css';

export function createStage({
  ratio = readParams().ratio, background = '#05070f',
  bloom: { strength = 1, radius = .57, threshold = .8 } = {},
} = {}) {
  const params = readParams();
  const dimensions = typeof ratio === 'string' ? ratio.split(':').map(Number) : [ratio, 1];
  const aspect = dimensions[0] / dimensions[1];
  const viewport = document.createElement('main');
  viewport.className = 'stage';
  viewport.classList.toggle('stage-fixed-ratio', params.record);
  viewport.style.setProperty('--ratio', aspect);
  document.body.classList.add('scene-page');
  document.body.append(viewport);

  const scene = new Scene();
  scene.background = new Color(background);
  const camera = new PerspectiveCamera(40, aspect, .1, 300);
  camera.position.set(0, 2, 24);
  const renderer = new WebGLRenderer({
    powerPreference: 'high-performance', antialias: false,
  });
  renderer.domElement.setAttribute('aria-label', '圣诞特效画面');
  viewport.append(renderer.domElement);

  const composer = new EffectComposer(renderer);
  const bloomPass = new UnrealBloomPass(new Vector2(1, 1), strength, radius, threshold);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  const resize = () => {
    const width = Math.max(1, viewport.clientWidth), height = Math.max(1, viewport.clientHeight);
    const scale = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(1_300_000 / (width * height)));
    renderer.setPixelRatio(scale);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(scale);
    composer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(viewport);
  resize();

  const callbacks = new Set();
  let last;
  let first = true;
  function frame(now) {
    const dt = last === undefined ? 0 : Math.min((now - last) / 1000, .1);
    last = now;
    for (const callback of callbacks) callback(dt, now / 1000);
    composer.render(dt);
    if (first) {
      first = false;
      window.__ready = true;
      if (params.t !== null) window.__seeked = true;
    }
  }
  return {
    renderer, scene, camera, composer, bloomPass, viewport,
    onFrame(callback) {
      callbacks.add(callback);
      return () => callbacks.delete(callback);
    },
    start() {
      renderer.setAnimationLoop(frame);
    },
    stop() {
      renderer.setAnimationLoop(null);
      last = undefined;
    },
    dispose() {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      for (const pass of composer.passes) pass.dispose();
      composer.dispose();
      renderer.dispose();
      viewport.remove();
    },
  };
}
