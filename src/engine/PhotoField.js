import {
  Color, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4,
  MeshBasicMaterial, PlaneGeometry, Quaternion, Raycaster, Sphere, Vector2, Vector3,
} from 'three';
import { gsap } from 'gsap';

function makeBatch(texture, count, border, size, blur) {
  const geometry = new PlaneGeometry();
  for (const [name, width] of [['tile', 4], ['paint', 4], ['alpha', 1]]) {
    geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(count * width), width).setUsage(DynamicDrawUsage));
  }
  const material = new MeshBasicMaterial({
    map: texture, side: DoubleSide, transparent: true, forceSinglePass: true,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.photoBorder = { value: border / (size + 2 * border) };
    shader.uniforms.photoBlur = { value: blur };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `
      #include <common>
      attribute vec4 tile, paint;
      attribute float alpha;
      varying vec4 vTile, vPaint;
      varying float vAlpha;
    `).replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vTile = tile;
      vPaint = paint;
      vAlpha = alpha;
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      uniform float photoBorder, photoBlur;
      varying vec4 vTile, vPaint;
      varying float vAlpha;
    `).replace('#include <map_fragment>', `
      if (vAlpha <= 0.001) discard;
      vec2 imageUv = (vMapUv - photoBorder) / (1.0 - 2.0 * photoBorder);
      vec2 inset = vec2(0.5) / vec2(textureSize(map, 0));
      vec2 atlasUv = vTile.xy + inset + clamp(imageUv, 0.0, 1.0) * (vTile.zw - 2.0 * inset);
      vec3 photo = texture(map, atlasUv, photoBlur).rgb * 0.72;
      if (any(notEqual(imageUv, clamp(imageUv, 0.0, 1.0)))) photo = vec3(0.78);
      diffuseColor.rgb *= mix(photo, vPaint.rgb, vPaint.a);
      diffuseColor.a *= vAlpha;
    `);
  };

  const mesh = new InstancedMesh(geometry, material, count);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.boundingSphere = new Sphere(new Vector3(), Infinity);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.userData.slots = [];
  mesh.userData.perRow = texture.userData.perRow ?? 16;
  return mesh;
}

const axis = new Vector3(0, 0, 1);

export class PhotoField {
  constructor({ photos, textures, count = photos.length, size = .32, border = 0, blur = 0 }) {
    if (!photos.length || !textures.length) throw new Error('PhotoField 需要照片和拼图贴图。');
    this.mesh = new Group();
    this.photos = photos;
    this.count = count;
    this.size = size;
    this.border = border;
    this.blur = blur;
    this.billboardStretchY = 1;
    this.textures = textures;
    this.batches = new Map();
    this.positions = new Float32Array(count * 3);
    this.cards = Array.from({ length: count }, (_, i) => ({
      photo: photos[i % photos.length], scale: 1, tint: new Color(), amount: 0,
      opacity: 1, rotation: 0, quaternion: new Quaternion(), billboard: null,
    }));
    this.billboard = false;
    this.opacity = 1;
    this.dataDirty = this.matrixDirty = this.layoutDirty = true;
    this.cameraRotation = new Quaternion();
    this.lastRotation = new Quaternion(0, 0, 0, 0);
    this.parentRotation = new Quaternion();
    this.workingRotation = new Quaternion();
    this.spin = new Quaternion();
    this.position = new Vector3();
    this.scale = new Vector3();
    this.matrix = new Matrix4();
    this.ray = new Raycaster();
    this.ndc = new Vector2();
  }

  setPositions(layout) {
    if (layout.length !== this.positions.length) throw new RangeError('照片坐标长度必须等于 count × 3。');
    this.positions.set(layout);
    this.matrixDirty = true;
  }

  morphTo(layout, { duration = 1, ease = 'power2.inOut', stagger = 0, timeline, at, from = this.positions, onUpdate } = {}) {
    if (layout.length !== this.positions.length || from.length !== layout.length) throw new RangeError('照片坐标长度不匹配。');
    const source = Float32Array.from(from);
    const gap = Math.max(0, stagger);
    const length = Math.max(.001, duration - Math.max(0, this.count - 1) * gap);
    const curve = gsap.parseEase(ease);
    const state = { time: 0 };
    this.morphTween?.kill();
    return new Promise(resolve => {
      const tween = gsap.to(state, {
        time: Math.max(duration, length + Math.max(0, this.count - 1) * gap),
        duration: Math.max(duration, length + Math.max(0, this.count - 1) * gap),
        ease: 'none',
        onUpdate: () => {
          for (let i = 0; i < this.count; i++) {
            const progress = curve(Math.min(1, Math.max(0, (state.time - i * gap) / length)));
            for (let j = i * 3; j < i * 3 + 3; j++) this.positions[j] = source[j] + (layout[j] - source[j]) * progress;
          }
          this.matrixDirty = true;
          onUpdate?.(state.time, this.positions);
        },
        onComplete: () => resolve(true),
        onInterrupt: () => resolve(false),
      });
      if (timeline) timeline.add(tween, at);
      else this.morphTween = tween;
    });
  }

  setBillboard(enabled, i) {
    if (i === undefined) this.billboard = enabled;
    else this.cards[i].billboard = enabled;
    this.matrixDirty = true;
  }

  setBillboardStretchY(value) {
    if (value === this.billboardStretchY) return;
    this.billboardStretchY = value;
    this.matrixDirty = true;
  }

  setScale(i, value) { this.cards[i].scale = value; this.matrixDirty = true; }
  setRotation(i, radians) { this.cards[i].rotation = radians; this.matrixDirty = true; }
  setQuaternion(i, value) { this.cards[i].quaternion.copy(value); this.matrixDirty = true; }

  setTint(i, color, amount) {
    this.cards[i].tint.set(color);
    this.cards[i].amount = Math.min(1, Math.max(0, amount));
    this.dataDirty = true;
  }

  setOpacity(amount, perCardAmount) {
    if (perCardAmount === undefined) this.opacity = amount;
    else this.cards[amount].opacity = perCardAmount;
    this.dataDirty = true;
  }

  setPhoto(i, photoOrId) {
    const photo = typeof photoOrId === 'number' ? this.photos.find(entry => entry.id === photoOrId) : photoOrId;
    if (!photo || !this.textures[photo.atlas]) throw new RangeError('找不到指定照片或所属拼图。');
    const card = this.cards[i];
    if (card.photo.atlas !== photo.atlas) this.layoutDirty = true;
    card.photo = photo;
    this.dataDirty = true;
  }

  update(_dt, camera) {
    if (this.layoutDirty) {
      for (const mesh of this.batches.values()) mesh.userData.slots.length = 0;
      this.cards.forEach(({ photo }, i) => {
        let batch = this.batches.get(photo.atlas);
        if (!batch) {
          batch = makeBatch(this.textures[photo.atlas], this.count, this.border, this.size, this.blur);
          this.batches.set(photo.atlas, batch);
          this.mesh.add(batch);
        }
        batch.userData.slots.push(i);
      });
      this.matrixDirty = this.dataDirty = true;
      this.layoutDirty = false;
    }

    if (camera) {
      this.mesh.getWorldQuaternion(this.parentRotation).invert();
      camera.getWorldQuaternion(this.cameraRotation).premultiply(this.parentRotation);
      if (this.lastRotation.dot(this.cameraRotation) < .99999999) this.matrixDirty = true;
      if (this.matrixDirty) this.lastRotation.copy(this.cameraRotation);
    }

    for (const mesh of this.batches.values()) {
      const { slots, perRow } = mesh.userData;
      const { tile, paint, alpha } = mesh.geometry.attributes;
      mesh.count = slots.length;
      if (this.dataDirty || this.matrixDirty) slots.forEach((i, slot) => {
        const card = this.cards[i];
        if (this.matrixDirty) {
          const billboard = (card.billboard ?? this.billboard) && camera;
          const base = billboard ? this.cameraRotation : card.quaternion;
          this.spin.setFromAxisAngle(axis, card.rotation);
          this.workingRotation.copy(base).multiply(this.spin);
          this.position.fromArray(this.positions, i * 3);
          this.scale.setScalar((this.size + 2 * this.border) * card.scale);
          if (billboard) this.scale.y *= this.billboardStretchY;
          mesh.setMatrixAt(slot, this.matrix.compose(this.position, this.workingRotation, this.scale));
        }
        if (this.dataDirty) {
          tile.setXYZW(slot, card.photo.col / perRow, 1 - (card.photo.row + 1) / perRow, 1 / perRow, 1 / perRow);
          paint.setXYZW(slot, card.tint.r, card.tint.g, card.tint.b, card.amount);
          alpha.setX(slot, Math.max(0, Math.min(1, this.opacity * card.opacity)));
        }
      });
      if (this.matrixDirty) mesh.instanceMatrix.needsUpdate = true;
      if (this.dataDirty) tile.needsUpdate = paint.needsUpdate = alpha.needsUpdate = true;
    }
    this.matrixDirty = this.dataDirty = false;
  }

  raycast(x, y, camera, canvas) {
    this.update(0, camera);
    this.mesh.updateWorldMatrix(true, true);
    camera.updateWorldMatrix(true, false);
    const rect = canvas.getBoundingClientRect();
    this.ndc.set((x - rect.left) / rect.width * 2 - 1, 1 - (y - rect.top) / rect.height * 2);
    this.ray.setFromCamera(this.ndc, camera);
    for (const hit of this.ray.intersectObjects(this.mesh.children, false)) {
      const index = hit.object.userData.slots[hit.instanceId];
      if (this.cards[index].opacity * this.opacity > .001) return index;
    }
    return null;
  }

  projectToScreen(i, camera, canvas = document.querySelector('.stage > canvas')) {
    camera.updateWorldMatrix(true, false);
    const point = this.mesh.localToWorld(this.position.fromArray(this.positions, i * 3)).project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + (point.x + 1) * rect.width / 2,
      y: rect.top + (1 - point.y) * rect.height / 2,
      visible: Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && Math.abs(point.z) <= 1,
    };
  }

  dispose() {
    this.morphTween?.kill();
    for (const mesh of this.batches.values()) {
      mesh.dispose();
      mesh.material.dispose();
      mesh.geometry.dispose();
    }
    this.mesh.removeFromParent();
  }
}
