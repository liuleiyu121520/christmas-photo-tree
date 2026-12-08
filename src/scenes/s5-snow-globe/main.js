import {
  ACESFilmicToneMapping, Group, MathUtils, Plane, Quaternion, Raycaster, Sphere, Sprite,
  SpriteMaterial, Vector2, Vector3,
} from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { loadMusic, playChime } from '../../engine/audio.js';
import { loadPhotos } from '../../engine/loadPhotos.js';
import { readParams } from '../../engine/params.js';
import { PhotoField } from '../../engine/PhotoField.js';
import { startRecording, stopRecording } from '../../engine/recorder.js';
import { createStage } from '../../engine/stage.js';
import { createSceneTimeline } from '../../engine/timeline.js';
import { createUI } from '../../engine/ui.js';
import { createBackdrop, createGlass, paintedTexture } from './atmosphere.js';
import { createInteraction } from './interaction.js';
import { COUNT, createSnow, FLOOR, HERO_X, HERO_Z, STEP } from './physics.js';
import { createVillage, lightRoom } from './village.js';
import './style.css';

const params = readParams();
const duration = 20;
const shakeStep = Math.round(4 / STEP);
const flat = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);

function createCaption(camera, greeting, customText, wide) {
  const image = paintedTexture(1400, 420, (ctx, width, height) => {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#30140c';
    ctx.shadowColor = '#1e0c08';
    ctx.shadowBlur = 24;
    ctx.lineWidth = 4;
    ctx.font = greeting === 'Merry Christmas'
      ? '194px "Great Vibes", Georgia, cursive'
      : '500 151px Georgia, "PingFang SC", "Noto Sans SC", serif';
    ctx.strokeText(greeting, width / 2, height * (customText ? .39 : .47), width * .92);
    ctx.fillStyle = '#ffe8be';
    ctx.fillText(greeting, width / 2, height * (customText ? .39 : .47), width * .92);

    ctx.shadowBlur = 0;
    const rule = ctx.createLinearGradient(width * .34, 0, width * .66, 0);
    rule.addColorStop(0, '#e5ad6500');
    rule.addColorStop(.5, '#f0c689bc');
    rule.addColorStop(1, '#e5ad6500');
    ctx.fillStyle = rule;
    ctx.fillRect(width * .34, height * .67, width * .32, 3);
    if (customText) {
      ctx.font = '500 62px Georgia, "PingFang SC", "Noto Sans SC", serif';
      ctx.shadowBlur = 15;
      ctx.fillStyle = '#ffdbac';
      ctx.fillText(customText, width / 2, height * .84, width * .83);
    }
  });

  const shadeMap = paintedTexture(512, 512, (ctx, width, height) => {
    const center = width * (wide ? .72 : .50);
    const y = height * (wide ? .53 : .79);
    const glow = ctx.createRadialGradient(center, y, 2, center, y, width * .67);
    glow.addColorStop(0, '#22100be6');
    glow.addColorStop(.29, '#22100baf');
    glow.addColorStop(.60, '#22100b3d');
    glow.addColorStop(1, '#22100b00');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
    if (!wide) {
      const foreground = ctx.createLinearGradient(0, height * .59, 0, height);
      foreground.addColorStop(0, '#210f0900');
      foreground.addColorStop(.6, '#210f0998');
      foreground.addColorStop(1, '#210f09d9');
      ctx.fillStyle = foreground;
      ctx.fillRect(0, height * .59, width, height * .41);
    }
  });
  const makeSprite = (map, order) => {
    const sprite = new Sprite(new SpriteMaterial({
      map, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false,
    }));
    sprite.renderOrder = order;
    camera.add(sprite);
    return sprite;
  };
  const shade = makeSprite(shadeMap, 9);
  const label = makeSprite(image, 10);
  return opacity => {
    shade.visible = label.visible = opacity > .001;
    shade.material.opacity = label.material.opacity = opacity;
    const height = 4 * Math.tan(MathUtils.degToRad(camera.fov / 2));
    const width = height * camera.aspect;
    shade.position.z = -2;
    shade.scale.set(width, height, 1);
    label.position.set(wide ? width * .223 : 0, wide ? -.022 * height : -.294 * height, -2);
    const labelWidth = width * (wide ? .51 : .97);
    label.scale.set(labelWidth, labelWidth * .3, 1);
  };
}

async function run() {
  const stage = createStage({
    ratio: params.ratio, background: '#1a0d08',
    bloom: { strength: .34, threshold: 1.12, radius: .51 },
  });
  const { camera, renderer, scene, viewport, composer } = stage;
  const canvas = renderer.domElement;
  const wide = params.ratio === '16:9';
  const interactive = !params.record && params.t === null;
  const name = params.name.trim();
  viewport.classList.add('snow-globe');
  const loading = document.createElement('p');
  loading.className = 'stage-message';
  loading.setAttribute('role', 'status');
  loading.textContent = '正在装入水晶球…';
  viewport.append(loading);

  const [{ photos, textures }] = await Promise.all([
    loadPhotos(),
    document.fonts.load('152px "Great Vibes"').catch(() => []),
  ]);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.transmissionResolutionScale = 1;
  const antialias = new ShaderPass(FXAAShader);
  const drawingSize = new Vector2();
  composer.insertPass(antialias, composer.passes.length - 1);
  scene.background = createBackdrop(params.seed, wide);
  scene.add(camera);
  camera.near = .035;
  camera.far = 85;
  lightRoom(scene);

  const pivot = new Group();
  const globe = new Group();
  const village = new Group();
  globe.position.y = 3.13;
  pivot.add(globe);
  globe.add(village);
  scene.add(pivot);
  const twinkle = createVillage(village, name ? `To ${name}` : 'Merry Christmas 2026', params.seed);
  const occluders = village.children.filter(mesh => !mesh.material.transparent || mesh.material.alphaTest > 0);
  const glass = createGlass(globe);
  const caption = createCaption(camera, name ? `To ${name}` : 'Merry Christmas', params.text.trim(), wide);

  const hero = photos.find(photo => photo.isHero) ?? photos[photos.length - 1];
  const others = photos.filter(photo => photo !== hero);
  const selection = others.length < COUNT ? others : Array.from(
    { length: COUNT - 1 }, (_, i) => others[Math.round(i * (others.length - 1) / (COUNT - 2))],
  );
  const field = new PhotoField({ photos: [hero, ...selection], textures, count: COUNT, size: .18, border: .01 });
  globe.add(field.mesh);
  field.update(0, camera);
  // Three's refraction pass only includes opaque meshes.
  for (const batch of field.mesh.children) {
    batch.material.transparent = false;
    batch.material.needsUpdate = true;
  }

  const filmSnow = createSnow(params.seed);
  const playSnow = createSnow(params.seed);
  const display = new Float32Array(COUNT * 3);
  const track = { spin: -.115, push: 0, enter: 0, approach: 0, reveal: 0, caption: 0 };
  const timeline = createSceneTimeline({
    duration,
    build(tl) {
      tl.to(track, { spin: .055, duration: 3, ease: 'none' }, 0)
        .to(track, { spin: 0, duration: 1, ease: 'sine.inOut' }, 3)
        .to(track, { push: 1, duration: 8, ease: 'sine.inOut' }, 4)
        .to(track, { enter: 1, duration: 3, ease: 'power2.out' }, 12)
        .to(track, { approach: 1, duration: 3, ease: 'sine.inOut' }, 15)
        .to(track, { reveal: 1, duration: 1.25, ease: 'sine.inOut' }, 18)
        .to(track, { caption: 1, duration: .95, ease: 'sine.out' }, 18.84);
    },
  });
  let capture = false;
  let step = 0;
  let accumulator = 0;
  let idleTime = 0;
  let physical = true;
  let measureFrom;
  let measuredFrames = 0;

  const ray = new Raycaster();
  const normalizedPointer = new Vector2();
  const shell = new Sphere(new Vector3(), 3);
  const snowPlane = new Plane();
  const rayPoint = new Vector3();
  const worldFloor = new Vector3();
  const worldUp = new Vector3();
  const cameraRotation = new Quaternion();
  const globeRotation = new Quaternion();
  const upright = new Quaternion();
  const outside = new Vector3();
  const walk = new Vector3(.10, -.65, 2.86);
  const finish = new Vector3(.86, -1.02, 2.52);
  const target = new Vector3();
  const walkTarget = new Vector3(.12, -.50, -.28);
  const finishTarget = new Vector3(HERO_X + (wide ? .35 : 0), wide ? -1.165 : -1.285, HERO_Z);

  function ring() {
    void playChime().catch(() => {});
  }

  function seekSnow(time) {
    const goal = Math.floor(time / STEP + 1e-7);
    if (step > goal) {
      filmSnow.reset();
      step = 0;
    }
    while (step < goal) {
      filmSnow.step();
      step++;
      if (step === shakeStep) {
        filmSnow.shake();
        if (capture) ring();
      }
    }
    return filmSnow;
  }

  function positionRay(x, y) {
    const rect = canvas.getBoundingClientRect();
    normalizedPointer.set(2 * (x - rect.left) / rect.width - 1, 1 - 2 * (y - rect.top) / rect.height);
    ray.setFromCamera(normalizedPointer, camera);
  }

  function clearPath(x, y) {
    positionRay(x, y);
    if (!ray.ray.intersectPlane(snowPlane, rayPoint)) return false;
    ray.far = rayPoint.distanceTo(ray.ray.origin) - .009;
    const blocked = ray.intersectObjects(occluders, false).length > 0;
    ray.far = Infinity;
    return !blocked;
  }

  const ui = createUI({
    stage, count: COUNT, params, help: '拖甩水晶球，点地上的照片看大图',
    async onRecord() {
      if (capture) return;
      ui.recordButton.disabled = true;
      let recordingStarted = false;
      try {
        const { context, audioNode } = await loadMusic();
        await context.resume();
        capture = true;
        viewport.classList.add('capturing');
        timeline.pause(0, false);
        draw(0);
        composer.render(0);
        startRecording({ canvas, audioNode });
        recordingStarted = true;
        timeline.restart();
      } finally {
        if (!recordingStarted) {
          capture = false;
          viewport.classList.remove('capturing');
          ui.recordButton.disabled = false;
        }
      }
    },
  });

  const interaction = interactive ? createInteraction({
    viewport, canvas, status: ui.status,
    available: () => !capture && !ui.recordButton.disabled,
    hitGlobe(event) {
      positionRay(event.clientX, event.clientY);
      globe.getWorldPosition(shell.center);
      return ray.ray.intersectsSphere(shell);
    },
    onShake(strength, direction) {
      playSnow.shake(strength, direction);
      ring();
    },
    onTap(event) {
      const { clientX, clientY, pointerType } = event;
      globe.localToWorld(worldFloor.set(0, FLOOR, 0));
      worldUp.set(0, 1, 0).transformDirection(globe.matrixWorld);
      snowPlane.setFromNormalAndCoplanarPoint(worldUp, worldFloor);
      if (!clearPath(clientX, clientY)) return;
      let index = field.raycast(clientX, clientY, camera, canvas);
      if (index === null) {
        // Flat photos can project to a few pixels in height.
        let nearest = pointerType === 'touch' ? 15 : 8;
        for (let i = 0; i < COUNT; i++) {
          if (!playSnow.settled[i]) continue;
          const { x, y, visible } = field.projectToScreen(i, camera, canvas);
          const distance = Math.hypot(x - clientX, y - clientY);
          if (visible && distance < nearest && clearPath(x, y)) {
            index = i;
            nearest = distance;
          }
        }
      }
      if (index !== null && playSnow.settled[index]) ui.showPhoto(field.cards[index].photo);
    },
  }) : null;

  timeline.eventCallback('onComplete', () => {
    if (!capture) return;
    requestAnimationFrame(async () => {
      try {
        await stopRecording();
      } catch (error) {
        ui.status.textContent = error.message;
      } finally {
        capture = false;
        viewport.classList.remove('capturing');
        ui.recordButton.disabled = false;
      }
    });
  });

  function draw(dt, now) {
    renderer.getDrawingBufferSize(drawingSize);
    antialias.uniforms.resolution.value.set(1 / drawingSize.x, 1 / drawingSize.y);
    const film = capture || !interactive;
    const time = film ? timeline.time() : (idleTime += dt);
    const shaking = film && time > 3 && time < 4;
    const wave = shaking ? Math.sin((time - 3) * 6 * Math.PI) * Math.sin((time - 3) * Math.PI) : 0;
    const tilt = film ? wave * .139 : interaction.update(dt);
    pivot.rotation.z = tilt;
    pivot.position.y = -3.13 + Math.abs(Math.sin(tilt)) * 2.3;
    globe.rotation.y = film ? track.spin : 0;

    const pushing = film ? track.push : 0;
    const entering = film ? track.enter : 0;
    const approaching = film ? track.approach : 0;
    const reveal = film ? track.reveal : 0;
    const tangent = Math.tan(MathUtils.degToRad(18));
    const distance = Math.max(3.27 / (tangent * camera.aspect), 4.02 / tangent) * (1.075 - .067 * pushing);
    outside.set(.02 + wave * .12, distance * .195, distance);
    camera.position.copy(outside).lerp(walk, entering).lerp(finish, approaching);
    target.set(0, -.18 + wave * .03, 0).lerp(walkTarget, entering).lerp(finishTarget, approaching);
    camera.fov = MathUtils.lerp(MathUtils.lerp(36, wide ? 53 : 88, entering), 44, approaching);
    camera.updateProjectionMatrix();
    camera.lookAt(target);

    let snow;
    if (film) {
      snow = seekSnow(time);
    } else {
      accumulator += dt;
      while (accumulator >= STEP) {
        playSnow.step();
        accumulator -= STEP;
      }
      snow = playSnow;
    }

    display.set(snow.positions);
    globe.getWorldQuaternion(globeRotation).invert();
    camera.getWorldQuaternion(cameraRotation).premultiply(globeRotation);
    upright.copy(flat).slerp(cameraRotation, reveal);
    const heroTurn = -.11 - snow.rotations[0];
    const heroRotation = snow.rotations[0] + reveal * Math.atan2(Math.sin(heroTurn), Math.cos(heroTurn));
    for (let i = 0; i < COUNT; i++) {
      field.setBillboard(!snow.settled[i] && !(i === 0 && reveal > 0), i);
      field.setQuaternion(i, i === 0 ? upright : flat);
      field.setRotation(i, i === 0 ? heroRotation : snow.rotations[i]);
      if (snow.settled[i]) display[i * 3 + 1] += .002 + i * .0001;
    }
    display[1] += reveal * .49;
    field.setScale(0, 1 + reveal * 1.02);
    field.setPositions(display);
    field.update(dt, camera);

    if (params.t === null && physical && now !== undefined && document.visibilityState === 'visible') {
      measuredFrames++;
      if (measuredFrames === 17) measureFrom = now;
      if (measureFrom !== undefined && now - measureFrom >= 1.25) {
        if ((measuredFrames - 17) / (now - measureFrom) < 50) physical = false;
        measuredFrames = 0;
        measureFrom = undefined;
      }
    }
    const shellOpacity = MathUtils.smoothstep(camera.position.length(), 3.08, 3.8);
    glass.update(Math.max(shellOpacity, Number(!entering)), physical);
    twinkle(time);
    caption(film ? track.caption : 0);
  }

  loading.remove();
  stage.onFrame(draw);
  stage.start();
}

run().catch(error => {
  const message = document.querySelector('.stage-message') ?? document.body.appendChild(document.createElement('p'));
  message.textContent = error.message;
  console.error(error);
});
