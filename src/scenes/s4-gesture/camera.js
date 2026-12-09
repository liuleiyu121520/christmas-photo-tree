import { assetUrl } from '../../engine/params.js';
import { classifyGesture, classifyHands, createGestureDebouncer } from './gesture-rules.js';

export { classifyGesture, classifyHands, createGestureDebouncer } from './gesture-rules.js';

export async function startHandCamera(video, onSample) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('当前浏览器无法使用摄像头');

  let stream;
  let landmarker;
  let frame;
  let stopped = false;
  const cleanups = [];

  function stop() {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    for (const cleanup of cleanups) cleanup();
    stream?.getTracks().forEach(track => track.stop());
    video.pause();
    video.srcObject = null;
    landmarker?.close();
  }

  function fail(error) {
    if (stopped) return;
    stop();
    onSample({ hands: [], gesture: null, time: performance.now() / 1000, error });
  }

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } },
      audio: false,
    });
    const track = stream.getVideoTracks()[0];
    const handleEnded = () => fail(new Error('摄像头已断开'));
    track.addEventListener('ended', handleEnded);
    cleanups.push(() => track.removeEventListener('ended', handleEnded));
    const handlePageHide = () => stop();
    window.addEventListener('pagehide', handlePageHide);
    cleanups.push(() => window.removeEventListener('pagehide', handlePageHide));

    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();

    const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
    const files = await FilesetResolver.forVisionTasks(assetUrl('models/wasm'));
    landmarker = await HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: assetUrl('models/hand_landmarker.task') },
      runningMode: 'VIDEO',
      numHands: 2,
    });
    if (stopped) {
      landmarker.close();
      return stop;
    }

    const debounce = createGestureDebouncer();
    const canvas = document.querySelector('.stage canvas');
    let lastDetection = -Infinity;
    let lastVideoTime = -1;
    let previousHands = [];
    function detect(now) {
      if (stopped) return;
      try {
        if (now - lastDetection >= 1000 / 30 - 1 && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
          const elapsed = Math.min(.25, (now - lastDetection) / 1000);
          lastDetection = now;
          lastVideoTime = video.currentTime;
          const detected = landmarker.detectForVideo(video, now).landmarks
            .map(hand => hand.map(point => ({ x: 1 - point.x, y: point.y, z: point.z })))
            .sort((a, b) => a[0].x - b[0].x);
          const blend = 1 - Math.exp(-elapsed / .085);
          const hands = detected.map((hand, index) => {
            const previous = previousHands[index];
            if (!previous || detected.length !== previousHands.length) return hand;
            return hand.map((point, joint) => ({
              x: previous[joint].x + (point.x - previous[joint].x) * blend,
              y: previous[joint].y + (point.y - previous[joint].y) * blend,
              z: previous[joint].z + (point.z - previous[joint].z) * blend,
            }));
          });
          previousHands = hands;
          const viewAspect = canvas?.clientWidth / canvas?.clientHeight || 9 / 16;
          const videoAspect = video.videoWidth / video.videoHeight || 1;
          // Fit the camera image in the stage plane, keeping *both* hands in one coordinate system.
          const sx = Math.min(1, videoAspect / viewAspect);
          const sy = Math.min(1, viewAspect / videoAspect);
          const displayHands = hands.map(hand => hand.map(point => ({
            x: .5 + (point.x - .5) * sx, y: .5 + (point.y - .5) * sy, z: point.z,
          })));
          let gesture = null;
          if (hands.length) {
            gesture = debounce(classifyHands(hands, videoAspect), now);
          } else {
            debounce.reset();
          }
          const primary = Math.max(0, hands.findIndex(hand => classifyGesture(hand, videoAspect) === gesture));
          onSample({ hands: displayHands, sourceHands: hands, primary, gesture, time: now / 1000 });
        }
        if (!stopped) frame = requestAnimationFrame(detect);
      } catch (error) {
        fail(error);
      }
    }
    frame = requestAnimationFrame(detect);
    return stop;
  } catch (error) {
    stop();
    throw error;
  }
}
