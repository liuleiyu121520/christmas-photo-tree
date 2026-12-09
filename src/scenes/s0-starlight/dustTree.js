import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, Quaternion, ShaderMaterial, Vector3,
} from 'three';
import { PhotoField } from '../../engine/PhotoField.js';
import { rng } from '../../engine/random.js';
import { ease, tau, treeHeight, treeRadius } from './camera.js';
import { createPhotoSnow } from './photoSnow.js';

const levels = 10;
const branchesPerLevel = 32;
const layerHeight = .71;
const branchEnds = [31, 61, 90, 117, 142, 166, 188, 208, 227, 240];
const photoSize = .212;
const iceDepth = -.03;
const chargeTime = .15;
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

function placeBranchTip(target, offset, hero, random) {
  const [x, y, z] = hero.center;
  const bearing = Math.atan2(x, z) + .46;
  const fork = Math.floor(random() * 3);
  const side = random() < .5 ? -1 : 1;
  const reach = .04 + .96 * random() ** .77;
  const width = .15 + reach * (.56 + .026 * fork);
  const sweep = side * (width + (random() - .5) * (.017 + .040 * reach));
  const depth = -.018 - .018 * fork - .026 * reach + (random() - .5) * .058;
  const rise = [.174, .061, -.108][fork];
  const droop = rise + .073 * Math.sin(reach * Math.PI) - .130 * reach ** 2.2;
  target.set([
    x + Math.cos(bearing) * sweep + Math.sin(bearing) * depth,
    y + droop + (random() + random() - 1) * (.011 + .019 * reach),
    z - Math.sin(bearing) * sweep + Math.cos(bearing) * depth,
  ], offset);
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
        'texture(map, atlasUv, photoBlur).rgb',
        'texture(map, atlasUv, photoBlur * vPaint.a).rgb',
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        'diffuseColor.rgb *= mix(photo, vPaint.rgb, vPaint.a);',
        `
          vec2 p = abs(imageUv - .5);
          float side = max(p.x,p.y);
          float corner = length(max(p - .437, .0));
          float cover = 1. - smoothstep(.044,.067,corner);
          float rim = smoothstep(.440,.484,side)*cover;
          float frozen = vPaint.a;
          vec3 memory = mix(photo/.72, vPaint.rgb, mix(.30,.50,frozen));
          memory *= mix(1., .44, frozen);
          memory += rim*vec3(.16,.23,.33)*mix(1.,.65,frozen);
          diffuseColor.rgb *= memory;
          diffuseColor.a *= cover * mix(1., .68, frozen);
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

export function createDustTree(scene, tree, reflections, { photos, textures, seed, compact, hero }) {
  const random = rng(seed + 772);
  const tipRandom = rng(seed + 1640);
  const branches = makeBranches(random);
  const { cards, spots } = makeFrozenPhotos(scene, photos, textures);
  for (const spot of spots) spot.delay = random() * .105;
  const snow = createPhotoSnow(scene, cards, spots, photos, textures, rng(seed + 1903), photoSize);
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
      // Redistribute a small share of the existing photo grains into the twigs carrying the hero.
      const branchTip = hero && Math.abs(branch.y - hero.center[1]) < 1.03 && (p % 16 === 0 || p % 21 === 0);
      if (branchTip) placeBranchTip(positions, p * 3, hero, tipRandom);
      origins.set([
        x + photoSize * (tangentX * (u - .5) + Math.sin(angle) * (v - .5)),
        .052,
        z + photoSize * (tangentZ * (u - .5) + Math.cos(angle) * (v - .5)),
      ], p * 3);
      timing.set([branchLevel / (levels - 1), spot.delay, .53 + random() * .30], p * 3);
      const kind = p % 20 < 14 ? 0 : p % 20 < 19 ? 1 : 2;
      const upperEdge = .65 + .35 * ease((needles + .035) / .13);
      const tip = ease((reach - .39) / .54) * upperEdge * branch.shimmer;
      seedData.set([random(), random(), kind, branchTip ? 1.7 + tip : tip], p * 4);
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
    focusAmount: { value: 0 },
    focusDepth: { value: 1 },
    focusDisc: { value: new Vector3() },
    focusAspect: { value: 16 / 9 },
    glintPulse: { value: 0 },
  };
  function make(group, reflected) {
    const material = new ShaderMaterial({
      uniforms: common,
      transparent: true, blending: AdditiveBlending, depthWrite: false,
      defines: reflected ? { ICE_MIRROR: 1 } : {},
      vertexShader: `
        attribute vec3 photoColor, origin, timing;
        attribute vec4 grain;
        uniform float instant, landing, resolutionHeight, focusAmount, focusDepth, focusAspect, glintPulse;
        uniform vec3 focusDisc;
        varying vec3 ink;
        varying float opacity, softness;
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
          float edge = min(1.,grain.w);
          float rim = smoothstep(.28,.82,edge);
          opacity = .37 * (1. + 1.5*edge) * litEdge * (.77 + grain.x*.32);
          opacity *= (1. + .60*rim) * mix(.45,1.,travel) * smoothstep(0.,.085,arrival);
          float fineTip = step(1.6,grain.w);
          opacity *= mix(1.,mix(.015,1.,smoothstep(.23,.86,focusAmount)),fineTip);
          vec3 shaded = photoColor * vec3(.57,.69,.89);
          vec3 frost = mix(photoColor * .91, vec3(.9047,.9387,1.),.37 + rim*.63);
          ink = mix(shaded, frost, .35 + rim*.65);
          ink *= min(1., .76/max(.01,dot(ink,vec3(.2126,.7152,.0722))*min(1.,opacity)));
          ink += vec3(.61,.75,.97) * sparkle * (1.-focusAmount*.90);
          ink *= 1. + glintPulse * isGlint * step(.95, grain.x);
          #ifdef ICE_MIRROR
            p.y *= -.34;
            p.x += sin(p.y*21.+instant*.60) * (.053 + abs(p.y)*.060);
            p.z += cos(p.y*14.-instant*.54) * .095;
            size *= 4.6;
            ink *= vec3(.64,.79,.96);
            // Preserve 20% reflected energy after spreading each grain over the larger footprint.
            opacity *= (.20 / (4.6*4.6)) * (1.-smoothstep(0.,${treeHeight * .3},-p.y));
          #endif
          vec4 view = viewMatrix * vec4(p,1.);
          gl_Position = projectionMatrix * view;
          softness = 0.;
          #ifndef ICE_MIRROR
            if (focusAmount > .001) {
              float delta = (-view.z - focusDepth) / max(.12,focusDepth);
              vec2 ndc = gl_Position.xy / max(.01,gl_Position.w);
              vec2 lens = (ndc-focusDisc.xy) * vec2(focusAspect,1.);
              float overPhoto = 1.-smoothstep(focusDisc.z*.77,focusDisc.z*1.48,length(lens));
              float warm = step(.895,grain.x);
              vec3 glowColor = mix(vec3(.45,.66,.95),vec3(.98,.81,.64),warm);
              if (delta > .08) {
                float field = smoothstep(.08,.27,delta) * focusAmount;
                float defocus = 1.-exp(-delta*.84);
                float grainSize = mix(.36,.95,grain.y*grain.y);
                float aperture = mix(8.,16.,smoothstep(.60,1.65,focusAspect));
                size = mix(size, aperture+(40.-aperture)*defocus*grainSize, field);
                opacity = mix(opacity,.15+.30*grain.x,field);
                float energy = mix(.049,.203,pow(grain.y,1.55));
                ink = mix(ink,glowColor*energy,field);
                softness = field;
              } else if (delta < -.055) {
                float foreground = smoothstep(.055,.31,-delta) * focusAmount;
                float flank = smoothstep(.59,.91,max(abs(ndc.x),abs(ndc.y)));
                float visible = flank * step(.74,grain.x) * (1.-overPhoto);
                size = mix(size,40.+40.*grain.y,foreground*visible);
                opacity = mix(opacity, (.060+.060*grain.y)*visible, foreground);
                opacity *= 1.-overPhoto*focusAmount;
                ink = mix(ink,glowColor*.42,foreground);
                softness = foreground*visible;
              } else {
                float inFocus = (1.-smoothstep(.045,.10,abs(delta))) * focusAmount;
                size += inFocus * (.45 + grain.y*.90);
                ink += vec3(.47,.55,.65) * inFocus * fineTip;
                if (delta < .015) opacity *= 1.-overPhoto*focusAmount;
              }
            }
          #endif
          if (opacity < .002 || view.z > -.09) {
            gl_Position = vec4(2.,2.,2.,1.);
            gl_PointSize = 1.;
            return;
          }
          float pixelsOnCanvas = size * resolutionHeight / 1080.;
          opacity *= min(1., pixelsOnCanvas);
          gl_PointSize = max(1., pixelsOnCanvas);
        }
      `,
      fragmentShader: `
        varying vec3 ink;
        varying float opacity, softness;
        void main() {
          vec2 d = gl_PointCoord - .5;
          float radius = dot(d,d);
          #ifdef ICE_MIRROR
            float falloff = exp(-radius * 19.);
          #else
            float bokeh = (1.-smoothstep(.087,.25,radius))*(.60+.40*exp(-radius*8.));
            float falloff = mix(exp(-radius*9.),bokeh,softness);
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
    update(time, landing, height, camera, starWorld, focus, glintPulse) {
      common.glintPulse.value = glintPulse;
      common.focusAmount.value = focus?.amount ?? 0;
      if (focus?.amount > 0) {
        const disc = common.focusDisc.value;
        const depth = -disc.copy(focus.center).applyMatrix4(camera.matrixWorldInverse).z;
        common.focusDepth.value = depth;
        common.focusAspect.value = camera.aspect;
        disc.copy(focus.center).project(camera);
        disc.z = .5 * focus.size * camera.projectionMatrix.elements[5] / Math.max(.12, depth);
      }
      common.instant.value = time;
      common.landing.value = landing;
      common.resolutionHeight.value = height;
      residue.visible = time > 2.03 + chargeTime && time < landing + .03;
      body.visible = reflected.visible = time > 2.03 + chargeTime;
      cards.mesh.visible = time < landing && time < 7.6;
      snow.update(time, landing, camera, starWorld, height);
    },
  };
}
