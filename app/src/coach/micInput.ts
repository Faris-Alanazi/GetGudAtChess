// The microphone for a call: loudness frames for the voice detector (Web Audio, no network)
// and recordings of what the player says (MediaRecorder). Browser only.
import { VAD, rms } from './voiceDetector';
import type { Mic } from './callController';

export async function openMic(onLevel: (level: number) => void, frameMs: number = VAD.FRAME_MS): Promise<Mic> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw Object.assign(new Error('This browser has no microphone access.'), { name: 'NotFoundError' });
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error('This browser cannot measure sound.');
  }
  const ctx = new Ctx();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024; // about 21 ms of sound at 48 kHz: one frame
  source.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  const timer = window.setInterval(() => {
    analyser.getFloatTimeDomainData(buf);
    onLevel(rms(buf));
  }, frameMs);
  void ctx.resume().catch(() => {});

  const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
  let rec: MediaRecorder | null = null;
  let chunks: Blob[] = [];

  const mic: Mic = {
    startRecording() {
      if (rec && rec.state !== 'inactive') return;
      chunks = [];
      rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.start();
    },
    stopRecording() {
      return new Promise<Blob>((resolve) => {
        const r = rec;
        rec = null;
        if (!r || r.state === 'inactive') return resolve(new Blob(chunks, { type: (type ?? 'audio/webm').split(';')[0] }));
        r.onstop = () => resolve(new Blob(chunks, { type: (r.mimeType || 'audio/webm').split(';')[0] }));
        r.stop();
      });
    },
    discardRecording() {
      const r = rec;
      rec = null;
      chunks = [];
      if (r && r.state !== 'inactive') {
        r.ondataavailable = null;
        r.stop();
      }
    },
    close() {
      window.clearInterval(timer);
      mic.discardRecording();
      try {
        source.disconnect();
      } catch {
        /* fine */
      }
      void ctx.close().catch(() => {});
      stream.getTracks().forEach((t) => t.stop());
    },
  };
  return mic;
}
