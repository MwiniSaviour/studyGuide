# Note image and panel polish

Date: 2026-12-08
Status: Approved for implementation

## Problem

Inline note images render larger than the panel and do not scale with it. Clicking an image does nothing. When the Notes or Ask AI panel is widened, the reading progress strip overflows its stage and the PDF is visually clipped. In the rich note editor, Ctrl+Z/Ctrl+Shift+Z can delete large edits because the editor's `innerHTML` is rewritten after its own onChange-commit round trip.

## Goals

- Inline note images fit the note width, scale with panel resizing, and open in a large view on click.
- The large view has Close and Remove image controls; removal updates the note immediately.
- Panel widths clamp to leave a usable reading stage, and reading-progress metadata hides progressively instead of overflowing.
- Contenteditable keyboard undo/redo behaves normally and does not delete unrelated content.

## Non-goals

- No image crop/resize handles inside the note body.
- No change to PDF annotation undo or global app undo.
- No redesign of the Notes panel or Ask AI panel.

## Decisions

1. **Image sizing:** keep the inserted `<img class="note-inline-image">` as a block at the caret; CSS uses `max-width: 100%`, `width: auto`, `height: auto`, and `object-fit: contain`, so it follows the panel width without a fixed cap.
2. **Large view:** a portal `NoteImageLightbox` renders the clicked image with Close and Remove image buttons, Escape/backdrop close, and a focus label. Remove calls a callback supplied by the editor that deletes that exact image node and commits the note.
3. **Panel layout:** apply clamped effective widths in App from window size, and CSS `max-width` guards on sidebar/AI panel. Keep `.stage` with `min-width: 0` and make reading-progress a container-aware strip.
4. **Reading progress:** mark each metric with a `data-progress` key; container queries hide Standard, Target, Average, and Rate in sequence as the stage narrows. Text spans ellipsize; no overlay beyond the stage.
5. **Undo/redo:** track the last HTML emitted by the editor. The html prop effect only writes `innerHTML` when the incoming html differs from that emitted value, so the browser's native contenteditable undo stack survives the parent state round trip.

## Verification

- Typecheck, targeted Vitest, build.
- Impeccable detect on `NotesPanel.tsx`, `ReadingProgress.tsx`, `styles.css`, `reading-tools.css`.
- Manual launch of installed build confirms a visible window.
