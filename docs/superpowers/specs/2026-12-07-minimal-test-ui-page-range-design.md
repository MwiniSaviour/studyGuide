# Minimal Test UI with page range

Date: 2026-12-07
Status: Approved for implementation

## Problem

The Test tab has two rows before any controls: the heading and the quiz/examination toggle. A “Marking criteria” link sits beside the toggle, and criterion breakdowns appear again in insights, explanations, and review. The empty state explains generation at length and repeats an entrance-paper limit. There is no way to restrict a quiz or examination to selected pages, so users generating from a long document must accept the whole document.

## Goals

- Remove every user-facing marking-criteria control and breakdown from the Test tab.
- Put the quiz/examination toggle on the same horizontal line as the “Test” heading.
- Remove the long generation explanation and the “Maximum 15 for entrance papers” hint.
- Add a page field to both quiz and examination setup, plus a “Whole document” button that clears it.
- Default to the whole document.
- Restrict generated questions to the entered pages by sending only those page text blocks to the model.

## Non-goals

- No change to internal rubric data, scoring prompts, or `criterionScores`; those still drive model marking.
- No new model provider or generation endpoint.
- No persistent saved page preference. Each Test tab mount starts on the whole document.

## Decisions

1. **Criteria removal:** remove the `criteria` label from `TestLabels`, the criteria button/modal, the criterion-average list in Performance & insights, the criterion list in Explain, and the criterion-score list in Review. Internal `criteriaForMode`, rubrics, and score results stay unchanged for scoring and handoff.
2. **Header layout:** render the quiz/examination toggle inside `.study-tool-title`, aligned to the right of the heading. Keep the End/Cancel actions in that same row when a test is running. The entrance/standard toggle stays on its own row below the header.
3. **Minimal copy:** remove the empty-state generation paragraphs and the entrance limit hint. Generation failure becomes a short `Couldn't generate a paper. Try again.` with the existing Retry button.
4. **Page input:** a single text field labelled `Pages` accepts comma-separated page numbers and ranges, e.g. `1-5, 8, 10-12`. Empty input means the whole document. The adjacent `Whole document` button clears the field.
5. **Page parsing:** `parseTestPages(input, pageCount)` trims entries, accepts `n` or `a-b`, clamps to `1..pageCount`, discards invalid entries, deduplicates, and sorts. Invalid-only input returns `null` (whole document).
6. **Generation flow:** `TestGenerationRequest` gains `pages: number[] | null`. `AiPanel.generateTestPaper` filters `[Page n]` blocks from the extracted document text when pages are provided, and the prompt says “from pages …” for clarity. The model still returns the same paper JSON.
7. **Defaults:** page input is empty on mount and `generateTest()` uses `null`, so existing shortcuts and tests keep whole-document behavior.

## Architecture

### StudyTools.tsx

- Add exported `parseTestPages` and use it to derive the selected pages from the field.
- Replace `quizLimitControl` with a setup row containing Questions, Pages, and Whole document.
- Move the mode toggle into the title row and delete the criteria button, modal, and all criterion UI blocks.
- Include `pages` in every `generateTest` call, including retry and generation requests.

### AiPanel.tsx

- `generateTestPaper` accepts `request.pages`.
- Use a shared `pagesFromDocumentText(extracted.text, pages)` helper from `documentText.ts` so selected pages become the document payload.
- Keep response format and paper validation unchanged.

### documentText.ts

- Export `pagesFromDocumentText(text, pages)` that splits on `[Page n]` markers, keeps only selected page blocks, and drops unmarked notes so the selection is exact.

## Error handling

- Invalid page input is ignored rather than producing an error; the user sees the field still contains their text but generation uses the whole document.
- A selected page outside the document is clamped; a range like `5-2` is ignored.
- If selected pages contain no readable text, `generateTestPaper` returns `null` and the short failure message with Retry appears.

## Testing

- `npx tsc --noEmit`
- `npm test -- --maxWorkers=1 --testTimeout=20000`
- `npm run build`
- Unit tests for `parseTestPages` and `pagesFromDocumentText`.
- Update Test surface tests: no Marking criteria button, mode toggle in title row, Pages field and Whole document button present for quiz and exam.
