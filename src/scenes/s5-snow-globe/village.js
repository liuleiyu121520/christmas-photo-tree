import {
  BoxGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, ExtrudeGeometry,
  Group, HemisphereLight, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PlaneGeometry, ShaderMaterial, Shape, SphereGeometry, Vector2,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../../engine/random.js';
import { paintedTexture } from './atmosphere.js';
import { FLOOR } from './physics.js';

function shapeGeometry(points, depth = .04, bevel = .015) {
  const outline = new Shape();
  outline.moveTo(...points[0]);
  for (const point of points.slice(1)) outline.lineTo(...point);
  outline.closePath();
  return new ExtrudeGeometry(outline, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, steps: 1, curveSegments: 4 });
}

function lathe(profile) {
  return new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 80);
}

function addMesh(group, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

function box(group, mat, x, y, z, width, height, depth) {
  return addMesh(group, new BoxGeometry(width, height, depth), mat, x, y, z);
}

function batchVillage(parts, output) {
  parts.updateMatrixWorld(true);
  const materials = new Map();
  parts.traverse(mesh => {
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    geometry.applyMatrix4(mesh.matrixWorld);
    if (!materials.has(mesh.material)) materials.set(mesh.material, []);
    materials.get(mesh.material).push(geometry);
    mesh.geometry.dispose();
  });
  for (const [material, geometries] of materials) {
    addMesh(output, mergeGeometries(geometries), material);
    for (const geometry of geometries) geometry.dispose();
  }
}

function createPedestal(group, inscription, random) {
  const woodMap = paintedTexture(1024, 256, (ctx, width, height) => {
    const base = ctx.createLinearGradient(0, 0, 0, height);
    base.addColorStop(0, '#361a12');
    base.addColorStop(.48, '#67321e');
    base.addColorStop(.76, '#522719');
    base.addColorStop(1, '#2b140d');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, width, height);
    for (let y = 0; y < height; y += 1 + random() * 2) {
      const phase = random() * 6.283;
      const amplitude = 1 + random() * 6;
      ctx.beginPath();
      for (let x = 0; x <= width; x += 8) {
        const wave = y + amplitude * Math.sin(x / width * 6.283 + phase) + 1.8 * Math.sin(x / width * 12.566 + phase);
        if (x === 0) ctx.moveTo(x, wave);
        else ctx.lineTo(x, wave);
      }
      ctx.strokeStyle = random() < .55 ? '#270e0855' : '#bc784331';
      ctx.lineWidth = .4 + random() * 1.6;
      ctx.stroke();
    }
  });
  const wood = new MeshStandardMaterial({ map: woodMap, roughness: .52 });
  const brass = new MeshStandardMaterial({ color: '#c6914d', roughness: .32, metalness: .38 });
  const darkBrass = new MeshStandardMaterial({ color: '#714022', roughness: .4, metalness: .33 });
  addMesh(group, lathe([
    [0, -3.13], [2.31, -3.13], [2.44, -3.10], [2.52, -3.03], [2.55, -2.94],
    [2.51, -2.87], [2.43, -2.83], [2.40, -2.75], [2.38, -2.63], [2.38, -2.31],
    [2.40, -2.22], [2.48, -2.14], [2.57, -2.09], [2.62, -2.02], [2.61, -1.96],
    [2.54, -1.89], [2.36, -1.86], [0, -1.86],
  ]), wood);
  addMesh(group, lathe([[2.50, -2.15], [2.60, -2.11], [2.64, -2.055], [2.65, -2.005], [2.62, -1.96], [2.56, -1.92]]), brass);
  addMesh(group, lathe([[2.51, -3.047], [2.55, -3.027], [2.56, -3.003], [2.55, -2.979]]), darkBrass);
  addMesh(group, lathe([[2.541, -2.91], [2.542, -2.897], [2.532, -2.878], [2.518, -2.867]]), brass);

  const map = paintedTexture(1400, 330, (ctx, width, height) => {
    const outline = (x, y) => {
      ctx.beginPath();
      ctx.moveTo(x + 78, y);
      ctx.lineTo(width - x - 78, y);
      ctx.quadraticCurveTo(width - x - 39, y + 50, width - x, y + 68);
      ctx.lineTo(width - x, height - y - 68);
      ctx.quadraticCurveTo(width - x - 39, height - y - 50, width - x - 78, height - y);
      ctx.lineTo(x + 78, height - y);
      ctx.quadraticCurveTo(x + 39, height - y - 50, x, height - y - 68);
      ctx.lineTo(x, y + 68);
      ctx.quadraticCurveTo(x + 39, y + 50, x + 78, y);
      ctx.closePath();
    };
    const bronze = ctx.createLinearGradient(0, 0, width, height);
    bronze.addColorStop(0, '#542913');
    bronze.addColorStop(.39, '#a16936');
    bronze.addColorStop(.62, '#854b25');
    bronze.addColorStop(1, '#4c2311');
    outline(17, 20);
    ctx.fillStyle = bronze;
    ctx.fill();
    ctx.strokeStyle = '#dfab65';
    ctx.lineWidth = 5;
    ctx.stroke();
    outline(32, 36);
    ctx.strokeStyle = '#f7cca283';
    ctx.lineWidth = 2;
    ctx.stroke();
    for (const x of [87, width - 87]) {
      ctx.fillStyle = '#422011';
      ctx.beginPath();
      ctx.arc(x, height / 2 + 3, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f1c184';
      ctx.beginPath();
      ctx.arc(x, height / 2, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 103px Georgia, "PingFang SC", serif';
    ctx.strokeStyle = '#3b190c';
    ctx.lineWidth = 8;
    ctx.strokeText(inscription, width / 2, height / 2 + 7, width - 250);
    ctx.fillStyle = '#ffe5ad';
    ctx.fillText(inscription, width / 2, height / 2 + 4, width - 250);
  });
  const plaque = new MeshBasicMaterial({ map, transparent: true, alphaTest: .3 });
  addMesh(group, new CylinderGeometry(2.414, 2.414, .53, 48, 1, true, -.66, 1.32), plaque, 0, -2.532, 0);
}

function createTree(parts, animated, materials, random) {
  const tree = new Group();
  tree.position.set(-.95, FLOOR, -.22);
  parts.add(tree);
  const { snow, pine, wood, leaf, brass, berry } = materials;
  addMesh(tree, new CylinderGeometry(.125, .18, .55, 8), wood, 0, .24);
  const tiers = [
    { y: .79, r: .83, h: 1.12 },
    { y: 1.30, r: .68, h: 1.03 },
    { y: 1.77, r: .49, h: .92 },
  ];
  for (const [i, { y, r, h }] of tiers.entries()) {
    const canopy = addMesh(tree, new ConeGeometry(r, h, 10), i === 1 ? leaf : pine, 0, y);
    canopy.rotation.y = i * .23 + .1;
    const capGeometry = new ConeGeometry(r * .61, h * .623, 10, 1, true);
    const vertices = capGeometry.attributes.position;
    for (let j = 0; j < vertices.count; j++) {
      if (vertices.getY(j) > 0) continue;
      const angle = Math.atan2(vertices.getZ(j), vertices.getX(j));
      const spread = 1 + .075 * Math.cos(angle * 3 + i) + .04 * Math.sin(angle * 5);
      vertices.setXYZ(j, vertices.getX(j) * spread, vertices.getY(j) - (spread - 1) * h * .47, vertices.getZ(j) * spread);
    }
    capGeometry.computeVertexNormals();
    const cap = addMesh(tree, capGeometry, snow, 0, y + h * .205);
    cap.rotation.y = canopy.rotation.y;
    cap.scale.z = 1.01;
  }
  const points = Array.from({ length: 10 }, (_, i) => {
    const angle = Math.PI / 2 + i * Math.PI / 5;
    const radius = i % 2 ? .102 : .245;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  });
  const star = new MeshStandardMaterial({ color: '#fcd289', emissive: '#ffaf52', emissiveIntensity: 1.15, roughness: .36 });
  addMesh(tree, shapeGeometry(points, .055, .013), star, 0, 2.31, -.025);
  addMesh(tree, new CylinderGeometry(.038, .042, .14, 8), brass, 0, 2.15);

  const lights = [];
  const bulb = new SphereGeometry(.041, 10, 7);
  for (let i = 0; i < 20; i++) {
    const tier = tiers[i % 3];
    const within = .19 + random() * .26;
    const radius = tier.r * (1 - within) + .018;
    const angle = i * 2.39996 + .2 * random();
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = tier.y + tier.h * (within - .5);
    const color = new Color(i % 3 === 0 ? '#ff4f42' : '#ffbd68');
    const material = new MeshBasicMaterial();
    addMesh(animated, bulb, material, tree.position.x + x, tree.position.y + y, tree.position.z + z);
    lights.push({ color, material, phase: random() * 8, speed: 1 + random() * 2 });
    if (i % 3 === 0) addMesh(tree, new SphereGeometry(.075, 12, 8), berry, x, y + .12, z);
  }
  return time => {
    for (const { color, material, phase, speed } of lights) {
      material.color.copy(color).multiplyScalar(1.25 + .64 * Math.sin(time * speed + phase));
    }
  };
}

function makeCabin(parts, materials) {
  const { snow, wood, roof, brass, lantern, shutters, pine, berry, stone } = materials;
  const cabin = new Group();
  cabin.position.set(.90, FLOOR, -.08);
  parts.add(cabin);
  box(cabin, stone, 0, .071, 0, 1.31, .142, 1.33);
  box(cabin, wood, 0, .553, 0, 1.19, .955, 1.24);
  addMesh(cabin, shapeGeometry([[-.60, 1.01], [.60, 1.01], [0, 1.63]], 1.24, 0), wood, 0, 0, -.62);

  for (const side of [-1, 1]) {
    const eave = box(cabin, roof, side * .338, 1.335, 0, .99, .115, 1.49);
    eave.rotation.z = -side * .78;
    const cap = box(cabin, snow, side * .338, 1.405, -.025, .995, .092, 1.48);
    cap.rotation.z = eave.rotation.z;
    const frame = box(cabin, shutters, side * .338, 1.325, .752, .993, .100, .058);
    frame.rotation.z = eave.rotation.z;
    box(cabin, shutters, side * .569, .568, .651, .09, .984, .075);
    for (let i = 0; i < 8; i++) {
      box(cabin, roof, 0, .185 + i * .109, side * .624, 1.14, .012, .022);
      box(cabin, roof, side * .599, .185 + i * .109, 0, .018, .012, 1.21);
    }
  }
  box(cabin, snow, 0, 1.735, 0, .115, .08, 1.49);
  box(cabin, roof, .385, 1.533, -.34, .25, .48, .27);
  box(cabin, stone, .385, 1.76, -.34, .31, .093, .32);
  box(cabin, snow, .385, 1.824, -.34, .334, .049, .34);

  box(cabin, shutters, -.246, .38, .647, .322, .584, .067);
  box(cabin, roof, -.246, .38, .689, .243, .511, .034);
  box(cabin, stone, -.246, .071, .745, .44, .142, .26);
  box(cabin, snow, -.246, .152, .798, .38, .027, .19);
  addMesh(cabin, new SphereGeometry(.022, 8, 6), brass, -.163, .36, .721);

  const window = new Group();
  window.position.set(.227, .65, .635);
  cabin.add(window);
  const sideWindow = new Group();
  sideWindow.position.set(.602, .64, -.17);
  sideWindow.rotation.y = Math.PI / 2;
  cabin.add(sideWindow);
  for (const frame of [window, sideWindow]) {
    box(frame, shutters, 0, 0, 0, .427, .493, .069);
    box(frame, lantern, 0, 0, .045, .31, .367, .025);
    box(frame, wood, 0, 0, .066, .035, .416, .037);
    box(frame, wood, 0, 0, .066, .352, .029, .037);
    box(frame, shutters, 0, -.227, .064, .49, .06, .158);
    box(frame, snow, 0, -.186, .082, .45, .036, .13);
  }

  const berryShape = new SphereGeometry(.023, 8, 6);
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6;
    const x = -.246 + Math.cos(angle) * .09;
    const y = .83 + Math.sin(angle) * .09;
    addMesh(cabin, new SphereGeometry(.039, 8, 6), pine, x, y, .695);
    if (i % 3 === 0) addMesh(cabin, berryShape.clone(), berry, x, y, .73);
  }
}

export function createVillage(group, inscription, seed) {
  const random = rng(seed + 34);
  createPedestal(group, inscription, random);
  const snow = new MeshStandardMaterial({ color: '#f5eadb', roughness: .86 });
  const underSnow = new MeshStandardMaterial({ color: '#cebcaa', roughness: .92 });
  addMesh(group, lathe([[0, -1.94], [2.43, -1.94], [2.48, -1.86], [2.47, -1.79], [2.39, -1.72], [2.27, -1.68], [2.16, FLOOR - .018], [1.87, FLOOR - .012], [0, FLOOR - .012]]), underSnow);
  addMesh(group, lathe([[2.41, -1.77], [2.37, -1.72], [2.27, -1.68], [2.16, FLOOR - .016], [1.84, FLOOR - .009], [0, FLOOR - .009]]), snow);
  const contactMap = paintedTexture(96, 96, (ctx, width, height) => {
    const radius = width / 2;
    const shadow = ctx.createRadialGradient(radius, radius, 0, radius, radius, radius);
    shadow.addColorStop(0, '#513421b9');
    shadow.addColorStop(.55, '#51342181');
    shadow.addColorStop(1, '#51342100');
    ctx.fillStyle = shadow;
    ctx.fillRect(0, 0, width, height);
  });
  const contact = new MeshBasicMaterial({ map: contactMap, transparent: true, depthWrite: false });
  for (const [x, z, width, depth] of [[-.96, -.10, 1.84, 1.78], [.88, .11, 1.96, 1.98], [-1.53, .48, .72, .61]]) {
    const shadow = addMesh(group, new PlaneGeometry(width, depth), contact, x, FLOOR - .004, z);
    shadow.rotation.x = -Math.PI / 2;
    shadow.renderOrder = 2;
  }

  const materials = {
    snow,
    pine: new MeshStandardMaterial({ color: '#174734', roughness: .85, flatShading: true }),
    leaf: new MeshStandardMaterial({ color: '#266447', roughness: .86, flatShading: true }),
    wood: new MeshStandardMaterial({ color: '#875035', roughness: .76 }),
    roof: new MeshStandardMaterial({ color: '#462318', roughness: .87 }),
    shutters: new MeshStandardMaterial({ color: '#7e3428', roughness: .74 }),
    brass: new MeshStandardMaterial({ color: '#dd9a4e', roughness: .43, metalness: .28 }),
    berry: new MeshStandardMaterial({ color: '#af2630', roughness: .3, metalness: .16 }),
    stone: new MeshStandardMaterial({ color: '#a59488', roughness: .94 }),
    lantern: new MeshBasicMaterial({ color: new Color('#ffbf65').multiplyScalar(1.65) }),
  };
  const parts = new Group();
  const twinkle = createTree(parts, group, materials, random);
  makeCabin(parts, materials);
  const snowball = new SphereGeometry(1, 10, 6);
  for (const [x, z, size] of [[-1.91, -.43, .19], [-1.61, -1.20, .24], [1.7, -.82, .24], [.02, -1.78, .26], [.35, -1.64, .16], [1.68, .45, .15]]) {
    const bank = addMesh(parts, snowball.clone(), snow, x, FLOOR - .013, z);
    bank.scale.set(size * 1.35, size * .44, size);
  }
  snowball.dispose();
  for (const [x, z, width, height, material] of [[-1.61, .35, .28, .23, materials.berry], [-1.45, .60, .22, .18, materials.pine], [-.73, .61, .22, .16, materials.wood]]) {
    box(parts, material, x, FLOOR + height / 2, z, width, height, width);
    box(parts, materials.brass, x, FLOOR + height / 2, z, .031, height + .006, width + .006);
    box(parts, materials.brass, x, FLOOR + height / 2, z, width + .006, height + .006, .030);
  }
  batchVillage(parts, group);
  return twinkle;
}

export function lightRoom(scene) {
  const key = new DirectionalLight('#ffe5cb', 2.45);
  key.position.set(-4, 6, 5);
  const rim = new DirectionalLight('#ff9b63', 1.55);
  rim.position.set(4, 3, -4);
  scene.add(new HemisphereLight('#fff1dd', '#684c43', 1.05), key, rim);
  const table = addMesh(scene, new PlaneGeometry(80, 46), new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 world;
      void main() {
        vec4 p = modelMatrix * vec4(position, 1.);
        world = p.xyz;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 world;
      void main() {
        vec2 surfaceXZ = world.xz;
        float pool = exp(-dot(surfaceXZ * vec2(.127, .088), surfaceXZ * vec2(.127, .088)));
        float shadow = 1. - smoothstep(1.6, 3.35, length(surfaceXZ * vec2(1., .9)));
        float grain = sin(world.z * 104. + .8 * sin(world.x * .56) + .41 * sin(world.z * 49.)) * .0022;
        vec3 color = vec3(.018, .005, .003) + pool * vec3(.089, .025, .009) + grain;
        gl_FragColor = vec4(color * mix(1., .24, shadow), smoothstep(-7.3, -4.0, world.z));
        #include <colorspace_fragment>
      }`,
  }), 0, -3.146, 14);
  table.rotation.x = -Math.PI / 2;
  table.renderOrder = -1;
}
