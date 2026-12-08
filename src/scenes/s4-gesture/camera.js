import { assetUrl } from '../../engine/params.js';

const connections = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [17, 0],
];

export function classifyGesture(points, aspect = 1) {
  if (!points || points.length < 21) return null;
  const distance = (a, b) => Math.hypot((points[a].x - points[b].x) * aspect, points[a].y - points[b].y);
  const palmWidth = distance(5, 17);
  if (palmWidth > 0 && distance(4, 8) < palmWidth * .25) return 'pinch';

  const fingers = [[8, 5], [12, 9], [16, 13], [20, 17]];
  if (fingers.every(([tip, base]) => distance(tip, 0) < distance(base, 0) * 1.15)) return 'fist';
  if (fingers.every(([tip, base]) => distance(tip, 0) > distance(base, 0) * 1.6)) return 'open';
  return null;
}

export function createGestureDebouncer() {
  let candidate = null;
  let stable = null;
  let candidateSince = 0;
  return (gesture, now) => {
    if (gesture !== candidate) {
      candidate = gesture;
      candidateSince = now;
    }
    if (candidate !== stable && now - candidateSince >= 250) stable = candidate;
    return stable;
  };
}

function drawHand(context, canvas, points, videoWidth, videoHeight) {
  context.clearRect(0, 0, canvas.width, canvas.height);
  if (!points) return;

  const scale = Math.max(canvas.width / videoWidth, canvas.height / videoHeight);
  const width = videoWidth * scale;
  const height = videoHeight * scale;
  const left = (canvas.width - width) / 2;
  const top = (canvas.height - height) / 2;
  const x = point => left + (1 - point.x) * width;
  const y = point => top + point.y * height;
  context.lineWidth = Math.max(1.5, canvas.width / 260);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.strokeStyle = 'rgba(160, 231, 255, .95)';
  context.fillStyle = '#d6f7ff';
  context.shadowColor = '#79d9ff';
  context.shadowBlur = canvas.width / 100;
  context.beginPath();
  for (const [a, b] of connections) {
    context.moveTo(x(points[a]), y(points[a]));
    context.lineTo(x(points[b]), y(points[b]));
  }
  context.stroke();
  for (const point of points) {
    context.beginPath();
    context.arc(x(point), y(point), Math.max(2, canvas.width / 180), 0, Math.PI * 2);
    context.fill();
  }
  context.shadowBlur = 0;
}

export async function startCamera({ video, canvas, onSample, onError }) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('当前浏览器无法使用摄像头');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法显示摄像头预览');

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
    context.clearRect(0, 0, canvas.width, canvas.height);
    landmarker?.close();
  }

  function fail(error) {
    if (stopped) return;
    stop();
    onError?.(error);
  }

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 },
        frameRate: { ideal: 30, max: 30 },
      },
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
      numHands: 1,
    });
    if (stopped) {
      landmarker.close();
      return { stop };
    }

    const debounce = createGestureDebouncer();
    let lastDetection = -Infinity;
    let lastVideoTime = -1;
    function detect(now) {
      if (stopped) return;
      try {
        if (now - lastDetection >= 1000 / 30 - 1 && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
          lastDetection = now;
          lastVideoTime = video.currentTime;
          const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
          const width = Math.max(1, Math.round(canvas.clientWidth * pixelRatio));
          const height = Math.max(1, Math.round(canvas.clientHeight * pixelRatio));
          if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
          }
          const points = landmarker.detectForVideo(video, now).landmarks[0];
          const gesture = debounce(classifyGesture(points, video.videoWidth / video.videoHeight), now);
          drawHand(context, canvas, points, video.videoWidth, video.videoHeight);
          onSample({
            gesture,
            x: points ? 1 - points[0].x : null,
            tip: points ? { x: 1 - points[8].x, y: points[8].y } : null,
          });
        }
        if (!stopped) frame = requestAnimationFrame(detect);
      } catch (error) {
        fail(error);
      }
    }
    frame = requestAnimationFrame(detect);
    return { stop };
  } catch (error) {
    stop();
    throw error;
  }
}
