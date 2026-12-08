# Minimal Test header

Date: 2026-12-07
Status: Approved for implementation

## Problem

The Test header still shows a check icon and the word “Test” beside the timer, while the running actions read “End quiz” and “Cancel quiz”. The user wants those repeated labels removed and the actual paper title shown below the header.

## Goals

- Remove the check icon and “Test” word from the Test header.
- Shorten the running actions to “End” and “Cancel” for both quizzes and examinations.
- Show the generated paper title on its own line directly below the header while a test is running.
- Keep the timer, page controls, and mode toggle behavior unchanged.

## Non-goals

- No change to paper generation, scoring, or timer logic.
- No rename of persisted history or model prompts.
- No change to the Flashcards or Summary tab headers.

## Decisions

1. **Header row:** `.study-tool-title` in the quiz tab contains only the timer or mode toggle and the running actions. The check icon and `<h2>Test</h2>` are removed. The section keeps `aria-label="Test study tools"`.
2. **Action labels:** `TestLabels.end` and `TestLabels.cancel` become `End` and `Cancel` for both modes. `aria-label` and confirmation dialog use the same short words.
3. **Paper title:** while `runningTest && !reviewing`, render `<div className="study-test-title">` immediately below the header with `activePaper?.title ?? labels.mode`. The fallback keeps legacy quizzes readable when no generated paper exists.
4. **Accessibility:** the paper title uses `role="heading"` with `aria-level={3}`; the timer keeps its own `role="timer"` and aria label.

## Architecture

### StudyTools.tsx

- Remove the icon/heading nodes from the quiz tab's `.study-tool-title`.
- Update `testLabels` to return `End` and `Cancel`.
- Add the `.study-test-title` element after the header row.
- Update tests that assert the removed heading and old action labels.

### reading-tools.css

- Add a compact `.study-test-title` style: small, semibold, muted text with a little top spacing, matching the existing panel typography.

## Testing

- `npx tsc --noEmit`
- Targeted `src/StudyTools.test.ts`
- `npm run build`
- Tests assert: no `h2` Test heading, short End/Cancel actions, and the paper title appears below the header during a run.
