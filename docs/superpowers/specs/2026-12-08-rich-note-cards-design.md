# Rich note cards

Date: 2026-12-08
Status: Approved for implementation

## Problem

The document-level note is a free textarea outside the card system. Pasted/dropped images are appended as thumbnails below the note instead of appearing where the user inserted them. Notes have no inline formatting and new cards always say “Note”.

## Goals

- Make the document-level note an ordinary collapsible card, identical in shape to notes added with `+`.
- Store note bodies as sanitized HTML with inline images at the insertion point.
- Provide a minimal inline toolbar for bold, underline, highlight, larger text, and smaller text, with keyboard shortcuts.
- Derive a new note’s title from the first line of its body; clicking the title edits it manually.
- Persist rich bodies and titles across reload and include them in Markdown/JSON exports.
- Keep the Notes panel visually quiet: one list of cards, no separate document note box, no thumbnail strip.

## Non-goals

- No full word-processor: no tables, columns, lists, image resizing handles, or theme picker.
- No change to saved discussions or chat notes.
- No HTML from arbitrary files: only user typing/paste/drop in the editor and sanitized stored HTML.

## Decisions

1. **Rich note model:** add `html` and plain `text` to standalone notes and mark notes; keep legacy `note`/`noteImages` readable and migrate them into HTML on load.
2. **Default note card:** render `state.noteHtml/state.note` as the first card with id `doc`, title derived from its first line (fallback “Note”), and the same three actions as other note cards. `+` adds a new standalone card on the current page.
3. **Editor:** a small `contenteditable` body with a one-row toolbar. Formatting uses `document.execCommand` where standard (bold/underline) and a small Range wrapper for `<mark>` and nested font-size spans. Shortcuts: `Ctrl+B`, `Ctrl+U`, `Ctrl+Shift+H`, `Ctrl+]`, `Ctrl+[`.
4. **Inline images:** paste/drop reads image files, saves the current caret Range, inserts a block `<img class="note-inline-image">` at that point, and places the caret after it so following text appears below. No separate thumbnail list for rich notes.
5. **Title editing:** `StandaloneNote` gains `title` and `titleEdited`. While not manually edited, the title follows the first non-empty line of the plain body. Clicking the title switches it to an inline input and locks it.
6. **Sanitization:** `richNote.ts` owns `sanitizeNoteHtml`, `htmlToPlain`, `htmlImages`, and `titleFromText`. Only safe inline tags, data: images, and limited font-size/background-color styles survive load/export.
7. **Export:** Markdown includes the plain body plus image URLs from inline images; JSON includes `noteHtml` fields.

## Architecture

### New `src/richNote.ts`
- Sanitizer and conversion helpers used by markup load/save, NotesPanel, and noteExport.

### `markup.ts` / `recent.ts`
- `StandaloneNote`: `html?`, `text`, `title?`, `titleEdited?`.
- `StoredMark`/`Mark`: `noteHtml?`.
- `MarkupState`/`DocNotes`: `noteHtml?`.
- Controller methods accept HTML: `setDocNote(text, html?)`, `setNote(id, text, html?)`, `setStandaloneNote(id, text, html?)`, `setStandaloneTitle(id, title)`.

### `NotesPanel.tsx`
- Replace `GrowingTextarea` note bodies with `RichNoteEditor`.
- Replace the free doc-note textarea with a `defaultNote` card.
- Remove `NoteImages` strips from rich note cards; discussion cards keep their existing image data but no thumbnail strip.
- Card header shows editable title for standalone/default cards; highlight cards keep their quote as title.

### CSS
- `.note-editor`, `.note-toolbar`, `.note-inline-image`, `.note-title` styled from existing tokens; toolbar sits above the body, only visible when the card is expanded/focused; no borders on individual buttons until hover/focus.

## Error handling and edge cases

- Unsupported clipboard/drop data is ignored.
- Oversized images follow the existing 8 MB cap.
- Restored/sanitized HTML never executes scripts or loads remote URLs.
- Collapsing a card commits pending editor content, so no typed text is lost.
- Removing a card removes its stored HTML/title.

## Testing

- Unit tests: sanitizer strips scripts/remote images; HTML-to-title derivation; note migration.
- NotesPanel tests: default doc note renders as a card; title edits lock; toolbar buttons and shortcuts call formatting; image drop inserts inline at caret.
- `npx tsc --noEmit`, full Vitest, `npm run build`, impeccable detect on changed UI files.
