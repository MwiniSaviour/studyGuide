import { describe, expect, it } from "vitest";
import { SentenceSplitter, speakableText } from "./sentences";

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function splits(text: string, random: () => number): string[] {
  const count = 1 + Math.floor(random() * 8);
  const cuts = Array.from({ length: count }, () => 1 + Math.floor(random() * (text.length - 1)));
  const boundaries = [0, ...cuts.sort((a, b) => a - b), text.length];
  return boundaries.slice(1).map((end, i) => text.slice(boundaries[i], end));
}

function run(chunks: string[]): string[] {
  const splitter = new SentenceSplitter();
  const out: string[] = [];
  for (const chunk of chunks) out.push(...splitter.feed(chunk));
  out.push(...splitter.flush());
  return out;
}

describe("SentenceSplitter", () => {
  it("splits Latin punctuation only when whitespace follows, so versions survive", () => {
    const splitter = new SentenceSplitter();
    expect(splitter.feed("Version 16.2 is ready. Next item! ")).toEqual([
      "Version 16.2 is ready.",
    ]);
    expect(splitter.feed("More text. ")).toEqual(["Next item!"]);
    expect(splitter.flush()).toEqual(["More text."]);
  });

  it("holds an unpunctuated tail until flush", () => {
    const splitter = new SentenceSplitter();
    expect(splitter.feed("Wait for it")).toEqual([]);
    expect(splitter.flush()).toEqual(["Wait for it"]);
  });

  it("splits CJK, Arabic and Devanagari stops without requiring whitespace", () => {
    expect(run(["日本語も大丈夫です。中文也没问题。"])).toEqual([
      "日本語も大丈夫です。",
      "中文也没问题。",
    ]);
    expect(run(["كل شيء يعمل. सब कुछ ठीक है।"])).toEqual([
      "كل شيء يعمل.",
      "सब कुछ ठीक है।",
    ]);
  });

  it("releases a long unpunctuated buffer at the last space before 320 characters", () => {
    const long = `${"x".repeat(310)} ${"y".repeat(25)}`;
    expect(long.length).toBe(336);
    const splitter = new SentenceSplitter();
    expect(splitter.feed(long)).toEqual(["x".repeat(310)]);
    expect(splitter.flush()).toEqual(["y".repeat(25)]);
  });

  it("keeps a long word intact when the 320 character fallback has no space", () => {
    const word = "z".repeat(400);
    expect(run([word])).toEqual([word]);
  });

  it("removes think tags split across chunks and keeps only the visible text", () => {
    expect(
      run(["<thi", "nk>x", "</thi", "nk>", "Visible."]),
    ).toEqual(["Visible."]);
  });

  it("removes think tags streaming one character at a time", () => {
    const text = "<think>hidden reasoning, at some length</think>Only this is spoken.";
    expect(run([...text])).toEqual(["Only this is spoken."]);
  });

  it("produces the same sentences over 200 random chunk splits", () => {
    const random = seededRandom(20261208);
    const thought = "<think>hidden reasoning, at some length</think>";
    const reply = `${thought}Hello! How can I help you today? Bir de Türkçe.`;
    const expected = ["Hello!", "How can I help you today?", "Bir de Türkçe."];

    for (let i = 0; i < 200; i++) {
      expect(run(splits(reply, random))).toEqual(expected);
    }
  });

  it("drops an unterminated think block", () => {
    expect(run(["<think>never finished..."])).toEqual([]);
  });

  it("cleans currency, math and symbols in streamed sentences", () => {
    expect(run(["Costs $5 & more #2. Next."])).toEqual([
      "Costs 5 dollars and more number 2.",
      "Next.",
    ]);
  });
});

describe("speakableText", () => {
  it("removes emoji without eating multilingual text", () => {
    expect(speakableText("How can I help? 😊")).toBe("How can I help?");
    expect(speakableText("Tamam ✅ hazırım 🚀")).toBe("Tamam hazırım");
    for (const text of [
      "日本語も大丈夫です。",
      "中文也没问题。",
      "한국어도 괜찮습니다.",
      "Всё работает нормально.",
      "كل شيء يعمل بشكل جيد.",
      "सब कुछ ठीक काम कर रहा है।",
      "Version 16.2 is ready. 😊",
    ]) {
      expect(speakableText(text)).toBe(text.replace(/ 😊$/, ""));
    }
  });

  it("speaks currency, math and symbols without a raw dollar sign", () => {
    expect(speakableText("Only $5")).toBe("Only 5 dollars");
    expect(speakableText("$x^2$")).toBe("x squared");
    expect(speakableText("\\(\\frac{1}{2}\\)")).toBe("1 over 2");
    expect(speakableText("a & b #1")).toBe("a and b number 1");
    expect(speakableText("no dollar $ here")).toBe("no dollar here");
  });
});
