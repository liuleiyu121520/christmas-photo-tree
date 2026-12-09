import {
  CanvasTexture, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry,
  LinearFilter, Mesh, PlaneGeometry, ShaderMaterial, SRGBColorSpace,
} from 'three';

const snippets = [
  'const tau = 2 * PI;',
  'const levels = 10;',
  'const steps = 720;',
  'const count = 160;',
  'const size = .212;',
  'const rate = 60;',
  'const gain = .65;',
  'let landing = 7.6;',
  'let angle = 0;',
  'let progress = 0;',
  'tree.rotation.y += dt;',
  'phase = time * .12;',
  'travel = ease(raw);',
  'time += delta;',
  'scene.add(tree);',
  'ring.update(time);',
  'dust.update(time);',
  'star.update(time);',
  'snow.update(time);',
  'ribbon.update(time);',
  'glint *= sparkle;',
  'opacity *= fade;',
  'position.y += rise;',
  'pulse = sin(time);',
  'arc = sin(progress);',
  'pitch = atan2(y, r);',
  'focus = smoothstep(t);',
  'return projectionMatrix;',
  'fade = ease(time);',
  'return progress;',
];

const characterRate = 60;
const cursorRate = 2.2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function makeTexture(canvas) {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

function makeTelemetry(portrait) {
  const canvas = makeCanvas(portrait ? 880 : 1100, 48);
  const context = canvas.getContext('2d');
  const texture = makeTexture(canvas);
  const bounds = portrait ? [.30, .002, .975, .018] : [.535, .012, .975, .047];
  const material = new ShaderMaterial({
    uniforms: { image: { value: texture }, opacity: { value: 1 }, bounds: { value: bounds } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      varying vec2 vUv;
      uniform vec4 bounds;
      void main() {
        vUv = uv;
        gl_Position = vec4(mix(bounds.xy, bounds.zw, uv) * 2. - 1., 0., 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D image;
      uniform float opacity;
      varying vec2 vUv;
      void main() {
        vec4 glyph = texture2D(image, vUv);
        gl_FragColor = vec4(glyph.rgb, glyph.a * opacity * .25);
      }
    `,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.name = 'S0 terminal telemetry';
  mesh.renderOrder = 1004;
  mesh.frustumCulled = false;
  let previous = '';
  return {
    mesh,
    update(telemetry, opacity) {
      const points = Math.round(telemetry.points ?? 0).toLocaleString('en-US');
      const photos = Math.round(telemetry.photos ?? 0);
      const bpm = Math.round(telemetry.bpm ?? 0);
      const beat = String(Math.max(0, Math.floor(telemetry.beat ?? 0))).padStart(3, '0');
      const yaw = Number(telemetry.yaw ?? 0).toFixed(1);
      const pitch = Number(telemetry.pitch ?? 0).toFixed(1);
      const radius = Number.isFinite(telemetry.radius) ? ` · R ${telemetry.radius.toFixed(1)}` : '';
      const next = `PTS ${points} · PHOTOS ${photos} · BPM ${bpm} · BEAT ${beat} · CAM θ${yaw}° φ${pitch}°${radius}`;
      if (next !== previous) {
        previous = next;
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.textAlign = 'right';
        context.textBaseline = 'middle';
        context.font = `${portrait ? 25 : 28}px "SF Mono", Menlo, monospace`;
        context.fillStyle = '#9fe8ff';
        context.fillText(next, canvas.width - 5, canvas.height / 2, canvas.width - 10);
        texture.needsUpdate = true;
      }
      mesh.visible = opacity > .001;
      material.uniforms.opacity.value = opacity;
    },
  };
}

export function createTerminal(scene, { width, height, portrait = false }) {
  const bounds = portrait ? [.025, .693, .48, .93] : [.032, .425, .312, .882];
  const size = (portrait ? 14 : 17) * .9;
  const lineHeight = Math.round(size * 1.42);
  const linesOnScreen = Math.floor((bounds[3] - bounds[1]) * height / lineHeight);
  const visibleRows = linesOnScreen - 2;
  const panelWidth = Math.round((bounds[2] - bounds[0]) * width);
  const tileHeight = lineHeight * 2;
  const geometry = new InstancedBufferGeometry().copy(new PlaneGeometry(1, 1));
  const rowState = new InstancedBufferAttribute(new Float32Array(linesOnScreen * 4), 4);
  rowState.setUsage(DynamicDrawUsage);
  geometry.setAttribute('rowState', rowState);
  geometry.instanceCount = 0;
  const atlas = makeCanvas(panelWidth * 2, tileHeight * snippets.length);
  const texture = makeTexture(atlas);
  const uniforms = {
    image: { value: texture }, bounds: { value: bounds }, opacity: { value: 1 },
    rowCount: { value: linesOnScreen }, atlasRows: { value: snippets.length },
    glyphWidth: { value: 0 }, cursor: { value: 0 }, glitch: { value: 0 },
    shake: { value: 0 }, rowShift: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      attribute vec4 rowState;
      uniform vec4 bounds;
      uniform float rowCount, atlasRows, shake, rowShift;
      varying vec2 lineUv;
      varying float atlasRow, characters, current, panelY;
      void main() {
        lineUv = uv;
        atlasRow = rowState.x;
        characters = rowState.y;
        current = rowState.z;
        float row = rowState.w + rowShift + (1. - uv.y);
        panelY = row / rowCount;
        vec2 point = vec2(mix(bounds.x, bounds.z, uv.x) + shake,
          mix(bounds.w, bounds.y, panelY));
        gl_Position = vec4(point * 2. - 1., 0., 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D image;
      uniform float opacity, atlasRows, glyphWidth, cursor, glitch;
      varying vec2 lineUv;
      varying float atlasRow, characters, current, panelY;
      void main() {
        if (panelY < 0. || panelY > 1.) discard;
        vec2 uv = vec2(lineUv.x, 1. - (atlasRow + 1. - lineUv.y) / atlasRows);
        vec4 glyph = texture2D(image, uv);
        float limit = characters * glyphWidth;
        float typed = mix(1., 1. - step(limit, lineUv.x), current);
        glyph.a *= typed * mix(1., .45 / .22, current);
        float box = step(limit, lineUv.x) * (1. - step(limit + glyphWidth * .82, lineUv.x))
          * step(.19, lineUv.y) * (1. - step(.81, lineUv.y)) * current * cursor;
        vec4 accent = vec4(.62, .91, 1., box * .45);
        glyph = mix(glyph, accent, box);
        if (glitch > .001) {
          float shift = glyphWidth * .28;
          float red = texture2D(image, uv + vec2(shift, 0.)).a * typed;
          float cyan = texture2D(image, uv - vec2(shift, 0.)).a * typed;
          glyph.rgb += glitch * vec3(red * .40, cyan * .21, cyan * .25);
          glyph.a = max(glyph.a, glitch * max(red, cyan) * .28);
        }
        float mask = smoothstep(0., .15, panelY) * (1. - smoothstep(.80, 1., panelY));
        mask *= 1. - smoothstep(.96, 1., lineUv.x);
        gl_FragColor = vec4(glyph.rgb, glyph.a * opacity * mask);
      }
    `,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'S0 terminal code';
  mesh.renderOrder = 1000;
  mesh.frustumCulled = false;
  scene.add(mesh);
  const telemetry = makeTelemetry(portrait);
  scene.add(telemetry.mesh);

  const lengths = snippets.map(line => line.length + 1);
  const prefix = [0];
  lengths.forEach(length => prefix.push(prefix.at(-1) + length));
  const cycleLength = prefix.at(-1);
  let command = '$ node starlight.js --photos 240';
  let events = [], bursts = [], previousRows = '', previousCursor = -1;
  let charWidth = 0;

  function positionAt(time) {
    return Math.max(0, time - 1) * characterRate;
  }

  function absolutePrefix(index) {
    const cycles = Math.floor(index / snippets.length);
    return cycles * cycleLength + prefix[index - cycles * snippets.length];
  }

  function indexAt(position) {
    const cycles = Math.floor(position / cycleLength);
    const remainder = position - cycles * cycleLength;
    let low = 0, high = snippets.length;
    while (low < high) {
      const middle = (low + high + 1) >>> 1;
      if (prefix[middle] <= remainder) low = middle;
      else high = middle - 1;
    }
    return cycles * snippets.length + low;
  }

  function setEvents(input) {
    events = input.filter(event => Number.isFinite(event.time) && typeof event.text === 'string')
      .map(event => ({ ...event })).sort((a, b) => a.time - b.time);
    bursts = [...new Set(events.filter(event => event.burst).map(event => event.time))];
    const actualEvents = [...events];
    for (const event of actualEvents.filter(event => event.burst)) {
      const label = event.text.split('·')[0].trim();
      const simultaneous = actualEvents.filter(next => next.time > event.time && next.time < event.time + .6).length;
      for (const offset of [.12, .28, .46].slice(0, Math.max(0, 3 - simultaneous))) {
        events.push({ time: event.time + offset, text: `trace ${label} +${Math.round(offset * 1000)}ms` });
      }
    }
    events.sort((a, b) => a.time - b.time);
    const photoEvent = actualEvents.find(event => event.text.includes('photos.stream('));
    const photoCount = photoEvent?.text.match(/\bbank=(\d+)/)?.[1] ?? '240';
    command = `$ node starlight.js --photos ${photoCount}`;
    const entries = [...snippets, command, ...events.map(event => `[${event.time.toFixed(2).padStart(5, '0')}] ${event.text}`)];
    atlas.height = tileHeight * entries.length;
    const context = atlas.getContext('2d');
    context.font = `${size * 2}px "SF Mono", Menlo, monospace`;
    context.textBaseline = 'middle';
    charWidth = context.measureText('M').width;
    entries.forEach((line, index) => {
      const y = (index + .5) * tileHeight;
      const isEvent = index > snippets.length;
      const highlight = isEvent ? line.match(/(?:OK|✓)$/) : null;
      const ink = isEvent ? 'rgba(159,232,255,.34)' : 'rgba(159,232,255,.22)';
      context.fillStyle = ink;
      if (!highlight) {
        context.fillText(line, 0, y);
        return;
      }
      const start = line.slice(0, highlight.index);
      const finish = highlight.index + highlight[0].length;
      context.fillText(start, 0, y);
      context.fillText(line.slice(finish), context.measureText(line.slice(0, finish)).width, y);
      context.fillStyle = 'rgba(151,228,208,.34)';
      context.fillText(highlight[0], context.measureText(start).width, y);
    });
    texture.needsUpdate = true;
    uniforms.atlasRows.value = entries.length;
    uniforms.glyphWidth.value = charWidth / atlas.width;
    mesh.userData.entries = entries;
    previousRows = '';
  }

  function update(time, opacity = 1, data = {}) {
    const position = positionAt(time);
    const currentIndex = indexAt(position);
    const booting = time <= 1;
    const bootProgress = clamp((time - .2) / .8, 0, 1);
    const rows = [{ marker: -1, atlas: snippets.length, characters: command.length * bootProgress, current: booting ? 1 : 0 }];
    if (!booting) {
      for (let index = Math.max(0, currentIndex - visibleRows); index <= currentIndex; index++) {
        const id = index % snippets.length;
        const start = absolutePrefix(index);
        const isCurrent = index === currentIndex;
        rows.push({
          marker: isCurrent ? position + .001 : absolutePrefix(index + 1),
          atlas: id, characters: isCurrent ? clamp(position - start, 0, snippets[id].length) : snippets[id].length,
          current: isCurrent ? 1 : 0,
        });
      }
      events.forEach((event, index) => {
        if (event.time <= time) rows.push({ marker: positionAt(event.time), atlas: snippets.length + 1 + index, characters: 0, current: 0 });
      });
    }
    rows.sort((a, b) => a.marker - b.marker);
    const visible = rows.slice(-visibleRows);
    const rowKey = visible.map(row => `${row.atlas}/${Math.floor(row.characters + 1e-7)}/${row.current}`).join('|');
    if (rowKey !== previousRows) {
      previousRows = rowKey;
      const padding = Math.min(2, visibleRows - visible.length);
      visible.forEach((row, index) => rowState.setXYZW(index, row.atlas, Math.floor(row.characters + 1e-7), row.current, padding + index));
      geometry.instanceCount = visible.length;
      rowState.needsUpdate = true;
    }
    const cursor = Math.floor(Math.max(0, time) * cursorRate) % 2 ? 0 : 1;
    if (cursor !== previousCursor) {
      previousCursor = cursor;
      uniforms.cursor.value = cursor;
    }
    const nextCharacters = position - absolutePrefix(currentIndex);
    uniforms.rowShift.value = !booting && rows.length > visibleRows ? 1 - clamp(nextCharacters / 7, 0, 1) : 0;
    const pulse = bursts.reduce((strongest, start) => Math.max(strongest,
      time >= start && time < start + .12 ? 1 - (time - start) / .12 : 0), 0);
    uniforms.glitch.value = pulse;
    uniforms.shake.value = pulse * (2 + 2 * Math.abs(Math.sin(time * 113))) * Math.sin(time * 57) / width;
    uniforms.opacity.value = opacity;
    mesh.visible = opacity > .001;
    telemetry.update(data, opacity);
  }

  setEvents([]);
  return { setEvents, update };
}
