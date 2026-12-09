const beatStep = .6;
const epsilon = 1e-8;

export function createRhythm(entry, landing, detectedBeats, trackDuration) {
  // Repeat a whole number of bars for the synthesized score, including after the film ends.
  const beats = detectedBeats.length ? detectedBeats : Array.from({ length: 48 }, (_, index) => index * beatStep);
  const period = detectedBeats.length ? trackDuration : beats.length * beatStep;
  const lastFreeRing = Math.ceil((landing - entry) / 2.5 - epsilon) - 1;
  const sample = { glint: 0, aurora: 0, ringAges: null, beat: 0 };
  const ringAges = new Float32Array(4);

  function beatAt(index) {
    const cycle = Math.floor(index / beats.length);
    return entry + cycle * period + beats[index - cycle * beats.length];
  }

  function beatIndexAt(time) {
    const elapsed = time - entry + epsilon;
    const cycle = Math.floor(elapsed / period);
    const within = elapsed - cycle * period;
    let low = 0, high = beats.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (beats[middle] <= within) low = middle + 1;
      else high = middle;
    }
    return cycle * beats.length + low - 1;
  }

  const firstStrong = Math.ceil((beatIndexAt(landing - 2 * epsilon) + 1) / 4) * 4;
  return time => {
    const beat = beatIndexAt(time);
    sample.beat = Math.max(0, beat + 1);
    if (time < landing) {
      sample.glint = sample.aurora = 0;
      sample.ringAges = null;
      return sample;
    }
    const strong = Math.floor(beat / 4) * 4;
    const beatTime = beatAt(beat), strongTime = beatAt(strong);
    const downbeat = beat === strong;
    sample.glint = beatTime + epsilon >= landing
      ? (downbeat ? .8 : .5) * Math.max(0, 1 - (time - beatTime) / .15) : 0;
    sample.aurora = strong >= firstStrong ? .08 * Math.max(0, 1 - (time - strongTime) / .8) : 0;

    const strongCount = Math.max(0, (strong - firstStrong) / 4 + 1);
    for (let index = lastFreeRing + strongCount - 3; index <= lastFreeRing + strongCount; index++) {
      const birth = index <= lastFreeRing ? entry + index * 2.5 : beatAt(firstStrong + (index - lastFreeRing - 1) * 4);
      ringAges[(index + 7) % 4] = Math.max(0, time - birth);
    }
    sample.ringAges = ringAges;
    return sample;
  };
}
