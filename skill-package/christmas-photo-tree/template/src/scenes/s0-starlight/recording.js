const formats = [
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4',
];

export function startSceneRecording(canvas, audioNode) {
  if (!window.MediaRecorder || !canvas.captureStream) throw new Error('此浏览器不支持画布录制。');

  const stream = canvas.captureStream(60);
  let destination;
  function release() {
    if (destination) audioNode.disconnect(destination);
    for (const track of stream.getTracks()) track.stop();
  }

  try {
    if (audioNode) {
      destination = audioNode.context.createMediaStreamDestination();
      audioNode.connect(destination);
      for (const track of destination.stream.getAudioTracks()) stream.addTrack(track);
    }

    // Chromium can report H.264 support even when the platform encoder fails to initialize.
    const mimeType = formats.find(format => MediaRecorder.isTypeSupported(format));
    const options = { videoBitsPerSecond: 8_000_000 };
    if (mimeType) options.mimeType = mimeType;
    const recorder = new MediaRecorder(stream, options);
    const chunks = [];
    const finished = new Promise((resolve, reject) => {
      recorder.ondataavailable = event => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = event => {
        recorder.onstop = null;
        release();
        reject(event.error ?? new Error('视频编码失败。'));
      };
      recorder.onstop = () => {
        release();
        const type = chunks[0]?.type || recorder.mimeType || 'video/webm';
        const video = new Blob(chunks, { type });
        if (!video.size) {
          reject(new Error('录制结束，浏览器没有生成视频数据。'));
          return;
        }
        const href = URL.createObjectURL(video);
        const link = document.createElement('a');
        link.href = href;
        link.download = `星光绘树-${Date.now()}.${type.startsWith('video/mp4') ? 'mp4' : 'webm'}`;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(href), 30_000);
        resolve(video);
      };
    });
    recorder.start(250);
    return {
      finished,
      requestFrame() {
        stream.getVideoTracks()[0]?.requestFrame?.();
      },
      stop() {
        if (recorder.state !== 'inactive') recorder.stop();
        return finished;
      },
    };
  } catch (error) {
    release();
    throw error;
  }
}
