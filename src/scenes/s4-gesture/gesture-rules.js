const fingers = [[8, 5], [12, 9], [16, 13], [20, 17]];

function distance(a, b, aspect) {
  return Math.hypot((a.x - b.x) * aspect, a.y - b.y);
}

function fingerState(points, aspect) {
  return fingers.map(([tip, base]) => {
    const rootDistance = distance(points[base], points[0], aspect);
    const tipDistance = distance(points[tip], points[0], aspect);
    return { extended: tipDistance > rootDistance * 1.6, curled: tipDistance < rootDistance * 1.15 };
  });
}

export function classifyGesture(points, aspect = 1) {
  if (!points || points.length < 21) return null;
  const palmWidth = distance(points[5], points[17], aspect);
  if (!palmWidth) return null;
  if (distance(points[4], points[8], aspect) < palmWidth * .25) return 'pinch';

  const [index, middle, ring, little] = fingerState(points, aspect);
  if (index.extended && middle.extended && ring.curled && little.curled) return 'peace';
  if (index.extended && middle.curled && ring.curled && little.curled) return 'wand';
  const allCurled = [index, middle, ring, little].every(finger => finger.curled);
  const rise = points[2].y - points[4].y;
  const sideways = Math.abs(points[4].x - points[2].x) * aspect;
  const thumbUp = rise > palmWidth * .45 && rise > sideways * .7
    && points[4].y < points[0].y
    && points[4].y < points[3].y
    && distance(points[4], points[2], aspect) > palmWidth * .55;
  if (allCurled && thumbUp) return 'thumb';
  if (allCurled) return 'fist';
  if ([index, middle, ring, little].every(finger => finger.extended)) return 'open';
  return null;
}

export function classifyHands(hands, aspect = 1) {
  const valid = hands.filter(hand => hand?.length >= 21).slice(0, 2);
  if (valid.length === 2) {
    const [left, right] = valid;
    const palmWidth = (distance(left[5], left[17], aspect) + distance(right[5], right[17], aspect)) / 2;
    if (palmWidth > 0 && distance(left[8], right[8], aspect) < palmWidth * .8
      && distance(left[4], right[4], aspect) < palmWidth * .8) return 'heart';
    if (valid.every(hand => classifyGesture(hand, aspect) === 'open')) return 'stretch';
  }
  const classified = valid.map(hand => classifyGesture(hand, aspect));
  return ['pinch', 'peace', 'wand', 'thumb', 'fist', 'open'].find(gesture => classified.includes(gesture)) ?? null;
}

export function createGestureDebouncer() {
  let candidate = null;
  let stable = null;
  let candidateSince = 0;
  const debounce = (gesture, now) => {
    if (gesture !== candidate) {
      candidate = gesture;
      candidateSince = now;
    }
    if (candidate !== stable && now - candidateSince >= 250) stable = candidate;
    return stable;
  };
  debounce.reset = () => {
    candidate = null;
    stable = null;
    candidateSince = 0;
  };
  return debounce;
}
