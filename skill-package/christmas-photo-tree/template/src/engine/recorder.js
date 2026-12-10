let active;
const formats = [
  'video/mp4;codecs=avc1.420034,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function startRecording({ canvas, audioNode }) {
  if (active) throw new Error('录制已经开始。');
  if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
    throw new Error('此浏览器不支持画布录制。');
  }
  const stream = canvas.captureStream(60);
  let audio;
  const cleanup = () => {
    if (audio) audioNode.disconnect(audio);
    for (const track of stream.getTracks()) track.stop();
    active = undefined;
  };
  try {
    if (audioNode) {
      audio = audioNode.context.createMediaStreamDestination();
      audioNode.connect(audio);
      for (const track of audio.stream.getAudioTracks()) stream.addTrack(track);
    }
    const mimeType = formats.find(type => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 8_000_000 } : {});
    const chunks = [];
    const result = new Promise((resolve, reject) => {
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      recorder.onerror = event => { cleanup(); reject(event.error); };
      recorder.onstop = () => {
        if (active?.recorder !== recorder) return;
        cleanup();
        const type = recorder.mimeType || chunks[0]?.type || 'video/webm';
        const blob = new Blob(chunks, { type });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `圣诞照片-${Date.now()}.${type.startsWith('video/mp4') ? 'mp4' : 'webm'}`;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30_000);
        resolve(blob);
      };
    });
    void result.catch(() => {});
    recorder.start(250);
    active = { recorder, result };
    return recorder;
  } catch (error) {
    cleanup();
    throw error;
  }
}

export function stopRecording() {
  if (!active) return Promise.resolve(null);
  const { recorder, result } = active;
  if (recorder.state !== 'inactive') recorder.stop();
  return result;
}
