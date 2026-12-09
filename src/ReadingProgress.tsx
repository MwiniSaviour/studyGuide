interface Props {
  page: number;
  numPages: number;
  estimatedMinutes: number | null;
  avgMinutesPerPage: number | null;
  readingWpm: number | null;
  targetWpm: number;
  standardMinutes: number | null;
  baseline: boolean;
}

export function ReadingProgress({ page, numPages, estimatedMinutes, avgMinutesPerPage, readingWpm, targetWpm, standardMinutes, baseline }: Props) {
  const pending = baseline ? "Using the target rate until your first reading session." : undefined;
  const mins = (value: number | null) => value === null ? "—" : String(Math.round(value));
  return (
    <div className="reading-progress" role="group" aria-label="Document reading progress">
      <span className="reading-progress-position" data-progress="position">Page <strong>{page}</strong> of {numPages}</span>
      <span className="reading-progress-divider" aria-hidden="true" data-progress-divider="estimate" />
      <span className="reading-progress-estimate" data-progress="estimate" title={pending}>
        <span className="estimate-long">Est. {estimatedMinutes === 0 ? "0" : mins(estimatedMinutes)} min left</span>
        <span className="estimate-short">Est. {estimatedMinutes === 0 ? "0" : mins(estimatedMinutes)} min</span>
      </span>
      <span className="reading-progress-divider" aria-hidden="true" data-progress-divider="average" />
      <span className="reading-progress-average" data-progress="average" title={pending}>Avg. {avgMinutesPerPage === null ? "—" : avgMinutesPerPage.toFixed(1)} min/page</span>
      <span className="reading-progress-divider" aria-hidden="true" data-progress-divider="rate" />
      <span className="reading-progress-rate" data-progress="rate" title={readingWpm === null ? "Start reading to measure your rate." : undefined}>
        Your rate {readingWpm === null ? "—" : `~${readingWpm} wpm`}
      </span>
      <span className="reading-progress-divider" aria-hidden="true" data-progress-divider="target" />
      <span className="reading-progress-target" data-progress="target">Target {targetWpm} wpm</span>
      <span className="reading-progress-divider" aria-hidden="true" data-progress-divider="standard" />
      <span className="reading-progress-standard" data-progress="standard">Standard {mins(standardMinutes)} min left</span>
      <span className="reading-progress-help" data-progress="help">
        <button type="button" aria-label="How these reading estimates work" title="How these reading estimates work">?</button>
        <span className="reading-progress-help-popover" role="tooltip">
          <strong>How these numbers work</strong>
          <span><b>Est. min left</b> — your logged reading pace applied to the pages left.</span>
          <span><b>Avg. min/page</b> — average minutes per page from your saved reading sessions.</span>
          <span><b>Your rate</b> — words per minute estimated from that pace and this document's word count.</span>
          <span><b>Target</b> — your words-per-minute goal, set in Settings → Reading (200 by default).</span>
          <span><b>Standard min left</b> — remaining words divided by the target rate: the time a reader at your goal needs.</span>
          <span>Est. and Avg. use the target rate until your first reading session is recorded.</span>
          <span>Word counts come from the document's text; pages with no text aren't counted.</span>
        </span>
      </span>
    </div>
  );
}
