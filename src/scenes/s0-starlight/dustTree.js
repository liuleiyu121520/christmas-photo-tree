import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, Quaternion, ShaderMaterial, Vector3,
} from 'three';
import { PhotoField } from '../../engine/PhotoField.js';
import { rng } from '../../engine/random.js';
import { ease, tau, treeHeight, treeRadius } from './camera.js';

const levels = 10;
const branchesPerLevel = 32;
const layerHeight = .71;
const branchEnds = [31, 61, 90, 117, 142, 166, 188, 208, 227, 240];
const photoSize = .212;
const iceDepth = -.03;
const chargeTime = .15;
const ice = new Color('#7fa6d6');
const silver = new Color(188 / 255, 212 / 255, 1);
const rose = new Color(1, 154 / 255, 176 / 255);

function photoToDust(textures) {
  const canvas = document.createElement('canvas');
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

function makeBranches(random) {
  const interval = tau / branchesPerLevel;
  return Array.from({ length: levels }, (_, layer) => {
    const y = .656 + layer * layerHeight;
    const radius = treeRadius * Math.pow(1 - (y - layerHeight * .37) / treeHeight, .91);
    return Array.from({ length: branchesPerLevel }, (_, i) => {
      const angle = interval * (i + .5 * (layer % 2) + (random() - .5) * .15) + .21;
      const crown = .87 + .14 * random() + .073 * Math.sin(angle * 5 + layer * 1.52);
      return {
        angle, length: radius * crown, y,
        sweep: (random() - .5) * .21,
        uplift: .10 + .11 * random(),
        offset: (random() - .5) * .14 + .057 * Math.sin(angle * 3 + layer),
        shimmer: .59 + .43 * Math.pow(random(), .81),
      };
    });
  });
}

function makeFrozenPhotos(scene, photos, textures) {
  const cards = new PhotoField({ photos, textures, count: photos.length, size: photoSize, blur: 2.65 });
  cards.mesh.renderOrder = -3;
  scene.add(cards.mesh);
  const firstRing = Math.round(photos.length * 64 / 240);
  const secondRing = Math.round(photos.length * 144 / 240);
  const counts = [firstRing, secondRing - firstRing, photos.length - secondRing];
  const radii = [3.25, 4.51, 5.87];
  const flat = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
  const vertical = new Vector3(0, 1, 0);
  const turn = new Quaternion();
  const layout = new Float32Array(photos.length * 3);
  const spots = [];
  for (let ring = 0, index = 0; ring < counts.length; ring++) {
    for (let i = 0; i < counts[ring]; i++, index++) {
      const angle = tau * (i + .5 * (ring % 2)) / counts[ring];
      const x = Math.sin(angle) * radii[ring];
      const z = Math.cos(angle) * radii[ring];
      layout.set([x, iceDepth, z], index * 3);
      spots.push({ index, angle, x, z });
      cards.setQuaternion(index, turn.setFromAxisAngle(vertical, angle).multiply(flat));
    }
  }
  cards.setPositions(layout);
  cards.update(0);
  for (const batch of cards.batches.values()) {
    const base = batch.material.onBeforeCompile;
    batch.material.onBeforeCompile = shader => {
      base(shader);
      shader.fragmentShader = shader.fragmentShader.replace(
        'diffuseColor.rgb *= mix(photo, vPaint.rgb, vPaint.a);',
        `
          vec2 p = abs(imageUv - .5);
          float side = max(p.x,p.y);
          float corner = length(max(p - .437, .0));
          float cover = 1. - smoothstep(.044,.067,corner);
          float rim = smoothstep(.440,.484,side)*cover;
          float charge = vPaint.a;
          vec3 frozen = mix(photo/.72, vPaint.rgb, .5);
          frozen = frozen * (.44 + charge*.40) + rim*vec3(.105,.165,.255)*(1.+charge*.82);
          diffuseColor.rgb *= frozen;
          diffuseColor.a *= cover * (.51 + rim*.25);
        `,
      );
    };
    batch.renderOrder = -3;
  }

  const sweep = angle => (tau + 1.18 - angle) % tau;
  const ordered = [...spots].sort((a, b) => sweep(a.angle) - sweep(b.angle));
  for (let i = 0; i < ordered.length; i++) {
    ordered[i].branchLevel = branchEnds.findIndex(end => i * 240 / ordered.length < end);
  }
  return { cards, spots };
}

function createAfterglow(scene, spots, common) {
  const positions = new Float32Array(spots.length * 3);
  const timing = new Float32Array(spots.length * 2);
  spots.forEach(({ x, z, branchLevel, delay }, i) => {
    positions.set([x, .008, z], i * 3);
    timing.set([branchLevel / (levels - 1), delay], i * 2);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('release', new BufferAttribute(timing, 2));
  const material = new ShaderMaterial({
    uniforms: common,
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `
      attribute vec2 release;
      uniform float instant, landing, resolutionHeight;
      varying float flicker;
      void main() {
        float elapsed = instant - (2.03 + (landing - 3.08)*release.x + release.y + ${chargeTime});
        flicker = smoothstep(0.,.045,elapsed) * (1.-smoothstep(.07,.80,elapsed));
        gl_PointSize = max(1., 7.0 * resolutionHeight / 1080.);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying float flicker;
      void main() {
        vec2 d = gl_PointCoord - .5;
        gl_FragColor = vec4(.39,.62,.86,.29*flicker*exp(-dot(d,d)*18.));
      }
    `,
  });
  const object = new Points(geometry, material);
  object.frustumCulled = false;
  object.renderOrder = -2;
  scene.add(object);
  return object;
}

export function createDustTree(scene, tree, reflections, { photos, textures, seed, compact }) {
  const random = rng(seed + 772);
  const branches = makeBranches(random);
  const { cards, spots } = makeFrozenPhotos(scene, photos, textures);
  const atlas = photoToDust(textures);
  const budget = compact ? 25000 : 61440;
  const samplesPerPhoto = Math.min(256, Math.max(1, Math.round(budget / photos.length)));
  const count = photos.length * samplesPerPhoto;
  const origins = new Float32Array(count * 3);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const seedData = new Float32Array(count * 4);
  const timing = new Float32Array(count * 3);
  const sampled = new Color();
  for (const [index, photo] of photos.entries()) {
    const spot = spots[index];
    const { angle, x, z, branchLevel } = spot;
    const tangentX = Math.cos(angle), tangentZ = -Math.sin(angle);
    spot.delay = random() * .105;
    const { data, tile, width } = atlas[photo.atlas];
    for (let sample = 0; sample < samplesPerPhoto; sample++) {
      const p = index * samplesPerPhoto + sample;
      const cell = Math.floor((sample + .5) * 256 / samplesPerPhoto);
      const u = ((cell % 16) + .5) / 16;
      const v = ((cell >> 4) + .5) / 16;
      const offset = (Math.floor((photo.row + v) * tile) * width + Math.floor((photo.col + u) * tile)) * 4;
      sampled.setRGB(data[offset] / 255, data[offset + 1] / 255, data[offset + 2] / 255);
      if (random() < .03) sampled.lerp(rose, .80);
      else sampled.lerp(silver, .70);
      sampled.convertSRGBToLinear().toArray(colors, p * 3);

      const branch = branches[branchLevel][Math.floor(random() * branchesPerLevel)];
      // Rotate the position buckets so the large glints also land at the branch tips.
      const part = (p + Math.floor(p / 20)) % 10;
      const reach = part < 6 ? (2 + Math.pow(random(), .84)) / 3
        : part < 9 ? (1 + random()) / 3 : .10 + random() * .23;
      const curve = branch.angle + branch.sweep * reach * reach;
      const radius = branch.length * reach;
      const widthAlongBranch = (.027 + .116 * Math.sin(reach * 2.4)) * (branch.length / treeRadius + .38);
      const spray = (random() + random() - 1) * widthAlongBranch;
      const needleWidth = part < 6 ? .087 + .109 * reach : part < 9 ? .23 : .41;
      const needles = (random() + random() - 1) * needleWidth;
      const arc = branch.uplift * Math.sin(reach * Math.PI) - layerHeight * .40 * reach ** 2.12;
      const lobe = branch.offset * (.23 + .90 * reach);
      positions.set([
        Math.sin(curve) * radius + Math.cos(curve) * spray,
        branch.y + arc + lobe + needles,
        Math.cos(curve) * radius - Math.sin(curve) * spray,
      ], p * 3);
      origins.set([
        x + photoSize * (tangentX * (u - .5) + Math.sin(angle) * (v - .5)),
        .052,
        z + photoSize * (tangentZ * (u - .5) + Math.cos(angle) * (v - .5)),
      ], p * 3);
      timing.set([branchLevel / (levels - 1), spot.delay, .53 + random() * .30], p * 3);
      const kind = p % 20 < 14 ? 0 : p % 20 < 19 ? 1 : 2;
      const upperEdge = .65 + .35 * ease((needles + .035) / .13);
      const tip = ease((reach - .39) / .54) * upperEdge * branch.shimmer;
      seedData.set([random(), random(), kind, tip], p * 4);
    }
  }

  const geometry = new BufferGeometry();
  for (const [name, array, size] of [
    ['position', positions, 3], ['photoColor', colors, 3], ['origin', origins, 3],
    ['grain', seedData, 4], ['timing', timing, 3],
  ]) geometry.setAttribute(name, new BufferAttribute(array, size));
  const common = {
    instant: { value: 0 },
    landing: { value: 7.6 },
    resolutionHeight: { value: 1080 },
  };
  function make(group, reflected) {
    const material = new ShaderMaterial({
      uniforms: common,
      transparent: true, blending: AdditiveBlending, depthWrite: false,
      defines: reflected ? { ICE_MIRROR: 1 } : {},
      vertexShader: `
        attribute vec3 photoColor, origin, timing;
        attribute vec4 grain;
        uniform float instant, landing, resolutionHeight;
        varying vec3 ink;
        varying float opacity;
        void main() {
          float launch = 2.03 + (landing - 3.08) * timing.x + timing.y + ${chargeTime};
          float raw = (instant - launch) / timing.z;
          if (raw < 0.) {
            gl_Position = vec4(2.,2.,2.,1.);
            gl_PointSize = 1.;
            return;
          }
          float arrival = clamp(raw, 0., 1.);
          float travel = arrival*arrival*(3.-2.*arrival);
          vec3 end = (modelMatrix * vec4(position,1.)).xyz;
          vec3 p = end;
          if (arrival < 1.) {
            float arc = sin(travel * 3.14159265);
            vec3 side = normalize(vec3(origin.z, 0., -origin.x));
            p = mix(origin, end, travel) + arc * (side * (.47 + grain.x * .8) + vec3(0.,.16 + grain.y * .43,0.));
          }
          float isGlint = step(1.5, grain.z);
          float sparkle = pow(.5+.5*sin(instant*(1.9+grain.y*3.4)+grain.x*79.), 6.) * isGlint;
          float size = 1. + grain.z + grain.y * mix(.50,1.,isGlint);
          float front = smoothstep(-.40,.75,dot(normalize(end.xz + vec2(.0001, 0.)), normalize(cameraPosition.xz - end.xz)));
          float litEdge = mix(.51, 1.28, front);
          opacity = .37 * (1. + 1.5*grain.w) * litEdge * (.77 + grain.x*.32);
          opacity *= mix(.45,1.,travel) * smoothstep(0.,.085,arrival);
          vec3 shaded = photoColor * vec3(.57,.69,.89);
          vec3 frost = mix(photoColor * .91, vec3(.88,.96,1.),.38 + grain.w*.33);
          ink = mix(shaded, frost, .36 + grain.w*.64);
          ink *= min(1., .76/max(.01,dot(ink,vec3(.2126,.7152,.0722)))) + sparkle*1.45;
          #ifdef ICE_MIRROR
            p.y *= -.34;
            p.x += sin(p.y*21.+instant*.60) * (.038 + abs(p.y)*.041);
            p.z += cos(p.y*14.-instant*.54) * .075;
            size *= 2.3;
            ink *= vec3(.64,.79,.96);
            opacity *= .25 * exp(p.y*.95);
          #endif
          vec4 view = viewMatrix * vec4(p,1.);
          float pixelsOnCanvas = size * resolutionHeight / 1080.;
          opacity *= min(1., pixelsOnCanvas);
          gl_PointSize = max(1., pixelsOnCanvas);
          gl_Position = projectionMatrix * view;
        }
      `,
      fragmentShader: `
        varying vec3 ink;
        varying float opacity;
        void main() {
          vec2 d = gl_PointCoord - .5;
          float radius = dot(d,d);
          #ifdef ICE_MIRROR
            float falloff = exp(-radius * 19.);
          #else
            float falloff = exp(-radius * 9.);
          #endif
          gl_FragColor = vec4(ink, falloff * (1.-smoothstep(.18,.25,radius)) * min(1.,opacity));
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
  const residue = createAfterglow(scene, spots, common);

  return {
    count,
    update(time, landing, height) {
      common.instant.value = time;
      common.landing.value = landing;
      common.resolutionHeight.value = height;
      residue.visible = time > 2.03 + chargeTime && time < landing + .03;
      body.visible = reflected.visible = time > 2.03 + chargeTime;
      cards.mesh.visible = time < landing && time < 7.6;
      if (!cards.mesh.visible) return;
      const wave = landing - 3.08;
      for (const spot of spots) {
        const elapsed = time - (2.03 + wave * spot.branchLevel / (levels - 1) + spot.delay);
        const charge = ease(elapsed / chargeTime);
        cards.positions[spot.index * 3 + 1] = iceDepth + .082 * charge;
        cards.setTint(spot.index, ice, charge);
        cards.setOpacity(spot.index, .35 * (1 - ease((elapsed - chargeTime) / .061)));
      }
      cards.matrixDirty = true;
      cards.update(0);
    },
  };
}
