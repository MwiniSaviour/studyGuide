import { describe, expect, it } from "vitest";
import {
  absoluteFloor,
  createVad,
  floorMultiplier,
  maxTurnMs,
  minSpeechMs,
  preSpeechMs,
  silenceMs,
} from "./vad";

const STEP = 10;

function frames(from: number, to: number, rms: number) {
  const out = [];
  for (let at = from; at <= to; at += STEP) out.push({ rms, at });
  return out;
}

function collect(vad: ReturnType<typeof createVad>, batch: Array<{ rms: number; at: number }>) {
  return batch.map(frame => vad.push(frame));
}

describe("VAD constants", () => {
  it("keeps the Mark-LVIII turn-taking values", () => {
    expect(minSpeechMs).toBe(250);
    expect(silenceMs).toBe(700);
    expect(maxTurnMs).toBe(30000);
    expect(preSpeechMs).toBe(300);
    expect(absoluteFloor).toBe(0.006);
    expect(floorMultiplier).toBe(3.5);
  });
});

describe("createVad", () => {
  it("starts only after a burst at least 250 ms long", () => {
    const vad = createVad();
    collect(vad, frames(0, 100, 0));
    const results = collect(vad, frames(110, 360, 0.1));
    const starts = results.filter(result => result.reason === "start");
    expect(starts).toHaveLength(1);
    expect(results.at(-1)?.state).toBe("speech");
  });

  it("drops speech fragments shorter than 250 ms", () => {
    const vad = createVad();
    collect(vad, frames(0, 100, 0));
    const short = collect(vad, frames(110, 190, 0.1));
    expect(short.every(result => result.state === "silence")).toBe(true);
    expect(short.every(result => result.reason !== "start")).toBe(true);

    const drop = vad.push({ rms: 0, at: 200 });
    expect(drop).toEqual({ state: "silence", reason: "short" });

    collect(vad, frames(210, 300, 0));
    const long = collect(vad, frames(310, 600, 0.1));
    expect(long.some(result => result.reason === "start")).toBe(true);
  });

  it("does not let one loud frame raise the threshold past the next sentence", () => {
    const vad = createVad();
    collect(vad, frames(0, 100, 0));
    vad.push({ rms: 0.5, at: 110 });
    const results = collect(vad, frames(120, 360, 0.05));
    expect(results.some(result => result.reason === "start")).toBe(true);
  });

  it("never treats room hiss above a near-zero floor as speech", () => {
    const vad = createVad();
    const results = collect(vad, frames(0, 1000, 0.001));
    expect(results.every(result => result.state === "silence")).toBe(true);
    expect(results.every(result => result.reason !== "start")).toBe(true);
  });

  it("ends the turn after 700 ms of quiet", () => {
    const vad = createVad();
    collect(vad, frames(0, 100, 0));
    expect(collect(vad, frames(110, 400, 0.1)).some(r => r.reason === "start")).toBe(true);
    const quiet = collect(vad, frames(410, 1200, 0));
    const ends = quiet.filter(result => result.reason === "end");
    expect(ends).toHaveLength(1);
    expect(quiet.at(-1)?.state).toBe("silence");
  });

  it("ends a runaway turn at 30 seconds", () => {
    const vad = createVad();
    collect(vad, frames(0, 100, 0));
    collect(vad, frames(110, 400, 0.1));
    const long: Array<{ rms: number; at: number }> = [];
    for (let at = 410; at <= 30_500; at += STEP) {
      long.push({ rms: at % 20 === 0 ? 0.01 : 0.2, at });
    }
    const results = collect(vad, long);
    expect(results.some(result => result.reason === "max-turn")).toBe(true);
    expect(results.at(-1)?.state).toBe("silence");
  });

  it("reset clears the speech state and the learned floor", () => {
    const vad = createVad();
    collect(vad, frames(0, 100, 0));
    expect(collect(vad, frames(110, 400, 0.1)).some(r => r.reason === "start")).toBe(true);

    vad.reset();
    expect(vad.push({ rms: 0.1, at: 0 })).toEqual({ state: "silence" });
    expect(collect(vad, frames(10, 60, 0.1)).every(r => r.state === "silence")).toBe(true);
    collect(vad, frames(70, 150, 0));
    expect(collect(vad, frames(160, 450, 0.1)).some(r => r.reason === "start")).toBe(true);
  });
});
