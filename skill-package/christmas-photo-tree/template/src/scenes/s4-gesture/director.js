import { demoHands } from './hands.js';
import { assemble, cueAt, duration, explode, gripTime, photoEase, recordFrame, releaseTime } from './motion.js';

const clamp = (value, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, value));
const center = { x: .5, y: .5 };
const still = value => ({ from: value, to: value, at: 0, length: 0 });
function valueAt(track, time) {
  const t = track.length ? clamp((time - track.at) / track.length) : 1;
  const p = (track.ease ?? photoEase)(t);
  return track.from + (track.to - track.from) * p;
}
function target(track, to, time, length, ease) {
  return { from: valueAt(track, time), to, at: time, length, ease };
}
function posedHand(id, age, time, aspect, point) {
  const hands = demoHands(id, Math.max(0, age), time, aspect);
  if (point && hands[0]) {
    const tip = hands[0][8];
    const dx = point.x - tip.x, dy = point.y - tip.y;
    return hands.map(hand => hand.map(p => ({ x: p.x + dx, y: p.y + dy, z: p.z })));
  }
  return hands;
}

// Interactive frames depend on timestamps from input, never on how often render ran.
export function createDirector({ aspect, pick, takePhoto, origin }) {
  let lastInput = -Infinity, held = false, source = 'demo';
  let spread = still(1), heart = still(0), scale = still(1), roll = still(0), yaw = still(0);
  let spell = { id: null, at: origin, until: Infinity }, grip = null;
  let lastHandAt = -Infinity, lastGesture = null, fireAt = -Infinity, snapAt = -Infinity;
  let lastOpen = -Infinity, serial = 0, demoAspect, starTrail;
  const shots = [], history = [], trail = [], pointerSamples = [];
  const live = time => held || time < lastInput + 8;
  const demoTime = time => (Math.max(0, time - (Number.isFinite(lastInput) ? lastInput + 8 : origin))) % duration;

  function showHands(t) {
    const { id, age } = cueAt(Math.max(0, t));
    const current = demoHands(id, age, Math.max(0, t), aspect());
    const next = cueAt(t + .28);
    if (id === next.id) return current;
    const following = demoHands(next.id, 0, next.at, aspect());
    const blend = photoEase(clamp(next.age / .28));
    return Array.from({ length: Math.max(current.length, following.length) }, (_, h) => {
      const a = current[h], b = following[h];
      return (a ?? b).map((p,i) => {
        const start = a?.[i] ?? { x: p.x, y: p.y + .45, z: 0 };
        const end = b?.[i] ?? { x: p.x, y: p.y + .45, z: 0 };
        return { x: start.x + (end.x-start.x)*blend, y: start.y + (end.y-start.y)*blend, z: start.z + (end.z-start.z)*blend };
      });
    });
  }
  function showTrail(t) {
    if (t < 6 || t > 10.2) return [];
    if (demoAspect !== aspect()) {
      demoAspect = aspect();
      starTrail = Array.from({ length: 181 }, (_, i) => {
        const at = 6 + i / 60;
        const { x, y } = demoHands('wand', i / 60, at, demoAspect)[0][8];
        return { x, y, at };
      });
    }
    return starTrail.filter(p => p.at <= t && t - p.at <= 1.2)
      .map(p => ({ x: p.x, y: p.y, age: t - p.at }));
  }
  function show(t) {
    const state = recordFrame(t);
    const hands = showHands(t);
    const anchor = state.id === 'pinch' ? demoHands('pinch', 0, 9, aspect())[0][8] : null;
    return {
      ...state, hands, past: ago => showHands(Math.max(0, t - ago)), handOpacity: 1,
      wand: showTrail(t), selected: 'script',
      focus: anchor ? { x: .5 + hands[0][8].x - anchor.x, y: .48 + hands[0][8].y - anchor.y } : center,
      cue: 'show/' + state.at, isShow: true,
    };
  }
  function enter(time, input) {
    if (!live(time)) {
      const t = demoTime(time);
      const frame = recordFrame(t);
      spread = still(frame.spread); heart = still(frame.heart);
      scale = still(frame.scale); roll = still(frame.roll);
      if (frame.heart) heart = target(heart, 0, time, 1);
      grip = null;
      spell = { id: null, at: time, until: Infinity };
      history.length = trail.length = pointerSamples.length = 0;
    }
    if (source !== input) {
      if (live(time)) release(time);
      held = false;
    }
    source = input;
    lastInput = time;
  }
  function release(time) {
    const id = spell.id;
    if (id === 'pinch' && grip && grip.end > time) grip.end = time;
    if (id === 'heart') {
      const at = Math.min(time, spell.until);
      heart = target(heart, 0, at, .85);
    }
    spell.until = Math.min(spell.until, time);
    held = false;
  }
  function remember(array, sample, span, limit) {
    array.push(sample);
    while (array.length > limit || sample.at - array[0].at > span) array.shift();
  }
  function wandPoint(p, at) {
    if (!p) return;
    remember(trail, { x: p.x, y: p.y, at }, 1.25, 160);
  }
  function rotate(x, time) {
    yaw = target(yaw, (clamp(x) * 2 - 1) * Math.PI / 3, time, .17, explode);
  }

  function cast(id, point, time, phase = 'start', wheel) {
    const previousId = spell.id;
    if (phase === 'end') { release(time); return; }
    if (id === 'stretch' && Number.isFinite(wheel)) {
      if (previousId !== id || time > spell.until) {
        release(time);
        spell = { id, at: time };
      }
      spell.until = time + .7;
      spell.scriptedPath = false;
      scale = target(scale, clamp(scale.to + wheel, .6, 1.6), time, .2);
      return;
    }
    if (point && source === 'pointer' && phase !== 'pulse') remember(pointerSamples, { ...point, at: time }, .55, 72);
    if (phase === 'move') {
      if (grip && id === 'pinch') grip.point = point;
      if (id === 'wand') wandPoint(point, time);
      spell.point = point;
      return;
    }
    if ((id === 'peace' && time - snapAt < 1.5) || (id === 'thumb' && time - fireAt < 1.5)) return;
    release(time);
    const pulse = phase === 'pulse';
    const length = { wand: 3, heart: 3, stretch: 3, pinch: 2.35 }[id] ?? 2;
    spell = { id, at: time, until: pulse ? time + length : Infinity,
      point: pulse ? null : point, scriptedPath: pulse };
    held = !pulse && source === 'pointer';
    if (id === 'open' || id === 'fist') {
      spread = target(spread, Number(id === 'open'), time, id === 'open' ? 1.2 : 2.2, id === 'open' ? explode : assemble);
      heart = target(heart, 0, time, .8);
      if (id === 'open') lastOpen = time;
    } else if (id === 'heart') {
      heart = target(heart, 1, time, 1.2);
      spread = target(spread, 0, time, 1);
    } else if (id === 'peace' || id === 'thumb') {
      spread = target(spread, 0, time, 1.65, assemble);
      if (id === 'peace') {
        takePhoto(++serial);
        shots.push({ serial, at: time });
        if (shots.length > 6) shots.shift();
        snapAt = time;
      } else fireAt = time;
    } else if (id === 'pinch') {
      const anchor = point ?? center;
      grip = { at: time, end: spell.until, synthetic: pulse, anchor, point: anchor, index: pick(anchor, source === 'pointer' && !pulse) };
    } else if (id === 'wand' && !pulse) {
      wandPoint(point, time);
    }
  }
  function action(id, point, phase, value, time) {
    if (phase === 'end' && source !== 'pointer') return;
    enter(time, 'pointer');
    cast(id, point, time, phase, value);
  }

  function camera({ hands, primary = 0, gesture, time }) {
    if (!hands.length) {
      if (source === 'camera' && lastGesture !== null) release(time);
      lastGesture = null;
      return;
    }
    const changed = source !== 'camera' || !live(time) || gesture !== lastGesture;
    enter(time, 'camera');
    lastHandAt = time;
    remember(history, { hands, at: time }, .55, 32);
    const tip = hands[primary][8];
    if (changed) {
      if (gesture) cast(gesture, tip, time);
      else release(time);
    } else if (gesture === 'pinch' || gesture === 'wand') {
      cast(gesture, tip, time, 'move');
    }
    lastGesture = gesture;
    if (hands.length === 1) rotate(hands[0][0].x, time);
    if (gesture === 'stretch' && hands.length === 2) {
      const [a, b] = hands.map(h => h[9]).sort((a, b) => a.x - b.x);
      const dx = (b.x - a.x) * aspect(), dy = a.y - b.y;
      scale = target(scale, clamp(.6 + (Math.hypot(dx,dy) / Math.min(1,aspect()) - .17) * 2, .6, 1.6), time, .14, explode);
      roll = target(roll, clamp(Math.atan2(dy, dx), -1.3, 1.3), time, .14, explode);
    }
  }
  function manualHands(time) {
    if (source === 'camera') {
      for (let i = history.length - 1; i >= 0; i--) if (history[i].at <= time) return history[i].hands;
      return history[0]?.hands ?? [];
    }
    const id = time < spell.until && spell.id ? spell.id : 'open';
    let point = null;
    if (!spell.scriptedPath && (id === 'wand' || id === 'pinch')) {
      point = pointerSamples.findLast(sample => sample.at <= time) ?? spell.point;
    }
    return posedHand(id, time - spell.at, time, aspect(), point);
  }
  function sample(time) {
    const album = shots.map(shot => ({ serial: shot.serial, age: time - shot.at }));
    if (!live(time)) {
      const t = demoTime(time);
      const frame = show(t);
      const back = Number.isFinite(lastInput) ? photoEase(clamp((time - lastInput - 8) / .85)) : 1;
      frame.spread = valueAt(spread,time) * (1-back) + frame.spread * back;
      frame.heart += valueAt(heart,time) * (1-back);
      frame.scale += (valueAt(scale,time)-1) * (1-back);
      frame.roll += valueAt(roll,time) * (1-back);
      frame.yaw += valueAt(yaw,time) * (yaw.at < lastInput + 8 ? 1-back : 1);
      frame.handOpacity = back;
      frame.shots = [...album, ...frame.shots].slice(-6);
      return frame;
    }

    const age = Math.max(0, time - spell.at);
    const id = time < spell.until ? spell.id : null;
    let h = valueAt(heart,time);
    if (spell.id === 'heart' && spell.scriptedPath && time >= spell.until)
      h *= 1-photoEase(clamp((time-spell.until)/.85));
    const heldGrip = grip ? photoEase(clamp((Math.min(time,grip.end)-grip.at)/gripTime)) : 0;
    const strength = heldGrip * (grip ? 1-photoEase(clamp((time-grip.end)/releaseTime)) : 0);
    const hands = manualHands(time);
    let focus = center;
    if (grip) {
      const elapsed = Math.min(time, grip.end) - grip.at;
      const point = grip.synthetic ? demoHands('pinch', elapsed, grip.at + elapsed, aspect())[0][8] : grip.point;
      const start = grip.synthetic ? demoHands('pinch', 0, grip.at, aspect())[0][8] : grip.anchor;
      focus = { x: .5 + (point?.x ?? start.x) - start.x, y: .48 + (point?.y ?? start.y) - start.y };
    }
    let wand = trail.filter(p => time - p.at <= 1.2).map(p => ({ x: p.x, y: p.y, age: time-p.at }));
    if (spell.id === 'wand' && spell.scriptedPath) wand = showTrail(6+age);
    const stretch = id === 'stretch' && spell.scriptedPath ? .45 * Math.sin(Math.PI*clamp(age/3)) ** 2 : 0;
    return {
      id, age, cue: 'live/' + spell.at, hands, past: ago => manualHands(time-ago),
      handOpacity: source === 'camera' ? 1-clamp((time-lastHandAt-.15)/.4) : 1,
      spread: valueAt(spread,time), gathering: spread.to === 0, heart: h, scale: clamp(valueAt(scale,time)+stretch,.6,1.6),
      roll: valueAt(roll,time), yaw: valueAt(yaw,time), grip: strength, selected: grip?.index,
      fireAge: time-fireAt, shots: album, focus, wand, pulse: Math.sin(Math.PI*clamp((time-lastOpen)/.75)),
      time: time-origin, greeting: 0, isShow: false,
    };
  }
  return { show, sample, action, camera, rotate };
}
