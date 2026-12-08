# Correct image discussion and collapsible notes

Date: 2026-12-08
Status: Approved for implementation

## Problem

The previous change routed image Discuss into the right Ask AI sidebar, but the user wants image discussions to remain a temporary popover next to the image. Text-highlight discussions already work that way. The Notes panel also shows every card fully expanded, which becomes long when a document has several notes, and the bottom “Saved automatically…” footer is unwanted.

## Goals

- Image Ask AI opens the right sidebar with the crop attached.
- Image Discuss opens the floating image `QuickDiscuss` popover beside the clicked image, including from the large viewer.
- Text-highlight Discuss remains unchanged.
- All note cards (highlights, standalone notes, and saved discussions) are collapsed by default and expand on click.
- Remove the bottom note-footer text.
- Keep the three note actions and image paste/drop behavior available when a card is expanded.

## Non-goals

- No change to note persistence or export.
- No change to Ask AI from notes.
- No new animation system.

## Decisions

1. **Image routing:** restore `discussImage` to `openImageAssistant(selection)` and pass an anchor derived from the image click position, so `QuickDiscuss` appears beside the image. In the large viewer, Discuss also calls `openImageAssistant` with a viewport-centered anchor. Ask AI keeps `openImageInChat`.
2. **Card layout:** each card has a header button containing the page label, short preview, and a chevron. Clicking it toggles `expanded`. A separate small icon button reveals the source page without expanding the card.
3. **Expanded content:** note textarea, image thumbnails, action buttons, and the Continue discussion link render only when expanded.
4. **Footer:** delete the `.notes-foot` element with the saved-locally message. Keep the drawing-count line, which is useful.
5. **Accessibility:** header buttons carry `aria-expanded`; action buttons keep their existing aria labels.

## Architecture

### App.tsx

- Extend `openImageAssistant(selection, anchor?)` to put `anchor` into the `QuickPassage`.
- `discussImage` captures the current `imageMenu` x/y as an anchor before clearing it and passes it through.
- Large viewer `onDiscuss` passes a centered anchor; `onAsk` remains `openImageInChat`.

### NotesPanel.tsx

- Add local `expanded` state per card component.
- Replace `.mark-quote` reveal button with a header row: toggle button + reveal icon button.
- Conditionally render body content and actions.
- Remove the saved-locally footer paragraph.

### CSS

- Style `.card-toggle` and `.card-reveal`; keep `.mark-card` compact when collapsed and add a chevron rotation when expanded.

## Testing

- `npx tsc --noEmit`
- Targeted Vitest: NotesPanel, quickDiscuss, App-related tests if present.
- `npm run build`
- Manual: image Discuss pops up beside image; note cards expand/collapse; no bottom footer text.
