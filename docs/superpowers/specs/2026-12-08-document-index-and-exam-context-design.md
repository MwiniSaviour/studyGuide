# Document index and exam context fixes

Date: 2026-12-08
Status: Approved for implementation

## Problems

- Exam generation with the bundled model fails at HTTP 400: a 5,717-token request exceeds the 4,096-token runtime context, even with only two selected pages.
- The parser trusts the model's declared `blueprint`; stale counts produce "The blueprint count for objective does not match the questions."
- Every AI task re-derives context from raw text. There is no durable, background document index to retrieve a compact evidence pack.

## Decisions

- Add a deterministic document index built in the background and stored in IndexedDB. No separate ML/embedding service in this change.
- Retrieve a token-bounded evidence pack per task; do not send raw full-document text.
- Derive exam blueprint/section counts from parsed questions; treat model blueprints as advisory only.
- Size local runtime contexts per model tier and reserve output tokens when building prompts.

## Index contract

New `src/documentIndex.ts`:

```ts
interface IndexedChunk { id: string; page: number; text: string; tokens: number; terms: string[]; cues: string[]; }
interface IndexedPage { page: number; chars: number; tokens: number; summary: string; terms: string[]; cues: string[]; }
interface DocumentIndex { docId: string; version: number; builtAt: number; pageCount: number; pages: IndexedPage[]; chunks: IndexedChunk[]; termFreq: Record<string, number>; }
function buildDocumentIndex(input: { docId: string; text: string; pageCount: number }): DocumentIndex;
function retrieveIndexedContext(index: DocumentIndex, query: string, options: { maxChars: number; pages?: number[] }): { text: string; pages: number[]; tokens: number; chunks: number; };
function indexTokenEstimate(text: string): number; // chars / 4, rounded up
```

- Split `[Page N]` blocks into sentence-safe chunks (~900 chars) with stable page/offset metadata.
- Compute term frequencies (stopword-filtered), page summaries, key terms, and exam cue flags (`define`, `explain`, `describe`, `compare`, `calculate`, `state`, `list`, `draw`, `discuss`, `why`, `how`, `formula`, `law`, `theorem`).
- Retrieval scores chunks with query-term overlap, cue weight, and selected-page preference; returns only enough chunks to fit `maxChars`, in page order, with `[Page N]` markers.
- New `src/documentIndexStore.ts`: IndexedDB store `docIndex`, `getDocumentIndex(docId)` / `saveDocumentIndex(docId,index,generation)` with the same generation guard as notes.

## Exam/context fixes

- `src/AiPanel.tsx`: after a document loads, build or load the index off the main path; use `retrieveIndexedContext` for chat and exam generation; pass selected pages as the preferred pages.
- `src/StudyTools.tsx`: no direct index work; exam generation continues through `onGenerateTest`.
- `src/examSchema.ts`: derive `counts` from parsed questions; ignore `object.blueprint` for validation; keep it only as a warning note if supplied and different.
- `electron/ai-prompt.cjs`: exam instructions tell the model to omit `blueprint`; section counts are derived by the app.
- `electron/model-catalog.cjs`: context sizes 8192 (1.7B), 12288 (4B), 16384 (8B).
- `electron/local-runtime.cjs`: reserve at least one-third of context for output; `maxChars = (contextTokens - budget) * 4`; cap explicit highlights to the same budget.
- `src/AiPanel.tsx` exam options: pass an 8192 context window for local/bundled exam generation so two pages plus rules fit.
- Keep output-token budgets and the truncation message from the previous spec.

## Tests

- Index build/retrieval: page parsing, chunk boundaries, token estimates, cue detection, selected-page preference, maxChars enforcement, IDB round-trip.
- Exam parser: derived blueprint matches questions even when model blueprint is wrong/missing; section counts/total marks derived.
- Local runtime: prompt budget keeps input+output within context; exam with two pages no longer exceeds 4096/8192.
- Integration: AiPanel uses index for exam/chat context; background build does not block rendering.
- `npx tsc --noEmit`, focused vitest, full vitest, then rebuild/install.

## Implementation split

- **A — index core/storage:** `src/documentIndex.ts`, `src/documentIndexStore.ts`, `src/documentIndex.test.ts`, `src/documentIndexStore.test.ts`.
- **B — integration/context:** `src/AiPanel.tsx`, `src/AiPanel.test.ts`, `src/assistantContext.ts`, `src/assistantContext.test.ts`, `electron/model-catalog.cjs`, `electron/local-runtime.cjs`, `electron/ai.cjs`, scripts/ai-local.test.ts.
- **C — exam schema/prompt:** `src/examSchema.ts`, `src/examSchema.test.ts`, `electron/ai-prompt.cjs`, `scripts/test-exam-generation.mjs`, `scripts/ai-prompt.test.ts`.

No shared files. User-owned changes must not be touched.
