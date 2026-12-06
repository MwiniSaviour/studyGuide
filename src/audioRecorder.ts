export interface VoiceRecording {
  stop(): Promise<Blob>;
  cancel(): void;
}

export interface RecordingOptions {
  deviceId?: string;
  onLevel?: (level: number) => void;
  onSilence?: () => void;
  silenceMs?: number;
}

function wavBlob(chunks: Float32Array[], sampleRate: number) {
  const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const buffer = new ArrayBuffer(44 + length * 2);
  const view = new DataView(buffer);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + length * 2, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, length * 2, true);
  let offset = 44;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const value = Math.max(-1, Math.min(1, chunk[i]));
      view.setInt16(offset, value < 0 ? value * 0x8000 : value * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([buffer], { type: "audio/wav" });
}

/** Records mono PCM and returns a WAV file, so the local speech model can read it. */
export async function startVoiceRecording({ deviceId, onLevel, onSilence, silenceMs = 1_400 }: RecordingOptions): Promise<VoiceRecording> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Microphone access isn't available here.");
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
  const context = new AudioContext();
  if (context.state === "suspended") await context.resume().catch(() => {});
  const source = context.createMediaStreamSource(stream);
  const processor = context.createScriptProcessor(4096, 1, 1);
  const silence = context.createGain();
  silence.gain.value = 0;
  const chunks: Float32Array[] = [];
  let lastVoice = 0;
  let heard = false;
  let stopped = false;
  let stopPromise: Promise<Blob> | null = null;

  const cleanup = () => {
    if (stopped) return;
    stopped = true;
    processor.disconnect();
    source.disconnect();
    silence.disconnect();
    stream.getTracks().forEach(track => track.stop());
  };

  processor.onaudioprocess = event => {
    if (stopped) return;
    const data = event.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(data));
    let energy = 0;
    for (let i = 0; i < data.length; i++) energy += data[i] * data[i];
    const level = Math.min(1, Math.sqrt(energy / data.length) * 12);
    onLevel?.(level);
    const now = performance.now();
    if (level > 0.035) { heard = true; lastVoice = now; }
    if (heard && now - lastVoice > silenceMs) {
      heard = false;
      onSilence?.();
    }
  };

  source.connect(processor);
  processor.connect(silence);
  silence.connect(context.destination);

  return {
    stop() {
      if (stopPromise) return stopPromise;
      stopPromise = (async () => {
        cleanup();
        const rate = context.sampleRate;
        await context.close().catch(() => {});
        return wavBlob(chunks, rate);
      })();
      return stopPromise;
    },
    cancel() {
      cleanup();
      void context.close().catch(() => {});
    },
  };
}
