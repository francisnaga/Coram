/**
 * Turn any recording the phone can play into small 16 kHz mono WAV pieces,
 * so long files fit the upload limit and are transcribed one piece at a time.
 */
const RATE = 16_000;
const PIECE = 110 * RATE; // about 3.5 MB each
export const MAX_MINUTES = 30;

const wav = (samples: Float32Array) => {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, value: string) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return new Blob([view.buffer], { type: 'audio/wav' });
};

export async function splitAudio(file: File): Promise<Blob[]> {
  if (file.size > 80 * 1024 * 1024) throw new Error('That file is too large. Send a recording under 80 MB.');
  const context = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await context.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error('This phone cannot open that audio file. Try MP3, M4A or WAV.');
  } finally {
    void context.close();
  }
  if (decoded.duration > MAX_MINUTES * 60) throw new Error(`Recordings can be up to ${MAX_MINUTES} minutes. Split this one and send the parts.`);
  const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * RATE), RATE);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const samples = (await offline.startRendering()).getChannelData(0);
  return Array.from({ length: Math.ceil(samples.length / PIECE) }, (_, i) => wav(samples.subarray(i * PIECE, (i + 1) * PIECE)));
}
