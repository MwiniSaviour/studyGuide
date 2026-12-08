# Sidebar image discussions and richer notes

Date: 2026-12-07
Status: Approved for implementation

## Problem

Image “Discuss” currently opens the floating image `QuickDiscuss` popover, while the user wants it in the right Ask AI sidebar like text Ask AI. Notes have only Ask AI/Delete for highlights and no actions for document-level or saved-discussion notes. There is no way to create a note that is not tied to a highlight or image, and no way to paste or drop images into notes or prompt fields.

## Goals

- Route image Discuss, including from the large viewer, to the right Ask AI sidebar with the image crop attached.
- Keep text-highlight QuickDiscuss as a temporary popover.
- Give every note card three compact actions: Discuss, Ask AI, Delete.
- Add a `+` button beside Export that creates a new standalone note on the current page.
- Make every note editor accept images by paste and drag/drop, and show removable thumbnails.
- Make Ask AI and QuickDiscuss prompt fields accept images by paste and drag/drop.
- Persist standalone notes and note images, and include them in Markdown/JSON export.

## Non-goals

- No auto-submit when an image is pasted into a prompt.
- No image generation or network upload outside the existing AI provider path.
- No change to text-highlight QuickDiscuss placement.
- No change to saved image discussion reopening from the Notes panel.

## Decisions

1. **Image Discuss destination:** extract `openImageInChat(selection)` in `App.tsx`. It sets page context, a fresh image attachment nonce, opens the AI panel, closes the large viewer, and clears stale popover state. Inline Ask AI, inline Discuss, and both large-viewer actions call it.
2. **Standalone notes:** add `StandaloneNote { id, page, text, createdAt }` to `MarkupState`/`DocNotes`, plus `addStandaloneNote`, `setStandaloneNote`, and `removeStandaloneNote` on `MarkupController`. They render as note cards in the Notes panel with an editable textarea.
3. **Note images:** add `noteImages: Record<string, string[]>` keyed by `doc`, mark id, discussion id, or standalone note id. `MarkupController.setNoteImages` persists it; `saveNotes` and `notesJson`/`notesMarkdown` include it. Data URLs are capped at 8 MB each and 4 images per note.
4. **Shared image input:** add `src/noteImages.ts` with `fileToDataUrl`, `imagesFromClipboard`, `imagesFromDrop`, and `attachImages`. `GrowingTextarea` and `Selection.tsx` `NoteBox` use these, call `stopPropagation()` on drop so the app does not open the image as a document, and render thumbnails with remove buttons.
5. **Prompt images:** AiPanel composer paste/drop sets its existing `imageData` state through the same helper. QuickDiscuss gains a `followUpImage` state; paste/drop sets it, `ask` includes it for image-capable providers or local VLM description, and `savedPassageFrom` persists it through `SavedPassage.image`.
6. **Note actions:** Discuss opens `QuickDiscuss` with `{ text: note.text, page }` (temporary popover). Ask AI opens the sidebar with that text as context. Delete removes the mark, standalone note, or saved discussion that owns the card.
7. **+ button:** sits in `.notes-head` beside Export and creates a standalone note on the current page, empty and focused.

## Architecture

### App.tsx

- Add `openImageInChat` and route all image Ask/Discuss callbacks to it.
- Wire NotesPanel callbacks: `onNewNote`, `onDiscussNote`, `onAskNote`, `onDeleteNote`, `onNoteImages`.
- Use current `page` (one-based) for new notes and note discussions.
- Keep saved image discussion reopen path unchanged.

### NotesPanel.tsx

- Extend Props and render standalone-note cards and image thumbnails.
- Add three action buttons to mark, standalone, and discussion cards.
- Add `+` beside Export; export disabled state includes standalone notes/images.

### markup.ts / recent.ts / noteExport.ts

- Persist `standaloneNotes` and `noteImages`; validate on load; include in exports.
- Keep 0-based `Mark.page` and 1-based standalone note pages distinct at the App boundary.

### AiPanel.tsx / quickDiscuss.tsx

- Add paste/drop image capture to composers; keep existing image chip and transport.

## Error handling

- Oversized or non-image clipboard/drop items are ignored without changing the note or prompt.
- Drop handlers stop propagation to avoid opening files as documents.
- Removing a note removes its image entries.
- Password-protected documents keep notes local to the session and mark JSON export as disabled, as today.

## Testing

- `npx tsc --noEmit`
- Targeted Vitest: NotesPanel, discussionNotes, quickDiscuss, AiPanel.
- `npm run build`
- Manual: image Discuss opens sidebar; new standalone note; paste/drop image into note and prompt.
