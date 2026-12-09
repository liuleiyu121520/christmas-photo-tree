import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, Quaternion, ShaderMaterial, Vector3,
} from 'three';
import { PhotoField } from '../../engine/PhotoField.js';
import { rng } from '../../engine/random.js';
import { ease, tau, treeHeight, treeRadius } from './camera.js';

const levels = 10;
const branchEnds = [31, 61, 90, 117, 142, 166, 188, 208, 227, 240];
const edgeRatio = .75;
const photoSize = .28;
const liftTime = .25;
const silver = new Color(188 / 255, 212 / 255, 1);
const rose = new Color(1, 154 / 255, 176 / 255);

function photoToDust(canvas, textures) {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  return textures.map(({ image, userData }) => {
    canvas.width = image.width;
    canvas.height = image.height;
    context.drawImage(image, 0, 0);
    return {
      width: canvas.width,
      tile: canvas.width / userData.perRow,
      data: context.getImageData(0, 0, canvas.width, canvas.height).data,
    };
  });
}

export function createDustTree(scene, tree, reflections, { photos, textures, seed, compact }) {
  const random = rng(seed + 772);
  const cards = new PhotoField({ photos, textures, count: photos.length, size: photoSize });
  cards.mesh.renderOrder = -3;
  scene.add(cards.mesh);
  const atlas = photoToDust(document.createElement('canvas'), textures);
  const side = compact ? Math.min(256, Math.max(1, Math.round(25000 / photos.length))) :
    Math.min(256, Math.max(1, Math.round(61440 / photos.length)));
  const count = photos.length * side;
  const origins = new Float32Array(count * 3);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const seedData = new Float32Array(count * 4);
  const timing = new Float32Array(count * 3);
  const pixels = new Float32Array(count * 2);
  const layout = new Float32Array(photos.length * 3);
  const sampled = new Color();
  const records = photos.map((photo, index) => {
    const layer = branchEnds.findIndex(end => index * 240 / photos.length < end);
    const angle = layer * 2.399963 + (random() - .5) * 2.45;
    const distance = Math.sqrt(9 + 40 * random());
    const x = Math.sin(angle) * distance;
    const z = Math.cos(angle) * distance;
    const twist = (random() - .5) * 1.19;
    const delay = random() * .15;
    const height = .31 + random() * .19;
    layout.set([x, .029, z], index * 3);
    const { data, tile, width } = atlas[photo.atlas];
    for (let sample = 0; sample < side; sample++) {
      const p = index * side + sample;
      const cell = Math.floor((sample + .5) * 256 / side);
      const u = ((cell % 16) + .5) / 16;
      const v = ((cell >> 4) + .5) / 16;
      const offset = (Math.floor((photo.row + v) * tile) * width + Math.floor((photo.col + u) * tile)) * 4;
      sampled.setRGB(data[offset] / 255, data[offset + 1] / 255, data[offset + 2] / 255);
      if (random() < .03) sampled.lerp(rose, .80);
      else sampled.lerp(silver, .70);
      sampled.convertSRGBToLinear().toArray(colors, p * 3);

      const phase = random() * tau;
      const outer = random() < edgeRatio;
      const radial = outer ? .67 + .33 * Math.pow(random(), .78) : .67 * Math.sqrt(random());
      const y = .38 + layer * .730;
      const tip = treeRadius * Math.pow(1 - y / treeHeight, .91) * (.98 + .055 * Math.sin(phase * 7 + layer * 2.3) + .055 * Math.sin(phase * 13 - layer * 3.7));
      const flake = 1 - radial;
      const droop = flake * (.49 + .38 * flake);
      const hem = radial * radial * (.12 * Math.sin(phase * 5 + layer * .8) + .17 * Math.sin(phase * 2 - layer * 1.43));
      const thickness = (random() + random() + random() - 1.5) * (.28 + flake * .245) * (1 - layer * .036);
      const loft = random() < .11 ? (random() - .5) * .64 : 0;
      positions.set([Math.sin(phase) * tip * radial, y + droop + hem + thickness + loft, Math.cos(phase) * tip * radial], p * 3);
      origins.set([x, height, z], p * 3);
      pixels.set([(u - .5) * photoSize, (.5 - v) * photoSize], p * 2);
      timing.set([layer / (levels - 1), delay + random() * .055, .62 + random() * .35], p * 3);
      // The larger glints and the branch tips carry the light while the interior keeps its contrast.
      const glint = random() < .05 ? 1 : 0;
      const tuft = .5 + .5 * Math.cos(phase * 9 + layer * 1.8 + radial * 5);
      const nerves = .5 + .5 * Math.cos(phase * 24 - layer * 3.5 - radial * 19);
      const hemLight = Math.pow(radial, 3.8) * (outer ? 1 : .24);
      const energy = .10 + hemLight * (.42 + .36 * tuft ** 2 + .24 * nerves ** 3);
      seedData.set([random(), random(), glint, energy], p * 4);
    }
    return { layer, twist, delay, height };
  });

  cards.setPositions(layout);
  cards.update(0);
  for (const batch of cards.batches.values()) {
    const base = batch.material.onBeforeCompile;
    batch.material.onBeforeCompile = shader => {
      base(shader);
      shader.fragmentShader = shader.fragmentShader.replace(
        'diffuseColor.rgb *= mix(photo, vPaint.rgb, vPaint.a);',
        'diffuseColor.rgb *= mix(vec3(dot(photo, vec3(.2126,.7152,.0722))), photo, .60) * vec3(.58,.69,.84);',
      );
    };
    batch.renderOrder = -3;
  }

  const geometry = new BufferGeometry();
  for (const [name, array, size] of [
    ['position', positions, 3], ['photoColor', colors, 3], ['origin', origins, 3],
    ['grain', seedData, 4], ['timing', timing, 3], ['pixel', pixels, 2],
  ]) geometry.setAttribute(name, new BufferAttribute(array, size));

  const common = {
    instant: { value: 0 },
    landing: { value: 7.6 },
    resolutionHeight: { value: 1080 },
  };
  function make(group, reflected) {
    const material = new ShaderMaterial({
      uniforms: { ...common, mirror: { value: reflected ? 1 : 0 } },
      transparent: true, blending: AdditiveBlending, depthWrite: false,
      vertexShader: `
        attribute vec3 photoColor, origin, timing;
        attribute vec4 grain;
        attribute vec2 pixel;
        uniform float instant, landing, resolutionHeight, mirror;
        varying vec3 ink;
        varying float opacity, isMirror;
        void main() {
          float launch = 2.12 + (landing - 2.12 - 1.34) * timing.x + timing.y + ${liftTime};
          float raw = (instant - launch) / timing.z;
          if (raw < 0.) {
            gl_Position = vec4(2., 2., 2., 1.);
            gl_PointSize = 1.;
            return;
          }
          float arrival = clamp(raw, 0., 1.);
          float travel = smoothstep(0., 1., arrival);
          vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 start = origin + right * pixel.x + up * pixel.y;
          vec3 end = (modelMatrix * vec4(position,1.)).xyz;
          float arc = sin(travel * 3.14159265);
          vec3 side = normalize(vec3(start.z, .001, -start.x));
          vec3 p = mix(start, end, travel);
          p += arc * (side * (.75 + grain.x * 1.25) + vec3(0., .38 + grain.y * .84, 0.));
          p += vec3(sin(grain.x*57. + instant*1.35), cos(grain.y*48. + instant*1.42), sin(grain.y*76. - instant*1.13))
            * mix(.16 * arc, .012, travel);
          float sparkle = pow(.5+.5*sin(instant*(1.9+grain.y*3.4)+grain.x*79.), 7.);
          float size = mix(1.+1.5*pow(grain.y,1.26), 3.+grain.y, grain.z);
          float focus = mix(.75,1.,smoothstep(.22,.88,grain.w));
          vec2 radial = normalize(end.xz + vec2(.0001, 0.));
          vec2 viewDirection = normalize(cameraPosition.xz - end.xz);
          float edgeLight = smoothstep(-.37,.70,dot(radial,viewDirection));
          float veins = pow(grain.w, 1.5);
          float strength = .53 + veins * .65 + grain.z * sparkle * 1.19;
          opacity = (.17 + veins * 1.39) * focus * (.87 + .13 * sparkle);
          opacity *= mix(.35, 1.36, edgeLight);
          opacity *= mix(.39, 1., travel) * smoothstep(0.,.085,arrival);
          ink = mix(photoColor, vec3(.88,.96,1.), .16+.37*grain.w) * strength;
          if (mirror > .5) {
            p.y *= -.62;
            p.x += sin(p.y*21.+instant*.6) * (.028 + abs(p.y)*.020);
            p.z += cos(p.y*14.-instant*.54) * .034;
            size *= 2.05;
            ink *= vec3(.50,.72,.84);
            opacity *= .105 * exp(p.y*1.35);
          }
          vec4 view = viewMatrix * vec4(p,1.);
          float pixelsOnCanvas = size * (resolutionHeight/1080.) * clamp(17.0/-view.z,.63,1.28);
          opacity *= min(1., pixelsOnCanvas);
          isMirror = mirror;
          gl_PointSize = max(1., pixelsOnCanvas);
          gl_Position = projectionMatrix * view;
        }
      `,
      fragmentShader: `
        varying vec3 ink;
        varying float opacity, isMirror;
        void main() {
          vec2 d = gl_PointCoord - .5;
          float distanceSquared = dot(d,d);
          float falloff = exp(-distanceSquared * mix(13.,10.,isMirror)) * (1.-smoothstep(.16,.25,distanceSquared));
          gl_FragColor = vec4(ink, falloff * opacity);
        }
      `,
    });
    const points = new Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = reflected ? -6 : 1;
    group.add(points);
    return points;
  }
  const body = make(tree, false);
  const reflected = make(reflections, true);
  const flat = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
  const facing = new Quaternion();
  const tilt = new Quaternion();
  const axis = new Vector3(0, 0, 1);

  return {
    count,
    update(time, landing, camera, height) {
      common.instant.value = time;
      common.landing.value = landing;
      common.resolutionHeight.value = height;
      body.visible = reflected.visible = time > 2.36;
      cards.mesh.visible = time < landing - .70;
      if (!cards.mesh.visible) return;
      const wave = landing - 2.12 - 1.34;
      for (let i = 0; i < records.length; i++) {
        const { layer, twist, delay, height: lifted } = records[i];
        const lift = time - (2.12 + wave * layer / (levels - 1) + delay);
        const progress = ease(lift / liftTime);
        cards.positions[i * 3 + 1] = .029 + (lifted - .029) * progress;
        facing.copy(flat).slerp(camera.quaternion, progress);
        tilt.setFromAxisAngle(axis, twist * (1 - progress));
        cards.setQuaternion(i, facing.multiply(tilt));
        cards.setOpacity(i, .50 * (1 - ease((lift - .20) / .13)));
      }
      cards.update(0);
    },
  };
}
