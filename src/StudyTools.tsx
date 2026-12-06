import { useEffect, useRef, useState } from "react";
import { documentText } from "./documentText";
import type { PDFDocumentProxy } from "./pdf";
import { Icon } from "./icons";
import {
  appendQuizAttempt,
  buildFlashcards,
  buildQuiz,
  buildSectionSummary,
  buildSummarySections,
  emptyDocumentStudy,
  ensureSummaryWindows,
  getDocumentStudy,
  recordStudyActivity,
  updateDocumentStudy,
  type DocumentStudy,
  type QuizAttemptRecord,
  type StudyQuestion,
  type SummarySection,
} from "./study";

type StudyTab = "quiz" | "flashcards" | "summary";

function addActiveTime(duration: { current: number }, lastTick: { current: number }) {
  const now = Date.now();
  if (document.visibilityState === "visible" && document.hasFocus()) {
    duration.current += Math.max(0, now - lastTick.current);
  }
  lastTick.current = now;
}

interface Props {
  pdf: PDFDocumentProxy;
  docId: string;
  docName: string;
  tab: StudyTab;
  onGoToPage: (page: number) => void;
  onRecognizeText: () => void;
  generationRequest: { tab: "quiz" | "flashcards"; id: number } | null;
  persist: boolean;
}

export function StudyTools({ pdf, docId, docName, tab, onGoToPage, onRecognizeText, generationRequest, persist }: Props) {
  const [study, setStudy] = useState<DocumentStudy | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [runningQuiz, setRunningQuiz] = useState(false);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [reviewQueue, setReviewQueue] = useState<DocumentStudy["flashcards"]>([]);
  const [reviewTotal, setReviewTotal] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const [reviewing, setReviewing] = useState(false);
  const [summaryIndex, setSummaryIndex] = useState(0);
  const [quizLimit, setQuizLimit] = useState(8);
  const [quizQuestions, setQuizQuestions] = useState<StudyQuestion[]>([]);
  const [reviewAttempt, setReviewAttempt] = useState<QuizAttemptRecord | null>(null);
  const currentSummary = study?.summaries[summaryIndex] ?? null;
  const reviewQuestions = reviewAttempt?.questions ?? [];
  const reviewAnswers = reviewAttempt?.answers ?? [];
  const quizDurationMs = useRef(0);
  const quizLastTick = useRef(Date.now());
  const cardDurationMs = useRef(0);
  const cardLastTick = useRef(Date.now());  const legacyRebuilt = useRef(false);

  useEffect(() => {
    if (!runningQuiz || tab !== "quiz") return;
    const tick = () => addActiveTime(quizDurationMs, quizLastTick);
    const onFocus = () => { quizLastTick.current = Date.now(); };
    const interval = window.setInterval(tick, 1_000);
    window.addEventListener("blur", tick);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("blur", tick);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", tick);
      tick();
    };
  }, [runningQuiz, tab]);

  useEffect(() => {
    if (tab !== "flashcards" || !reviewQueue[0]) return;
    cardDurationMs.current = 0;
    cardLastTick.current = Date.now();
    const tick = () => addActiveTime(cardDurationMs, cardLastTick);
    const onFocus = () => { cardLastTick.current = Date.now(); };
    const interval = window.setInterval(tick, 1_000);
    window.addEventListener("blur", tick);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("blur", tick);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", tick);
      tick();
    };
  }, [reviewQueue[0]?.id, tab]);

  useEffect(() => {
    let active = true;
    if (!persist) {
      setStudy(emptyDocumentStudy(docId));
      setQuizLimit(8);
      setQuizQuestions([]);
      setSummaryIndex(0);
      setReviewQueue([]);
      setReviewTotal(0);
      return () => { active = false; };
    }
    const refresh = async () => {
      try {
        let saved = await getDocumentStudy(docId);
        const summaries = ensureSummaryWindows(saved.summaries, pdf.numPages);
        if (summaries.length !== saved.summaries.length ||
          summaries.some((section, index) => section.startPage !== saved.summaries[index]?.startPage)) {
          saved = await updateDocumentStudy(docId, current => ({ ...current, summaries }));
        }
        if (active) {
          setStudy(saved);
          setQuizLimit(saved.quizLimit || Math.min(30, Math.max(1, saved.quiz.length || 8)));
          setQuizQuestions(saved.quiz);
          setSummaryIndex(Math.min(Math.max(0, saved.summaryIndex), Math.max(0, saved.summaries.length - 1)));
          const due = saved.flashcards.filter(card => card.dueAt <= Date.now());
          const queue = due.length ? due : saved.flashcards;
          setReviewQueue(queue);
          setReviewTotal(queue.length);
          setError("");
        }      } catch {
        if (active) setError("Couldn't load saved study materials. Check storage access and try again.");
      }
    };
    void refresh();
    const channel = new BroadcastChannel("studyguide:study-changed");
    channel.onmessage = event => {
      if (event.data?.cleared || event.data?.docId === docId) void refresh();
    };
    return () => { active = false; channel.close(); };
  }, [docId, persist]);

  useEffect(() => {
    if (!study) return;
    setSummaryIndex(index => Math.min(Math.max(0, index), Math.max(0, study.summaries.length - 1)));
  }, [study?.summaries.length]);
  const save = async (update: (current: DocumentStudy) => DocumentStudy) => {
    setError("");
    if (!persist) {
      setStudy(current => update(current ?? emptyDocumentStudy(docId)));
      return;
    }
    try {
      const saved = await updateDocumentStudy(docId, update);
      setStudy(saved);
      const channel = new BroadcastChannel("studyguide:study-changed");
      channel.postMessage({ docId });
      channel.close();
    } catch {
      setError("Couldn't save this study material. Check available storage and try again.");
    }
  };

  const readDocument = async () => {
    setBusy(true);
    setError("");
    try {
      const extracted = await documentText(pdf);
      if (!extracted.text.trim()) {
        setError("No searchable text was found. Run Recognize text on scanned pages, then try again.");
        return null;
      }
      return extracted;
    } catch {
      setError("Couldn't read text from this document. Try again or recognize scanned pages.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const generateQuiz = async () => {
    const extracted = await readDocument();
    if (!extracted) return;
    const limit = Math.min(30, Math.max(1, quizLimit));
    const quiz = buildQuiz(extracted.text, limit, currentSummary?.lines ?? []);
    if (!quiz.length) {
      setError("There isn't enough readable text to make a quiz. Recognize more pages or open a text-based PDF.");
      return;
    }
    await save(current => ({ ...current, quiz, quizLimit: limit }));
    setQuizQuestions(quiz);
    setReviewAttempt(null);
    setRunningQuiz(false);
    setReviewing(false);
    setAnswers([]);
  };

  const generateFlashcards = async () => {
    const extracted = await readDocument();
    if (!extracted) return;
    const flashcards = buildFlashcards(extracted.text, 24, currentSummary?.lines ?? []);
    if (!flashcards.length) {
      setError("There isn't enough readable text to make flashcards. Recognize more pages or open a text-based PDF.");
      return;
    }
    await save(current => ({ ...current, flashcards }));
    setReviewQueue(flashcards);
    setReviewTotal(flashcards.length);
    setFlipped(false);
  };

  const generateSummary = async (target?: SummarySection) => {
    const extracted = await readDocument();
    if (!extracted) return;
    if (!target) {
      const summaries = buildSummarySections(extracted.text, pdf.numPages);
      if (!summaries.some(section => section.lines.length)) {
        setError("There isn't enough readable text to summarize. Recognize more pages or open a text-based PDF.");
        return;
      }
      setSummaryIndex(0);
      await save(current => ({ ...current, summaries, summaryIndex: 0 }));
      return;
    }
    const next: SummarySection = {
      ...target,
      lines: buildSectionSummary(extracted.text, target.startPage, target.endPage, 2, target.variant + 1),
      updatedAt: Date.now(),
      variant: target.variant + 1,
    };
    await save(current => ({
      ...current,
      summaries: current.summaries.map(section => section.id === target.id ? next : section),
      summaryIndex: current.summaries.findIndex(section => section.id === target.id),
    }));
  };

  const moveSummary = (delta: number) => {
    if (!study) return;
    const next = Math.min(Math.max(0, summaryIndex + delta), Math.max(0, study.summaries.length - 1));
    if (next === summaryIndex) return;
    setSummaryIndex(next);
    void save(current => ({ ...current, summaryIndex: next }));
  };

  useEffect(() => {
    legacyRebuilt.current = false;
  }, [docId]);

  useEffect(() => {
    if (tab !== "summary" || !study || busy || legacyRebuilt.current) return;
    if (!study.summaries.some(section => section.updatedAt === 0)) return;
    legacyRebuilt.current = true;
    void generateSummary();
  }, [tab, study, busy]);
  useEffect(() => {
    if (generationRequest?.tab === tab) {
      if (tab === "quiz") void generateQuiz();
      if (tab === "flashcards") void generateFlashcards();
    }
  }, [generationRequest, tab]);

  const startQuiz = (questions = quizQuestions) => {
    setQuizQuestions(questions);
    setReviewAttempt(null);
    setQuestionIndex(0);
    setAnswer(null);
    setAnswers([]);
    setReviewing(false);
    setScore(0);
    quizDurationMs.current = 0;
    quizLastTick.current = Date.now();
    setRunningQuiz(true);
  };

  const selectAnswer = (choice: number) => {
    if (answer !== null || !quizQuestions.length) return;
    setAnswer(choice);
    setAnswers(list => {
      const next = [...list];
      while (next.length <= questionIndex) next.push(null);
      next[questionIndex] = choice;
      return next;
    });
    if (choice === quizQuestions[questionIndex]?.answer) setScore(value => value + 1);
  };

  const continueQuiz = () => {
    if (!quizQuestions.length || answer === null) return;
    if (questionIndex + 1 < quizQuestions.length) {
      setQuestionIndex(index => index + 1);
      setAnswer(null);
      return;
    }
    const correct = score;
    const completedAt = Date.now();
    addActiveTime(quizDurationMs, quizLastTick);
    const durationMs = quizDurationMs.current;
    const attempt: QuizAttemptRecord = {
      id: crypto.randomUUID(),
      questions: quizQuestions,
      answers: Array.from({ length: quizQuestions.length }, (_, index) => answers[index] ?? null),
      correct,
      total: quizQuestions.length,
      completedAt,
      durationMs,
    };
    void save(current => appendQuizAttempt(current, attempt));
    if (persist) void recordStudyActivity({
      kind: "quiz",
      docId,
      at: completedAt,
      durationMs,
      correct,
      total: quizQuestions.length,
    }).catch(() => setError("Quiz score was saved, but its study activity couldn't be recorded."));
    setReviewAttempt(attempt);
    setRunningQuiz(false);
    setReviewing(true);
  };

  const reviewHistory = (attempt: QuizAttemptRecord) => {
    setReviewAttempt(attempt);
    setAnswers(attempt.answers);
    setScore(attempt.correct);
    setReviewing(true);
    setRunningQuiz(false);
  };

  const deleteAttempt = (id: string) => {
    if (reviewAttempt?.id === id) {
      setReviewAttempt(null);
      setReviewing(false);
    }
    void save(current => ({ ...current, quizHistory: current.quizHistory.filter(attempt => attempt.id !== id) }));
  };

  const retakeAttempt = (attempt: QuizAttemptRecord) => startQuiz(attempt.questions);
  const reveal = (page: number, text: string) => {
    onGoToPage(page);
    window.dispatchEvent(new CustomEvent("studyguide:reveal-text", { detail: { page, text } }));
  };

  const markCard = (remembered: boolean) => {
    if (!study?.flashcards.length) return;
    const card = reviewQueue[0];
    if (!card) return;
    const intervalDays = remembered ? Math.max(1, card.intervalDays ? Math.round(card.intervalDays * 2.5) : 1) : 0;
    const now = Date.now();
    addActiveTime(cardDurationMs, cardLastTick);
    const durationMs = cardDurationMs.current;
    const nextCard: typeof card = {
      ...card,
      intervalDays,
      dueAt: now + (remembered ? intervalDays * 86_400_000 : 3_600_000),
      reviews: (card.reviews ?? 0) + 1,
      lastReviewedAt: now,
    };
    void save(current => ({
      ...current,
      flashcards: current.flashcards.map(item => item.id === card.id ? nextCard : item),
    }));
    if (persist) void recordStudyActivity({
      kind: "flashcard",
      docId,
      at: now,
      durationMs,
      remembered,
    }).catch(() => setError("Card progress was saved, but its study activity couldn't be recorded."));
    setReviewQueue(queue => queue.filter(item => item.id !== card.id));
    setFlipped(false);
  };

  if (!study) return <div className="study-tools-loading" role="status">Loading study materials…</div>;

  const actionButton = (label: string, action: () => void) => (
    <button className="study-generate" disabled={busy} onClick={action}>
      {busy ? "Reading document." : label}
    </button>
  );

  const quizLimitControl = (
    <label className="study-quiz-limit">
      Questions
      <input type="number" min={1} max={30} value={quizLimit}
        onChange={event => setQuizLimit(Math.min(30, Math.max(1, Number(event.target.value) || 1)))} />
    </label>
  );

  const quizHistoryList = study.quizHistory.length > 0 ? (
    <div className="study-quiz-history">
      <div className="study-quiz-history-head">
        <strong>Past quizzes</strong>
        <small>{study.quizAttempts} taken</small>
      </div>
      {study.quizHistory.map(attempt => (
        <div className="study-quiz-history-row" key={attempt.id}>
          <div>
            <strong>{attempt.correct} of {attempt.total} correct</strong>
            <small>{new Date(attempt.completedAt).toLocaleDateString()} · {Math.max(1, Math.round(attempt.durationMs / 1000))}s</small>
          </div>
          <div className="study-quiz-history-actions">
            <button className="link small" onClick={() => reviewHistory(attempt)}>Review</button>
            <button className="link small" onClick={() => retakeAttempt(attempt)}>Retake</button>
            <button className="link small" onClick={() => deleteAttempt(attempt.id)}>Delete</button>
          </div>
        </div>
      ))}
    </div>
  ) : null;

  return (
    <div className="study-tools" aria-label={`${tab} study tools`}>
      {tab === "quiz" && (
        <section className="study-tool-content">
          <div className="study-tool-title">
            <span className="study-tool-icon"><Icon name="check" size={16} /></span>
            <div><h2>Practice quiz</h2></div>
          </div>
          {quizQuestions.length === 0 ? (
            <div className="study-tool-empty">
              <p>Make a self-check quiz from the text in this document. Your questions stay on this device.</p>
              <p className="study-quiz-count">{study.quizAttempts} quizzes taken</p>
              {quizLimitControl}
              {actionButton("Generate quiz", () => void generateQuiz())}
              {quizHistoryList}
            </div>
          ) : runningQuiz ? (
            <div className="study-quiz">
              <div className="study-quiz-progress">Question {questionIndex + 1} of {quizQuestions.length}</div>
              <p className="study-question">{quizQuestions[questionIndex].prompt}</p>
              <div className="study-choices" role="group" aria-label="Answer choices">
                {quizQuestions[questionIndex].choices.map((choice, index) => {
                  const correct = answer !== null && index === quizQuestions[questionIndex].answer;
                  const wrong = answer === index && !correct;
                  return <button key={`${quizQuestions[questionIndex].id}-${index}`} className={correct ? "correct" : wrong ? "wrong" : ""}
                    disabled={answer !== null} onClick={() => selectAnswer(index)}>
                    <span>{String.fromCharCode(65 + index)}</span>{choice}
                  </button>;
                })}
              </div>
              {answer !== null && (
                <div className={`study-feedback ${answer === quizQuestions[questionIndex].answer ? "correct" : "wrong"}`} role="status">
                  <p>{quizQuestions[questionIndex].explanation}</p>
                  <button className="link small" onClick={() => reveal(quizQuestions[questionIndex].page, quizQuestions[questionIndex].hint || quizQuestions[questionIndex].choices[quizQuestions[questionIndex].answer])}>
                    <Icon name="file" size={13} /> Hint � page {quizQuestions[questionIndex].page}
                  </button>
                  <button className="btn primary" onClick={continueQuiz}>
                    {questionIndex + 1 === quizQuestions.length ? "Finish quiz" : "Next question"}
                  </button>
                </div>
              )}
            </div>
          ) : reviewing && reviewAttempt ? (
            <div className="study-review">
              <strong>{reviewAttempt.correct} of {reviewAttempt.total} correct</strong>
              {reviewQuestions.map((question, index) => (
                <div key={question.id} className="study-review-question">
                  <p>{index + 1}. {question.prompt}</p>
                  <div className="study-review-choices">
                    {question.choices.map((choice, choiceIndex) => (
                      <span key={choiceIndex} className={choiceIndex === question.answer ? "correct"
                        : reviewAnswers[index] === choiceIndex ? "wrong" : ""}>{String.fromCharCode(65 + choiceIndex)} � {choice}</span>
                    ))}
                  </div>
                  <button className="link small" onClick={() => reveal(question.page, question.hint || question.choices[question.answer])}>
                    <Icon name="file" size={13} /> Hint � page {question.page}
                  </button>
                </div>
              ))}
              <button className="study-generate" onClick={() => retakeAttempt(reviewAttempt)}>Retake</button>
              {actionButton("Make a new quiz", () => void generateQuiz())}
            </div>
          ) : (
            <div className="study-tool-empty">
              <strong>{quizQuestions.length} questions</strong>
              {study.lastAttempt && <p>Last result: {study.lastAttempt.correct} of {study.lastAttempt.total} correct</p>}
              {quizLimitControl}
              <button className="study-generate" onClick={() => startQuiz()}>Start quiz</button>
              {actionButton("Make a new quiz", () => void generateQuiz())}
              {quizHistoryList}
            </div>
          )}        </section>
      )}

      {tab === "flashcards" && (
        <section className="study-tool-content">
          <div className="study-tool-title">
            <span className="study-tool-icon"><Icon name="note" size={16} /></span>
            <div><h2>Flashcards</h2></div>
          </div>
          {!study.flashcards.length ? (
            <div className="study-tool-empty">
              <p>Turn key terms and passages into review cards. Mark each card as remembered or needing practice.</p>
              {actionButton("Create flashcards", () => void generateFlashcards())}
            </div>
          ) : reviewQueue.length === 0 ? (
            <div className="study-tool-empty study-session-complete">
              <strong>Review session complete</strong>
              <p>All cards due for review are done.</p>
              <button className="study-generate" onClick={() => {
                setReviewQueue(study.flashcards);
                setReviewTotal(study.flashcards.length);
              }}>Review all cards</button>
              {actionButton("Create a new set", () => void generateFlashcards())}
            </div>
          ) : (
            <div className="study-card-review">
              <div className="study-card-count">{reviewQueue.length} of {reviewTotal} cards to review</div>
              <button className={`study-flashcard ${flipped ? "flipped" : ""}`} onClick={() => setFlipped(value => !value)}
                aria-label={flipped ? "Show flashcard question" : "Show flashcard answer"}>
                <span>{flipped ? "Back" : "Front"}</span>
                <strong>{flipped ? reviewQueue[0].back : reviewQueue[0].front}</strong>
                <small>{flipped ? "Select to flip back" : "Select to reveal the answer"}</small>
              </button>
              {flipped && (
                <>
                  <button className="link small" onClick={() => reveal(reviewQueue[0].page, reviewQueue[0].hint || reviewQueue[0].front)}>
                    <Icon name="file" size={13} /> Hint · page {reviewQueue[0].page}
                  </button>
                  <div className="study-review-actions">
                    <button className="btn ghost" onClick={() => markCard(false)}>Review again</button>
                    <button className="btn primary" onClick={() => markCard(true)}>I knew it</button>
                  </div>
                </>
              )}
              {actionButton("Create a new set", () => void generateFlashcards())}
            </div>
          )}
        </section>
      )}

      {tab === "summary" && (
        <section className="study-tool-content">
          <div className="study-tool-title">
            <span className="study-tool-icon"><Icon name="list" size={16} /></span>
            <div><h2>Document summary</h2></div>
          </div>
          {!study.summaries.length ? (
            <div className="study-tool-empty">
              <p>Create a short summary from the most relevant passages in this document.</p>
              {actionButton("Create summary", () => void generateSummary())}
            </div>
          ) : (
            <div className="study-summary">
              <div className="study-summary-range">
                <strong>Pages {currentSummary?.startPage ?? 1}-{currentSummary?.endPage ?? pdf.numPages}</strong>
                <small>Summary {summaryIndex + 1} of {study.summaries.length}</small>
              </div>
              {currentSummary?.lines.length ? currentSummary.lines.map((line, index) => (
                <p key={`${index}-${line.text}`}>
                  {line.text}{" "}
                  <button className="link small" onClick={() => reveal(line.page, line.text.slice(0, 80))}>page {line.endPage && line.endPage > line.page ? `${line.page}-${line.endPage}` : line.page}</button>
                </p>
              )) : (
                <p className="study-summary-empty">No readable text was found in pages {currentSummary?.startPage ?? 1}-{currentSummary?.endPage ?? pdf.numPages}. Recognize these pages or refresh this range.</p>
              )}
              <div className="study-summary-nav">
                <button className="study-summary-arrow" aria-label="Previous summary" title="Previous summary"
                  disabled={summaryIndex <= 0} onClick={() => moveSummary(-1)}>
                  <Icon name="chevronLeft" size={15} />
                </button>
                <button className="study-summary-refresh" disabled={busy} onClick={() => void generateSummary(currentSummary ?? undefined)}>
                  <Icon name="rotate" size={13} /> {busy ? "Reading document." : "Refresh summary"}
                </button>
                <button className="study-summary-arrow" aria-label="Next summary" title="Next summary"
                  disabled={summaryIndex >= study.summaries.length - 1} onClick={() => moveSummary(1)}>
                  <Icon name="chevronRight" size={15} />
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {error && <div className="study-tool-error" role="alert">
        <p>{error}</p>
        {error.startsWith("No searchable text") && <button className="link small" onClick={onRecognizeText}>Recognize text</button>}
      </div>}
    </div>
  );
}
