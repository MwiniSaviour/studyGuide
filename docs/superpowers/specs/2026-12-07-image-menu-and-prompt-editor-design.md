# Image menu shortcuts and prompt editor

Date: 2026-12-07
Status: Approved for implementation

## Problem

The image click popover already defines Ask AI and Discuss buttons, but `App.tsx` does not pass their handlers, so the buttons never appear. Users must open the large image view before they can ask about an image. Separately, the AI panel's Edit prompt textarea is only a few lines tall, making longer corrections awkward.

## Goals

- The image popover shows View larger, Ask AI, and Discuss (plus Open in browser when the image is a link).
- Ask AI captures the clicked image and opens the right sidebar chat with that crop attached, matching the existing highlighted-text flow of setting context and opening the panel without auto-sending.
- Discuss captures the clicked image and opens the temporary in-document discussion popover, matching the existing highlighted-text Quick Discuss flow.
- The Edit prompt textarea gives enough space to read and correct a long prompt, while still fitting inside the chat message.
- Each action keeps the document open; no modal viewer is required.

## Non-goals

- No new vision model download or model picker.
- No auto-send when Ask AI attaches an image.
- No change to the large image viewer's own Ask AI/Discuss controls.
- No separate UI for region selection from the page popover; the whole detected image is attached.

## Decisions

1. **One capture path.** Both new menu actions call the existing `captureImageTargetSelection(pdf, target)`, which renders the image region and returns an `ImageSelection`. A failed capture shows the existing flash message and leaves the document unchanged.
2. **Ask AI destination.** `App` stores a one-shot image attachment request `{ dataUrl, page, nonce }`, opens the AI panel, and passes the request into `AiPanel`. `AiPanel` consumes the request by nonce, sets its internal attached image state, and clears it after the question is sent. The composer is focused, with a short placeholder explaining the image is attached.
3. **Image is actually sent.** `AiPanel.send` includes the attached data URL in `ai.ask({ image })`, so Gemini, OpenRouter, and custom endpoints that support images can inspect the crop. Offline mode keeps the existing local VLM description path. Providers without image support still receive the page text and any local description.
4. **Discuss destination.** `App` calls the existing `openImageAssistant(selection)`, which opens the same `QuickDiscuss` popover used by highlighted text but with the image crop, page text, and surrounding page text.
5. **Prompt editor sizing.** The Edit textarea uses five rows and a larger minimum height with vertical resize. Existing Enter-to-save and Escape-to-cancel behavior stays unchanged.

## Architecture

### App wiring

`ImageMenu` in `src/ImageViewer.tsx` already accepts optional `onAsk` and `onDiscuss`. `src/App.tsx` supplies both:

- `onAsk`: capture, set AI panel context for the page, set the one-shot image attachment, and call `setAiOpen(true)`.
- `onDiscuss`: capture and call `openImageAssistant(selection)`.
- `onView` and `onOpen` stay as they are.

### AiPanel attachment handoff

`AiPanel` gets two props:

- `imageAttachment?: { dataUrl: string; page: number; nonce: string } | null`
- `onClearImageAttachment?: () => void`

A `useEffect` keyed by `nonce` copies `dataUrl` into the existing `imageData` state and calls `onClearImageAttachment` so reopening the same page does not reattach stale data. The composer shows a removable "Image attached" chip. `send` clears both internal image data and the App-side request, and `ai.ask` receives `image: imageData`.

### Prompt editor

`src/AiPanel.tsx` changes the editor textarea from `rows={3}` to `rows={5}`. `src/assistantActions.css` raises `min-height` to 112px, sets a comfortable line height, and keeps `resize: vertical` for longer corrections.

## Error handling and edge cases

- Image capture failure: flash "Couldn't read that image. Try opening it larger first." and do not open either destination.
- Document changes while capture is pending: discard the stale result, as `askAboutImage` already does.
- Reusing Ask AI twice: the nonce makes each attachment a new request even when the page is unchanged.
- Clearing the attachment chip: removes the crop from the next send without closing the panel.
- Unsupported image providers: `ai.ask` ignores the extra field; page context and local description still work.
- Edit prompt with empty draft: Save stays disabled; Cancel clears the draft.

## Testing

- `npx tsc --noEmit`
- `npm test -- --maxWorkers=1 --testTimeout=20000`
- `npm run build`
- `npm run smoke`
- Manual check in the installed app: click an image, confirm both buttons, use Ask AI and Discuss, and edit a long chat prompt.
