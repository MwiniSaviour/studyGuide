# Test timer

Date: 2026-12-07
Status: Approved for implementation

## Problem

The Test header shows the quiz/examination toggle even while a test is running. The user wants that highlighted control to become a timer during the test: automatic duration from the question mix, user-adjustable, and pausable/resumable like the Pomodoro timer.

## Goals

- Keep the quiz/examination toggle for setup; replace it with a timer in the same header position while a test is running.
- Suggest a timer duration from the number and type of questions in the active paper.
- Let the user adjust the duration in minutes before or during the test.
- Let the user pause and resume the countdown, with the same end-time-based approach as Pomodoro.
- Do not record paused time in the attempt's active duration.

## Non-goals

- No auto-submit when time expires. The timer alerts and shows `00:00`; the user still finishes or cancels.
- No global timer settings or persistence beyond the current test.
- No change to question generation or page-range selection.

## Decisions

1. **Contextual header:** when `runningTest && !reviewing`, the header renders the timer instead of the mode toggle. End/Cancel remain beside it. When not running, the mode toggle remains available.
2. **Suggested duration:** `suggestedTestDurationSeconds(questions)` sums fixed allowances: true/false 30s, MCQ 45s, short objective 60s, theory 180s, essay 360s, drawing 300s, quiz questions 45s. The result is the starting timer on `startTest`.
3. **Adjustable minutes:** a number input labelled `Timer minutes` sets whole minutes. Changing it resets the countdown to that value and continues counting. The display remains `MM:SS`.
4. **Pause/resume:** the timer stores `endAt`; pause computes remaining and clears `endAt`, resume sets `endAt = Date.now() + remaining`. A one-second interval updates the readout. This mirrors `PomodoroTimer`.
5. **Expiry:** when remaining reaches zero, stop the interval, play the existing alert once, and keep the test running with `00:00`.
6. **Attempt duration:** the existing active-time accumulator skips ticks while the timer is paused, so a paused test does not inflate the saved duration.
7. **Reset:** the reset control sets the timer back to the generated suggestion and resumes counting.

## Architecture

### StudyTools.tsx

- Add exported `suggestedTestDurationSeconds(questions)`.
- Add timer state: `remainingMs`, `endAt`, `suggestedMs`, and `timerMinutes`.
- On `startTest`, compute the suggestion from `nextQuestions`, set both `suggestedMs` and `remainingMs`, and start `endAt`.
- Add an effect while running that ticks from `endAt`, handles expiry with `playAlert`, and clears the interval on pause/stop.
- Add `togglePause`, `setTimerMinutes`, and `resetTimer` handlers.
- Render the timer control in the header when running, otherwise the mode toggle.
- Update the active-time tick effect to skip while paused.

### CSS

- Add compact `.study-test-timer`, `.study-timer-time`, `.study-timer-minutes`, and `.study-timer-control` styles in `reading-tools.css`, reusing existing tokens and icon buttons.

## Error handling and edge cases

- Invalid or empty minute input falls back to the suggested duration.
- Very long durations are clamped to 180 minutes.
- Retaking a paper recomputes the suggestion from that paper's questions.
- Switching mode or cancelling clears the timer with the rest of the test state.
- Reviewing a past attempt shows no running timer.

## Testing

- `npx tsc --noEmit`
- `npm test -- --maxWorkers=1 --testTimeout=20000`
- `npm run build`
- Unit test for `suggestedTestDurationSeconds` with mixed question types.
- UI test: after Start, the header shows a timer instead of the mode toggle, with pause/resume and minute controls.
