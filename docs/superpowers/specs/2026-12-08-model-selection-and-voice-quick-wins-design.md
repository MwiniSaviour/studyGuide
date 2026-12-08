# Unified model selection and voice quick wins

Date: 2026-12-08
Status: Approved for implementation

## Problems

1. After the default offline model installs, model switching is a no-op. There is no selected-model state in the main process; `offlineModel()` recomputes from RAM on every call, so the runtime never restarts for a different model.
2. The model drawer mixes two disconnected worlds: static `phoneModels.ts` recommendations and a live HF scan whose results can only be passed to `ollama pull`. It appears stale and cannot install a bundled GGUF.
3. Voice chat/readout is slow and unnatural: one-shot ASR after 1400 ms silence, fresh TTS process after the full answer, fixed 400 ms restart, per-word page jumps, no warm-up, no partial transcripts, and no barge-in.

## Decisions

- Unify the picker around the real bundled catalog plus live local/Ollama endpoints. Keep `phoneModels.ts` only as labelled fixed suggestions.
- Persist the selected offline model and make the main process honor it for status, download, remove, and runtime start/restart.
- Keep HF scan live (`cache: "no-store"`) and classify results as Ollama-compatible or bundled-catalog-only; never pretend a raw HF repo ID is an Ollama library model.
- Port Mark-LVIII's *quick wins*, not its full realtime stack: adaptive VAD, warm-up, persistent TTS, sentence-first synthesis during streaming, bounded playback, interim browser transcripts, speech-text cleaning, and page-jump coalescing.
- Defer true barge-in/echo guard and streaming ASR transport until hardware validation.

## IPC contract (additive)

- `offlineCatalog(): Promise<OfflineCatalogModel[]>` with `{ id, name, sizeBytes, contextTokens, description?, installed, selected }`.
- `offlineSelect(id: string): Promise<{ ok: boolean; error?: string }>`; persists selection in userData and restarts runtime if installed.
- `offlineStatus` gains `selectedModel?: string`; existing fields stay.
- `offlineDownload(id?)` keeps existing signature and honors the selected id.
- `hfScan(query)` keeps existing shape but adds `ollamaCompatible: boolean` and uses `cache: "no-store"`.
- `speechWarm(kind?: "asr" | "tts" | "both"): Promise<{ ok: boolean; error?: string }>`.
- `speakText(text)` keeps its signature; backend uses a persistent TTS child.

## Main-process changes

- `model-catalog.cjs`: expose `catalog()` with installed flags and selected id.
- `ai.cjs`: store selected model id in userData; `offlineModel(id?)` resolves explicit id → stored id → RAM default; pass id through status/download/remove/`ensureOfflineRuntime(id)`; bundled ask calls `ensureOfflineRuntime(input.model)` so `modelPath` changes and the restart guard fires.
- `ai.cjs`/`hf.cjs`: live scan with no-store; classify results; `hfPull` rejects raw HF repo IDs for Ollama and directs them to catalog download.
- `speech.cjs`: persistent ASR/TTS children with warm-up, bounded queues, idle retention, and no kill-on-single-error; sentence-sized synthesis via existing `speakText`.

## Renderer changes

- Model drawer loads `offlineCatalog()`; bundled tiles show all catalog entries with installed/selected state; tile click calls `offlineSelect(id)` and `chooseBundledRuntime()`. Ollama tile click also calls `chooseOllamaRuntime()`. Persist `localChoice` with `useSyncExternalStore`.
- HF results retain across drawer reopen, show “live · <time>”, and disable invalid Ollama pulls with a clear reason.
- Clear current conversation generation when model changes.
- `audioRecorder.ts`: adaptive VAD (min 250 ms, endpoint 700 ms, max 30 s, 300 ms pre-buffer, fast-down/slow-up floor), drop <250 ms fragments, throttle level updates.
- `AiPanel.tsx`: interim browser transcripts, sentence accumulation from streaming deltas, enqueue TTS per sentence while LLM streams, `speechWarm()` on voice toggle, unified `stopVoice()` using `speechStop` + audio pause, remove fixed 400 ms loop.
- `ReadingPlayer.tsx`: call `onGoToPage` only on real page changes; coalesce word highlights at chunk boundaries; remove competing timer fallback where real word events exist.
- New `src/voice/sentences.ts`, `src/voice/vad.ts`, `src/voice/speechText.ts` for portable logic from Mark-LVIII.

## Tests

- Main: model selection persistence/restart, catalog installed flags, hfScan no-store/classification, speechWarm/persistent child.
- Renderer: tile click changes outgoing provider/model, Ollama tile switches runtime, interim results, sentence queue, page-jump suppression, VAD constants.
- Contract: `npx tsc --noEmit`, focused vitest, full vitest, then rebuild/install.

## Implementation split

- **A — main process + IPC contract:** `electron/ai.cjs`, `electron/model-catalog.cjs`, `electron/hf.cjs`, `electron/preload.cjs`, `electron/speech.cjs`, `src/desktop.d.ts`, `src/mobileAi.ts`, scripts tests.
- **B — renderer AiPanel + picker + voice UX:** `src/AiPanel.tsx`, `src/ai.ts`, `src/audioRecorder.ts`, `src/ReadingPlayer.tsx`, `src/readingHighlight.ts`, `src/voiceModels.ts`, CSS, renderer tests.
- **C — voice utilities:** new `src/voice/*.ts` and their tests.

No shared files. User-owned changes must not be touched.
