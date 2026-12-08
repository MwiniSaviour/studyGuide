export const minSpeechMs = 250;
export const silenceMs = 1400;
export const maxTurnMs = 30_000;
export const preSpeechMs = 300;
export const absoluteFloor = 0.006;
export const floorMultiplier = 3.5;
export const hangMultiplier = 2;

const slowUp = 0.002;

export interface VadFrame {
  rms: number;
  at: number;
}

export interface VadOptions {
  silenceMs?: number;
}

export type VadState = "silence" | "speech";
export type VadReason = "start" | "end" | "max-turn" | "short";

export interface VadResult {
  state: VadState;
  reason?: VadReason;
}

export interface Vad {
  push(frame: VadFrame): VadResult;
  reset(): void;
}

const speechThreshold = (level: number) => Math.max(level * floorMultiplier, absoluteFloor);
const hangThreshold = (level: number) => Math.max(level * hangMultiplier, absoluteFloor);

export function createVad(options: VadOptions = {}): Vad {
  const configured = options.silenceMs;
  const endpointMs =
    typeof configured === "number" && Number.isFinite(configured) && configured > 0 ? configured : silenceMs;
  let floor = absoluteFloor;
  let hangFloor = absoluteFloor;
  let speechMs = 0;
  let quietMs = 0;
  let started = false;
  let startedAt = 0;
  let lastAt: number | null = null;

  const reset = () => {
    floor = absoluteFloor;
    hangFloor = absoluteFloor;
    speechMs = 0;
    quietMs = 0;
    started = false;
    startedAt = 0;
    lastAt = null;
  };

  return {
    push(frame) {
      const at = Number.isFinite(frame.at) ? frame.at : 0;
      const elapsed = lastAt === null ? 0 : Math.max(0, at - lastAt);
      lastAt = at;
      const rms = Number.isFinite(frame.rms) ? Math.max(0, frame.rms) : 0;

      if (rms < floor) floor = rms;
      else floor += (rms - floor) * slowUp;

      if (!started) {
        if (rms >= speechThreshold(floor)) {
          speechMs += elapsed;
          if (speechMs >= minSpeechMs) {
            started = true;
            startedAt = at;
            hangFloor = floor;
            quietMs = 0;
            return { state: "speech", reason: "start" };
          }
          return { state: "silence" };
        }
        const dropped = speechMs > 0;
        speechMs = 0;
        return dropped ? { state: "silence", reason: "short" } : { state: "silence" };
      }

      // The hang floor only follows the noise down during a turn; a slow-up would otherwise
      // chase trailing syllables and cut them off while the speaker is still talking.
      hangFloor = Math.min(hangFloor, floor);
      if (rms >= hangThreshold(hangFloor)) {
        quietMs = 0;
        speechMs += elapsed;
      } else {
        quietMs += elapsed;
      }

      if (at - startedAt >= maxTurnMs) {
        reset();
        return { state: "silence", reason: "max-turn" };
      }
      if (quietMs >= endpointMs) {
        reset();
        return { state: "silence", reason: "end" };
      }
      return { state: "speech" };
    },
    reset,
  };
}
