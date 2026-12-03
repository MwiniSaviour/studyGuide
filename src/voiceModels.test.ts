import { describe, expect, it } from "vitest";
import { readingChunks, selectVoiceModels } from "./voiceModels";

describe("voice model selection", () => {
  it("uses the smallest local models on low-memory devices", () => {
    const small = selectVoiceModels(4);
    expect(small.tts.id).toBe("phonon:31m");
    expect(small.stt.id).toBe("whisper:tiny");
  });

  it("uses higher-quality compact models when memory allows", () => {
    const large = selectVoiceModels(8);
    expect(large.tts.id).toBe("kokoro:82m");
    expect(large.stt.id).toBe("parakeet:0.6b");
  });
});

describe("reading chunks", () => {
  it("splits page text into speakable sentences with page numbers", () => {
    const chunks = readingChunks("[Page 1]\nA cell is small. It holds life.\n[Page 2]\nWater is vital.", 120);
    expect(chunks).toEqual([
      { page: 1, text: "A cell is small." },
      { page: 1, text: "It holds life." },
      { page: 2, text: "Water is vital." },
    ]);
  });

  it("caps very long sentences instead of buffering them whole", () => {
    const chunks = readingChunks("[Page 1]\n" + "word ".repeat(100), 80);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every(chunk => chunk.text.length <= 80)).toBe(true);
  });

  it("splits a single word longer than the limit", () => {
    const chunks = readingChunks("[Page 1]\n" + "x".repeat(250), 80);
    expect(chunks.map(chunk => chunk.text.length)).toEqual([80, 80, 80, 10]);
  });

  it("returns no chunks for an empty document", () => {
    expect(readingChunks("[Page 1]\n   \n\n")).toEqual([]);
  });
});
