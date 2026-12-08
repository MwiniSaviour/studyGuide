import { createVad, maxTurnMs, minSpeechMs, preSpeechMs, silenceMs as endpointMs } from "./voice/vad";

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

export const VAD_MIN_SPEECH_MS = minSpeechMs;
export const VAD_ENDPOINT_MS = endpointMs;
export const VAD_MAX_MS = maxTurnMs;
export const VAD_PREBUFFER_MS = preSpeechMs;
export const VAD_LEVEL_INTERVAL_MS = 100;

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

/** Records mono PCM, keeps 300 ms before speech starts and drops fragments under 250 ms. */
export async function startVoiceRecording({ deviceId, onLevel, onSilence, silenceMs: endpoint }: RecordingOptions): Promise<VoiceRecording> {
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
  const vad = createVad({ silenceMs: endpoint });
  const preBuffer: Float32Array[] = [];
  const speech: Float32Array[] = [];
  let capturing = false;
  let finished = false;
  let stopped = false;
  let lastLevelAt = -Infinity;
  let preSamples = 0;
  let stopPromise: Promise<Blob> | null = null;
  const maxPreSamples = VAD_PREBUFFER_MS / 1000 * context.sampleRate;

  const cleanup = () => {
    if (stopped) return;
    stopped = true;
    processor.disconnect();
    source.disconnect();
    silence.disconnect();
    stream.getTracks().forEach(track => track.stop());
  };

  const endTurn = (reason?: string) => {
    if (reason === "short" || reason === "max-turn") {
      speech.length = 0;
      capturing = false;
      return;
    }
    if (!capturing) return;
    finished = true;
    onSilence?.();
  };

  processor.onaudioprocess = event => {
    if (stopped || finished) return;
    const data = new Float32Array(event.inputBuffer.getChannelData(0));
    let energy = 0;
    for (let i = 0; i < data.length; i++) energy += data[i] * data[i];
    const rms = Math.sqrt(energy / data.length);
    const now = performance.now();
    if (now - lastLevelAt >= VAD_LEVEL_INTERVAL_MS) {
      lastLevelAt = now;
      onLevel?.(Math.min(1, rms * 12));
    }
    const result = vad.push({ rms, at: now });
    if (result.state === "speech") {
      if (!capturing && result.reason === "start") {
        capturing = true;
        speech.push(...preBuffer);
        preBuffer.length = 0;
        preSamples = 0;
      }
      if (capturing) speech.push(data);
    } else {
      if (result.reason) endTurn(result.reason);
      if (!capturing && !finished) {
        preBuffer.push(data);
        preSamples += data.length;
        while (preBuffer.length > 1 && preSamples - preBuffer[0].length >= maxPreSamples) {
          preSamples -= preBuffer.shift()!.length;
        }
      }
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
        const chunks = speech.length ? speech : [];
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
