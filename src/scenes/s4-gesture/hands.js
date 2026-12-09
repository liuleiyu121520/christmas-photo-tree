import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Group, LineSegments,
  Mesh, MeshBasicMaterial, PlaneGeometry, Points, RingGeometry, ShaderMaterial,
} from 'three';

const openPose = [
  [104, 163], [78, 144], [58, 126], [41, 104], [27, 90],
  [74, 108], [64, 76], [56, 47], [51, 22],
  [98, 101], [94, 65], [91, 34], [89, 11],
  [123, 105], [128, 73], [130, 47], [132, 27],
  [146, 118], [158, 93], [167, 73], [175, 57],
];
const fistPose = [
  [104, 163], [79, 151], [68, 140], [89, 130], [111, 125],
  [75, 103], [72, 82], [89, 84], [91, 105],
  [99, 97], [100, 74], [116, 78], [116, 100],
  [123, 101], [127, 80], [140, 86], [136, 106],
  [144, 112], [150, 95], [158, 103], [151, 120],
];
const pinchPose = [
  [104, 163], [81, 148], [61, 132], [50, 111], [54, 86],
  [76, 109], [61, 75], [47, 70], [54, 86],
  [101, 103], [97, 69], [98, 43], [100, 25],
  [124, 108], [130, 79], [137, 60], [145, 45],
  [145, 121], [155, 103], [165, 90], [174, 79],
];
const wandPose = fistPose.map((point, i) => i >= 5 && i <= 8 ? openPose[i] : point);
const peacePose = fistPose.map((point, i) => i >= 5 && i <= 12 ? openPose[i] : point);
const thumbPose = fistPose.map((point, i) => [
  [104, 163], [77, 141], [63, 117], [56, 87], [53, 56],
][i] ?? point);
const poses = { open: openPose, fist: fistPose, pinch: pinchPose, wand: wandPose, peace: peacePose, thumb: thumbPose };
const bones = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [17, 0],
];
const fingertips = [4, 8, 12, 16, 20];
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};

function placePose(pose, wristX, wristY, aspect, mirror = false) {
  const scale = .00135;
  return pose.map(([x, y]) => ({
    x: wristX + (x - 104) * scale / aspect * (mirror ? -1 : 1),
    y: wristY + (y - 163) * scale,
    z: 0,
  }));
}

function starTip(age, aspect) {
  const radiusX = Math.min(.26, .16 / aspect);
  const radiusY = .16;
  const progress = ((Math.max(0, age) % 1.05) / 1.05) * 5;
  const edge = Math.min(4, Math.floor(progress));
  const fraction = progress - edge;
  const angle = index => -Math.PI / 2 + index * Math.PI * 4 / 5;
  return {
    x: .38 + radiusX * (Math.cos(angle(edge)) * (1 - fraction) + Math.cos(angle(edge + 1)) * fraction),
    y: .44 + radiusY * (Math.sin(angle(edge)) * (1 - fraction) + Math.sin(angle(edge + 1)) * fraction),
  };
}

function heartHand(aspect, mirror) {
  const points = [
    [-.120, .91], [-.105, .86], [-.078, .82], [-.040, .795], [-.006, .79],
    [-.075, .79], [-.085, .715], [-.065, .665], [-.004, .685],
    [-.097, .785], [-.115, .735], [-.105, .715], [-.083, .73],
    [-.121, .80], [-.138, .755], [-.129, .735], [-.109, .75],
    [-.140, .83], [-.153, .79], [-.145, .772], [-.128, .79],
  ];
  return points.map(([x, y]) => ({ x: .5 + (mirror ? -x : x) / aspect, y, z: 0 }));
}

export function demoHands(id, age, time, aspect = 9 / 16) {
  const safeAspect = Math.max(.25, aspect);
  if (id === 'heart') return [heartHand(safeAspect, false), heartHand(safeAspect, true)];
  if (id === 'stretch') {
    const stretch = Math.sin(clamp(age / 3) * Math.PI) ** 2;
    const distance = .105 + .055 * stretch;
    const tilt = .12 * stretch;
    const dx = distance * Math.cos(tilt) / safeAspect;
    const dy = distance * Math.sin(tilt);
    return [
      placePose(openPose, .5 - dx, .84 + dy, safeAspect),
      placePose(openPose, .5 + dx, .84 - dy, safeAspect, true),
    ];
  }
  let x = .76 + .015 * Math.sin(time * .8);
  let y = .82;
  if (id === 'open' && time < 3) y += .4 * (1 - smooth(age / 1.2));
  let pose = poses[id] ?? openPose;
  if (id === 'wand') {
    const tip = starTip(age, safeAspect);
    x = tip.x - (wandPose[8][0] - 104) * .00135 / safeAspect;
    y = tip.y - (wandPose[8][1] - 163) * .00135;
  }
  if (id === 'pinch') {
    const release = smooth((age - 2.38) / .6);
    pose = pinchPose.map((point, index) => [
      point[0] + (openPose[index][0] - point[0]) * release,
      point[1] + (openPose[index][1] - point[1]) * release,
    ]);
    const tipX = .5 + .11 * Math.sin(clamp((age - .45) / 2.2) * Math.PI * 2);
    const tipY = .55 + .018 * Math.sin(age * 2.4);
    x = tipX - (pose[8][0] - 104) * .00135 / safeAspect;
    y = tipY - (pose[8][1] - 163) * .00135;
  }
  return [placePose(pose, x, y, safeAspect)];
}

function dynamicGeometry(count, itemSize = 3) {
  const geometry = new BufferGeometry();
  const values = new Float32Array(count * itemSize);
  geometry.setAttribute('position', new BufferAttribute(values, itemSize));
  return geometry;
}

export function createHands(scene, camera) {
  const group = new Group();
  camera.add(group);
  const pointGeometry = dynamicGeometry(42);
  const pointSizes = new Float32Array(42);
  const pointAlpha = new Float32Array(42);
  for (let i = 0; i < 42; i++) pointSizes[i] = fingertips.includes(i % 21) ? .075 : .06;
  pointGeometry.setAttribute('size', new BufferAttribute(pointSizes, 1));
  pointGeometry.setAttribute('alpha', new BufferAttribute(pointAlpha, 1));
  const pointMaterial = new ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending,
    uniforms: { pixelHeight: { value: 800 }, fovScale: { value: 1 }, opacity: { value: 1 } },
    vertexShader: `
      attribute float size, alpha;
      uniform float pixelHeight, fovScale;
      varying float visibility;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * eye;
        gl_PointSize = size * pixelHeight * fovScale / max(1., -eye.z);
        visibility = alpha;
      }
    `,
    fragmentShader: `
      varying float visibility;
      uniform float opacity;
      void main() {
        float r = length(gl_PointCoord - .5) * 2.;
        float core = 1. - smoothstep(.04, .30, r);
        float glow = (1. - smoothstep(.12, 1., r)) * .65;
        vec3 blue = vec3(.18, .64, 1.1);
        vec3 white = vec3(1.22, 1.18, 1.08);
        gl_FragColor = vec4(mix(blue, white, core), (core + glow) * visibility * opacity);
      }
    `,
  });
  const joints = new Points(pointGeometry, pointMaterial);
  joints.frustumCulled = false;
  joints.renderOrder = 30;
  group.add(joints);

  const boneGeometry = dynamicGeometry(2 * bones.length * 2);
  const boneAlpha = new Float32Array(2 * bones.length * 2);
  boneGeometry.setAttribute('alpha', new BufferAttribute(boneAlpha, 1));
  const trailSteps = 5;
  const trailGeometry = dynamicGeometry(2 * fingertips.length * trailSteps * 2);
  const trailAlpha = new Float32Array(2 * fingertips.length * trailSteps * 2);
  trailGeometry.setAttribute('alpha', new BufferAttribute(trailAlpha, 1));
  const lineMaterial = new ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending,
    uniforms: { opacity: { value: 1 } },
    vertexShader: `
      attribute float alpha;
      varying float visibility;
      void main() {
        visibility = alpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying float visibility;
      uniform float opacity;
      void main() { gl_FragColor = vec4(.5, 1.0, 1.25, visibility * opacity); }
    `,
  });
  const boneLines = new LineSegments(boneGeometry, lineMaterial);
  const trails = new LineSegments(trailGeometry, lineMaterial);
  boneLines.frustumCulled = false;
  trails.frustumCulled = false;
  // Keep additive blending order independent of which pose first filled the buffers.
  trails.renderOrder = 28.5;
  boneLines.renderOrder = 29;
  group.add(boneLines, trails);

  const shadowGeometry = new PlaneGeometry(1, 1);
  const shadows = Array.from({ length: 2 }, () => {
    const material = new ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false,
      uniforms: { opacity: { value: 0 } },
      vertexShader: `
        varying vec2 coords;
        void main() {
          coords = uv - .5;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }
      `,
      fragmentShader: `
        varying vec2 coords;
        uniform float opacity;
        void main() {
          float distanceFromCenter = length(coords * 2.);
          float fade = 1. - smoothstep(.15, 1., distanceFromCenter);
          gl_FragColor = vec4(.008, .015, .03, opacity * fade * fade);
        }
      `,
    });
    const shadow = new Mesh(shadowGeometry, material);
    shadow.renderOrder = 27;
    group.add(shadow);
    return shadow;
  });

  const ringGeometry = new RingGeometry(.96, 1, 48);
  const rings = Array.from({ length: 2 }, () => {
    const material = new MeshBasicMaterial({
      color: '#a9e8ff', side: DoubleSide, transparent: true, depthTest: false,
      depthWrite: false, blending: AdditiveBlending,
    });
    const ring = new Mesh(ringGeometry, material);
    ring.renderOrder = 28;
    group.add(ring);
    return ring;
  });
  const depth = 6;
  function put(array, offset, point, width, height) {
    array[offset] = (point.x - .5) * width;
    array[offset + 1] = (.5 - point.y) * height;
    array[offset + 2] = -depth + Math.max(-.15, Math.min(.15, -(point.z || 0) * .4));
  }

  function update(hands = [], id, age = 0, time = 0, samplePast, opacity = 1) {
    const visibleHands = hands.slice(0, 2);
    const height = 2 * depth * Math.tan(camera.fov * Math.PI / 360);
    const width = height * camera.aspect;
    const positions = pointGeometry.attributes.position.array;
    const bonePositions = boneGeometry.attributes.position.array;
    const trailPositions = trailGeometry.attributes.position.array;
    pointAlpha.fill(0);
    boneAlpha.fill(0);
    trailAlpha.fill(0);
    const history = [visibleHands];
    if (samplePast) {
      for (let step = 1; step <= trailSteps; step++) history.push(samplePast(step * .017) ?? []);
    }
    for (let handIndex = 0; handIndex < 2; handIndex++) {
      const hand = visibleHands[handIndex];
      const ring = rings[handIndex];
      const shadow = shadows[handIndex];
      ring.visible = Boolean(hand && (id === 'open' || id === 'pinch' || id === 'heart' || id === 'stretch'));
      shadow.visible = Boolean(hand && hand.length >= 21);
      if (!hand || hand.length < 21) continue;
      const minX = Math.min(...hand.map(point => point.x));
      const maxX = Math.max(...hand.map(point => point.x));
      const minY = Math.min(...hand.map(point => point.y));
      const maxY = Math.max(...hand.map(point => point.y));
      shadow.position.set(((minX + maxX) / 2 - .5) * width, (.5 - (minY + maxY) / 2) * height, -depth - .1);
      shadow.scale.set(Math.max(.35, (maxX - minX) * width * 1.8), Math.max(.35, (maxY - minY) * height * 1.8), 1);
      shadow.material.uniforms.opacity.value = opacity * .72;
      for (let i = 0; i < 21; i++) {
        const index = handIndex * 21 + i;
        put(positions, index * 3, hand[i], width, height);
        pointAlpha[index] = 1;
      }
      bones.forEach(([a, b], index) => {
        const vertex = (handIndex * bones.length + index) * 2;
        put(bonePositions, vertex * 3, hand[a], width, height);
        put(bonePositions, (vertex + 1) * 3, hand[b], width, height);
        boneAlpha[vertex] = boneAlpha[vertex + 1] = .9;
      });
      if (samplePast) {
        fingertips.forEach((tip, fingerIndex) => {
          for (let step = 0; step < trailSteps; step++) {
            const from = history[step]?.[handIndex]?.[tip];
            const to = history[step + 1]?.[handIndex]?.[tip];
            if (!from || !to) continue;
            const vertex = ((handIndex * fingertips.length + fingerIndex) * trailSteps + step) * 2;
            put(trailPositions, vertex * 3, from, width, height);
            put(trailPositions, (vertex + 1) * 3, to, width, height);
            trailAlpha[vertex] = .6 * (1 - step / trailSteps);
            trailAlpha[vertex + 1] = .6 * (1 - (step + 1) / trailSteps);
          }
        });
      }
      if (ring.visible) {
        const center = id === 'pinch' ? hand[8] : hand[9];
        ring.position.set((center.x - .5) * width, (.5 - center.y) * height, -depth + .05);
        const phase = ((Math.max(0, age) % 1.1) / 1.1);
        ring.scale.setScalar(id === 'pinch' ? .10 + .05 * Math.sin(time * 8) ** 2 : .13 + .35 * phase);
        ring.material.opacity = opacity * (id === 'pinch' ? .8 : .5 * (1 - phase));
      }
    }
    pointMaterial.uniforms.opacity.value = opacity;
    lineMaterial.uniforms.opacity.value = opacity;
    pointMaterial.uniforms.pixelHeight.value = document.querySelector('.stage canvas')?.height || window.innerHeight;
    pointMaterial.uniforms.fovScale.value = 1 / (2 * Math.tan(camera.fov * Math.PI / 360));
    for (const geometry of [pointGeometry, boneGeometry, trailGeometry]) {
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.alpha.needsUpdate = true;
    }
  }

  function dispose() {
    camera.remove(group);
    pointGeometry.dispose();
    boneGeometry.dispose();
    trailGeometry.dispose();
    pointMaterial.dispose();
    lineMaterial.dispose();
    shadowGeometry.dispose();
    shadows.forEach(shadow => shadow.material.dispose());
    ringGeometry.dispose();
    rings.forEach(ring => ring.material.dispose());
  }
  return { update, dispose };
}
