# Reader render stability and saved discussions

Date: 2026-12-07
Status: Approved for implementation

## Problems

1. A PDF page can go black/blank while Ask AI streams a response, especially when the question is not clearly answered in the document. Memory is not the primary suspect.
2. Chats opened from Discuss on highlighted text or an image are not saved correctly, and saved notes have no way to continue the chat.

## Diagnosis

- `documentText` and OCR sessions do not render canvases. The only canvas work near Ask AI is background vision notes (`renderPageImage`) and the new image-crop path (`renderRegion`). Both rasterize a page offscreen on the same live `PDFPageProxy`. pdf.js canvases are opaque, so an invalidated render reads black; night inversion and glass blur over reader chrome amplify it. Silent thumbnail failures leave blank thumbnails.
- Text Discuss from a live selection opens with no saved `Range`; typing collapses the selection, so Save calls `quickHighlight` with `info === null` and creates nothing, yet flashes success.
- `QuickDiscuss.onSave` receives only a concatenated assistant answer; user turns and passage/image context are discarded. Image discussion notes live in the VISION store, are not shown in NotesPanel, and cannot be reopened.

## Fixes

### Render stability

- `src/ImageViewer.tsx`: render only the requested crop using a pdf.js viewport `transform`, cap output at ~12 MP, honor an `AbortSignal`, cancel the render task on abort, and release canvas dimensions.
- `src/visualNotes.ts` and `src/pageOcr.ts`: accept an optional `AbortSignal`; cancel in-flight `page.render()` tasks and zero canvases in `finally`.
- `src/AiPanel.tsx`: own one `AbortController` for idle background vision work; abort it at the start of `send`, on cleanup, and on document change. Do not start offscreen work for a page already rendering in the viewer.
- `src/styles.css` / `src/reading-tools.css`: remove `backdrop-filter` from reader chrome (`.ai-panel`, `.sidebar`, `.study-panel`, `.topbar`, `.ai-foot`, `.notes-panel`) in all themes; keep glass only on library chrome.
- Log thumbnail/render failures instead of silently swallowing them.

### Saved discussions

New `src/discussionNotes.ts`:

```ts
type SavedTurn = { role: "user" | "assistant"; content: string; error?: boolean };
type SavedPassage = {
  text: string; page: number; markId?: string;
  anchor?: { left: number; right: number; top: number; bottom: number };
  range?: unknown; image?: { dataUrl: string; mime: string; pageNumber: number; region: unknown };
  pageText?: string; surroundingText?: string; pageTruncated?: boolean; pageRecognized?: boolean;
};
type SavedDiscussion = {
  id: string; createdAt: number; updatedAt: number;
  passage: SavedPassage; turns: SavedTurn[];
};
```

- Store discussions in `DocNotes.discussions` keyed by id, for both text and image discussions. Keep the old VISION image-note path for legacy data only; new saves use the discussion store.
- Extend `QuickDiscuss.onSave` to pass `{ answer, turns, passage }`. Preserve `onSave(answer)` compatibility for existing tests by adding `onSaveDiscussion`.
- Add `initialTurns?: SavedTurn[]`; when restoring, initialize `messages` from it and skip the auto-ask.
- Capture the live selection `Range` when opening a text Discuss and restore it at Save time before highlighting.
- `NotesPanel` gets a Discussions section and a `Continue` action on each saved discussion. App restores the matching passage/turns in QuickDiscuss.
- Save feedback fires only after persistence succeeds; protected documents skip persistence.
- Include discussions in Markdown/JSON note export.

## Testing

- Crop render asserts small canvas and abort cancellation; background render tests assert abort and canvas release.
- Saved-discussion round-trip through `DocNotes`, full-turn payload from QuickDiscuss, restored history without duplicate auto-ask, and selection-range save success.
- Smoke: open image Ask AI on a scan-heavy page and assert page canvas remains painted after streaming; save/continue a text and an image discussion.

## Implementation split

- **Agent A — render stability:** `src/ImageViewer.tsx`, `src/visualNotes.ts`, `src/pageOcr.ts`, `src/AiPanel.tsx`, `src/reading-tools.css`, `src/styles.css`, plus their focused tests.
- **Agent B — saved discussions:** `src/discussionNotes.ts` (new), `src/quickDiscuss.tsx`, `src/NotesPanel.tsx`, `src/App.tsx`, `src/markup.ts`, `src/recent.ts`, `src/noteExport.ts`, plus focused tests.

No shared files. User-owned changes were committed as `a541f49` before this work.
