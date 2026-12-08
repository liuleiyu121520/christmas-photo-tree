const MIN_ZOOM = 1 / 1024;
const MAX_ZOOM = 8192;
const DRAG_THRESHOLD = 5;

export function bindMosaicInteraction({ canvas, view, getFitHeight, isEnabled, onSelect }) {
  const pointers = new Map();
  let gesture = null;
  let tapped = null;

  function worldAt(x, y) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const scale = getFitHeight() / view.zoom / rect.height;
    return {
      x: view.x + (x - rect.left - rect.width / 2) * scale,
      y: view.y - (y - rect.top - rect.height / 2) * scale,
    };
  }

  function zoomAt(oldX, oldY, newX, newY, factor) {
    const anchor = worldAt(oldX, oldY);
    if (!anchor) return;
    view.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, view.zoom * factor));
    const next = worldAt(newX, newY);
    view.x += anchor.x - next.x;
    view.y += anchor.y - next.y;
  }

  function pair() {
    return Array.from(pointers.values()).slice(0, 2);
  }

  canvas.addEventListener('wheel', event => {
    if (!isEnabled()) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
    const delta = Math.max(-1000, Math.min(1000, event.deltaY * unit));
    zoomAt(event.clientX, event.clientY, event.clientX, event.clientY, Math.exp(-delta * .0015));
  }, { passive: false });

  canvas.addEventListener('pointerdown', event => {
    if (!isEnabled() || (event.pointerType !== 'touch' && event.button !== 0)) return;
    tapped = null;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, {
      x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY,
    });
    if (!gesture) gesture = { firstId: event.pointerId, moved: false, multiple: false };
    if (pointers.size > 1) {
      gesture.multiple = true;
      gesture.moved = true;
    }
  });

  canvas.addEventListener('pointermove', event => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    if (!isEnabled()) {
      pointers.clear();
      gesture = null;
      return;
    }
    const before = pair().map(point => ({ x: point.x, y: point.y }));
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    gesture.moved ||= Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) > DRAG_THRESHOLD;
    if (!gesture.moved) return;
    const after = pair();
    if (before.length === 1) {
      zoomAt(before[0].x, before[0].y, after[0].x, after[0].y, 1);
      return;
    }
    const oldDistance = Math.hypot(before[1].x - before[0].x, before[1].y - before[0].y);
    const newDistance = Math.hypot(after[1].x - after[0].x, after[1].y - after[0].y);
    const factor = oldDistance > 0 && newDistance > 0 ? newDistance / oldDistance : 1;
    zoomAt(
      (before[0].x + before[1].x) / 2, (before[0].y + before[1].y) / 2,
      (after[0].x + after[1].x) / 2, (after[0].y + after[1].y) / 2,
      factor,
    );
  });

  function endPointer(event, cancelled = false) {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    gesture.moved ||= Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) > DRAG_THRESHOLD;
    const shouldSelect = !cancelled && isEnabled() && pointers.size === 1
      && gesture?.firstId === event.pointerId && !gesture.moved && !gesture.multiple;
    pointers.delete(event.pointerId);
    if (pointers.size === 0) gesture = null;
    if (shouldSelect) {
      tapped = worldAt(event.clientX, event.clientY);
    }
  }

  canvas.addEventListener('pointerup', event => endPointer(event));
  canvas.addEventListener('pointercancel', event => endPointer(event, true));
  canvas.addEventListener('lostpointercapture', event => endPointer(event, true));
  canvas.addEventListener('click', () => {
    const point = tapped;
    tapped = null;
    if (point && isEnabled()) onSelect(point.x, point.y);
  });

  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', '照片马赛克。拖动平移，滚轮或双指缩放，点击照片查看大图');
  canvas.addEventListener('keydown', event => {
    if (!isEnabled() || event.altKey || event.ctrlKey || event.metaKey) return;
    const height = getFitHeight() / view.zoom;
    const width = height * canvas.clientWidth / canvas.clientHeight;
    switch (event.key) {
      case '+':
      case '=':
        view.zoom = Math.min(MAX_ZOOM, view.zoom * 1.25);
        break;
      case '-':
      case '_':
        view.zoom = Math.max(MIN_ZOOM, view.zoom / 1.25);
        break;
      case 'ArrowLeft': view.x -= width * .12; break;
      case 'ArrowRight': view.x += width * .12; break;
      case 'ArrowUp': view.y += height * .12; break;
      case 'ArrowDown': view.y -= height * .12; break;
      case 'Enter':
        if (!event.repeat) onSelect(view.x, view.y);
        break;
      default: return;
    }
    event.preventDefault();
  });
}
