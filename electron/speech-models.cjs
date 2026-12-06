const MODELS = {
  asr: {
    id: "qwen3-asr-0.6b-q8",
    name: "Qwen3-ASR 0.6B",
    contextTokens: 4096,
    license: "Apache-2.0",
    source: "https://huggingface.co/ggml-org/Qwen3-ASR-0.6B-GGUF",
    runtime: { model: "qwen3-asr-0.6b-q8", mmproj: "qwen3-asr-0.6b-mmproj-q8" },
    files: [
      {
        id: "qwen3-asr-0.6b-q8",
        sizeBytes: 804749536,
        sha256: "05c9e10cecb37f6fc0cac0e786195dba82f12c15021f0b8a09473dbf3b6f090d",
        url: "https://huggingface.co/ggml-org/Qwen3-ASR-0.6B-GGUF/resolve/main/Qwen3-ASR-0.6B-Q8_0.gguf",
      },
      {
        id: "qwen3-asr-0.6b-mmproj-q8",
        sizeBytes: 214392544,
        sha256: "3b5e371a03e7d14bc1b5a66f38ff3c5eec3a99b3f96deb72b3814da9adafb16d",
        url: "https://huggingface.co/ggml-org/Qwen3-ASR-0.6B-GGUF/resolve/main/mmproj-Qwen3-ASR-0.6B-Q8_0.gguf",
      },
    ],
  },
  tts: {
    id: "kokoro-82m-q8",
    name: "Kokoro 82M",
    contextTokens: 2048,
    license: "Apache-2.0",
    source: "https://huggingface.co/ggml-org/Kokoro-82M-GGUF",
    runtime: { model: "kokoro-82m", mmproj: "kokoro-82m-mmproj" },
    files: [
      {
        id: "kokoro-82m",
        sizeBytes: 61774240,
        sha256: "be19298184f1a2577eb20e4689f1e2b315cbf474c39e113f192991fef3c85c6e",
        url: "https://huggingface.co/ggml-org/Kokoro-82M-GGUF/resolve/main/Kokoro-82M-F32.gguf",
      },
      {
        id: "kokoro-82m-mmproj",
        sizeBytes: 208456512,
        sha256: "071d20f53b7c5d64b08a24bff5dfb77c2ea0df843a7c6c2356998a735ec6929d",
        url: "https://huggingface.co/ggml-org/Kokoro-82M-GGUF/resolve/main/mmproj-Kokoro-82M-F16.gguf",
      },
    ],
  },
};

function speechModel(kind) {
  return MODELS[kind] ?? null;
}

function speechFiles(kind) {
  return speechModel(kind)?.files ?? [];
}

function totalBytes(kind) {
  return speechFiles(kind).reduce((sum, file) => sum + file.sizeBytes, 0);
}

module.exports = { speechModel, speechFiles, totalBytes };


