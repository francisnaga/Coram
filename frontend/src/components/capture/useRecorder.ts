'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

// Keeps a recording under the API's 4 MB limit even where the bitrate setting is ignored.
const MAX_SECONDS = 4 * 60;

export function useRecorder(onDone: (audio: Blob) => void, onError: (message: string) => void) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const stopRef = useRef<((keep: boolean) => void) | null>(null);
  const starting = useRef(false);
  const alive = useRef(true);

  const start = useCallback(async () => {
    if (stopRef.current || starting.current) return;
    starting.current = true;
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // The page may have been left while the permission prompt was open.
      if (!alive.current) return stream.getTracks().forEach((t) => t.stop());
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 });
      const chunks: Blob[] = [];

      // Live input level, so a muted or blocked microphone is obvious.
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const began = Date.now();
      const timer = window.setInterval(() => {
        analyser.getByteTimeDomainData(samples);
        setLevel(Math.min(1, samples.reduce((max, v) => Math.max(max, Math.abs(v - 128)), 0) / 64));
        const elapsed = Math.floor((Date.now() - began) / 1000);
        setSeconds(elapsed);
        if (elapsed >= MAX_SECONDS) stopRef.current?.(true);
      }, 100);

      let keep = true;
      recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      recorder.onstop = () => {
        window.clearInterval(timer);
        stream!.getTracks().forEach((t) => t.stop());
        void context.close();
        stopRef.current = null;
        setRecording(false); setSeconds(0); setLevel(0);
        if (keep && chunks.length) onDone(new Blob(chunks, { type: recorder.mimeType.split(';')[0] }));
      };
      stopRef.current = (save) => { keep = save; if (recorder.state !== 'inactive') recorder.stop(); };
      recorder.start(1000);
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      onError('The microphone is blocked. Allow it for this site in your browser settings.');
    } finally {
      starting.current = false;
    }
  }, [onDone, onError]);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; stopRef.current?.(false); };
  }, []);

  return { recording, seconds, level, start, stop: () => stopRef.current?.(true), cancel: () => stopRef.current?.(false) };
}
