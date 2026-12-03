export interface VoiceModel { id: string; kind: "tts" | "stt"; paramsB: number }

export function selectVoiceModels(ramGb: number): { tts: VoiceModel; stt: VoiceModel } {
  const roomy = ramGb >= 8;
  return {
    tts: roomy ? { id: "kokoro:82m", kind: "tts", paramsB: 0.082 } : { id: "phonon:31m", kind: "tts", paramsB: 0.031 },
    stt: roomy ? { id: "parakeet:0.6b", kind: "stt", paramsB: 0.6 } : { id: "whisper:tiny", kind: "stt", paramsB: 0.039 },
  };
}

export interface ReadingChunk { page: number; text: string }

export function readingChunks(text: string, maxChars = 400): ReadingChunk[] {
  const limit = Math.max(1, Math.floor(maxChars));
  const matches = [...text.matchAll(/\[Page (\d+)\]\n/g)];
  const blocks = matches.map((match, index) => ({
    page: Number(match[1]),
    text: text.slice(match.index + match[0].length, index + 1 < matches.length ? matches[index + 1].index : text.length),
  }));
  const source = blocks.length ? blocks : [{ page: 1, text }];
  const chunks: ReadingChunk[] = [];
  for (const block of source) {
    const sentences = block.text.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+/).filter(Boolean);
    for (const sentence of sentences) {
      let line = "";
      for (const word of sentence.split(" ")) {
        let part = word;
        while (part.length > limit) {
          if (line) {
            chunks.push({ page: block.page, text: line });
            line = "";
          }
          chunks.push({ page: block.page, text: part.slice(0, limit) });
          part = part.slice(limit);
        }
        if (!part) continue;
        if (line && (line + " " + part).length > limit) {
          chunks.push({ page: block.page, text: line });
          line = "";
        }
        line = line ? `${line} ${part}` : part;
      }
      if (line) chunks.push({ page: block.page, text: line });
    }
  }
  return chunks;
}
