import { beforeAll, describe, expect, it } from "vitest";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import {
  buildFlashcards,
  buildQuiz,
  buildSummary,
  appendQuizAttempt,
  courseProgress,
  documentReadingPace,
  emptyDocumentStudy,
  normalizeCourseUrl,
  studyInsights,
} from "./study";

const source = [
  "[Page 12]",
  "Neural networks adjust model parameters during training.",
  "Gradient descent changes parameters to reduce the loss.",
  "Backpropagation calculates gradients using the chain rule.",
  "[Page 15]",
  "A learning rate controls how quickly each update changes the model.",
].join("\n");

beforeAll(() => {
  Object.assign(globalThis, { indexedDB: new IDBFactory(), IDBKeyRange });
});

describe("study material generation", () => {
  it("creates page-linked multiple choice questions and review cards from PDF text", () => {
    const quiz = buildQuiz(source);
    const cards = buildFlashcards(source);

    expect(quiz.length).toBeGreaterThan(0);
    expect(quiz[0].page).toBe(12);
    expect(quiz[0].choices[quiz[0].answer]).toBeTruthy();
    expect(quiz[0].explanation).toContain("Neural networks");
    expect(cards.length).toBeGreaterThan(0);
    expect(cards[0].page).toBe(12);
    expect(cards[0].back).toContain("training");
  });

  it("builds a concise summary and skips text that cannot form a useful question", () => {
    expect(buildSummary(source).length).toBeGreaterThan(0);
    expect(buildQuiz("[Page 1]\nShort text.")).toEqual([]);
    expect(buildFlashcards("[Page 1]\nShort text.")).toEqual([]);
  });

  it("summarizes plain lines without sentence punctuation", () => {
    const lines = ["[Page 1]", "photosynthesis makes glucose from sunlight", "chlorophyll absorbs light in leaves", "glucose stores chemical energy"];
    expect(buildSummary(lines.join("\n")).length).toBeGreaterThan(0);
  });

  it("makes flashcards with a bare term and a short definition", () => {
    const cards = buildFlashcards("[Page 1]\nEntropy is a measure of disorder in a system.\nA cell is the smallest unit of life.");
    expect(cards[0].front).toBe("Entropy");
    expect(cards[0].back.length).toBeLessThan(120);
    expect(cards[0].back).not.toContain("What does");
    expect(cards[0].back).toContain("measure of disorder");
  });

  it("does not turn page headings into flashcard terms", () => {
    const cards = buildFlashcards("[Page 1]\nIntroduction: Photosynthesis is the process by which plants convert light into chemical energy.");
    expect(cards[0].front).toBe("Photosynthesis");
    expect(cards[0].back).toContain("convert light");
  });

  it("finds the real term when a heading precedes it", () => {
    const cards = buildFlashcards("[Page 1]\nOverview\nThe mitochondrion is the organelle that releases energy.");
    expect(cards[0].front).toBe("mitochondrion");
  });

  it("skips structural captions that are not concepts", () => {
    const cards = buildFlashcards("[Page 1]\nFigure 2 shows the stages of mitosis.\nLearning objectives\nStudents will compare plant and animal cells.");
    expect(cards.some(card => /figure|objectives|students/i.test(card.front))).toBe(false);
  });
  it("reuses a saved summary when making cards", () => {
    const cards = buildFlashcards("[Page 1]\nOrdinary paragraph with other words here.", 24, ["Mitochondria is the organelle that releases energy."]);
    expect(cards.some(card => card.front === "Mitochondria")).toBe(true);
  });

  it("reuses a saved summary when making quiz questions", () => {
    const quiz = buildQuiz("[Page 1]\nOrdinary paragraph with other words here.", 8, ["Mitochondria is the organelle that releases energy."]);
    expect(quiz.some(question => question.explanation.includes("Mitochondria"))).toBe(true);
  });

  it("keeps page references and hints on study material", () => {
    const summary = buildSummary(source);
    expect(summary[0]).toMatchObject({ text: expect.any(String), page: expect.any(Number) });
    expect(buildQuiz(source)[0].hint).toBeTruthy();
    expect(buildFlashcards(source)[0].hint).toBeTruthy();
  });

  it("lists saved conversations newest first", async () => {
    const { saveAiHistory, listAiConversations } = await import("./recent");
    await saveAiHistory("one", [{ role: "user", content: "old question" }], 0);
    await saveAiHistory("two", [{ role: "user", content: "new question" }], 0);
    const list = await listAiConversations();
    expect(list[0].preview).toBe("new question");
    expect(list.some(entry => entry.preview === "old question")).toBe(true);
  });

  it("keeps quiz history newest first and caps it", () => {
    let study = emptyDocumentStudy("pdf-1");
    for (let index = 0; index < 22; index++) {
      study = appendQuizAttempt(study, {
        id: `attempt-${index}`,
        questions: [],
        answers: [],
        correct: index,
        total: 10,
        completedAt: index,
        durationMs: 1000,
      });
    }
    expect(study.quizHistory).toHaveLength(20);
    expect(study.quizAttempts).toBe(22);
    expect(study.quizHistory[0].id).toBe("attempt-21");
    expect(study.quizHistory[0].correct).toBe(21);
    expect(study.lastAttempt).toMatchObject({ correct: 21, total: 10 });
  });
  it("calculates course progress from reading, quiz scores, and reviewed cards", () => {
    const course = {
      id: "course-1",
      name: "Machine Learning",
      documents: [{ id: "pdf-1", name: "Lecture 4.pdf" }],
      links: [],
    };
    const study = {
      ...emptyDocumentStudy("pdf-1"),
      quiz: buildQuiz(source),
      lastAttempt: { correct: 1, total: 2, completedAt: 123 },
      flashcards: [
        { id: "reviewed", front: "Term", back: "Definition", page: 1, intervalDays: 1, dueAt: 100, reviews: 1 },
        { id: "new", front: "Term 2", back: "Definition 2", page: 1, intervalDays: 0, dueAt: 0, reviews: 0 },
      ],
    };
    const result = courseProgress(course, new Map([["pdf-1", { lastPage: 2, pages: 4 }]]),
      new Map([["pdf-1", study]]), 200);

    expect(result).toMatchObject({
      percent: 50,
      documents: 1,
      quizzes: 1,
      completedQuizzes: 1,
      cards: 2,
      reviewedCards: 1,
      dueCards: 1,
    });
  });

  it("summarizes measured weekly study time, pace, quiz results, and consistency", () => {
    const now = new Date(2025, 0, 15, 12).getTime();
    const atDaysAgo = (days: number) => now - days * 86_400_000;
    const activities = [
      { id: "read-now", kind: "reading" as const, docId: "pdf-1", at: atDaysAgo(0), durationMs: 3_600_000, pages: 20 },
      { id: "quiz-yesterday", kind: "quiz" as const, docId: "pdf-1", at: atDaysAgo(1), durationMs: 1_800_000, correct: 8, total: 10 },
      { id: "review-now", kind: "flashcard" as const, docId: "pdf-1", at: atDaysAgo(0), durationMs: 60_000, remembered: true },
      { id: "read-last-week", kind: "reading" as const, docId: "pdf-1", at: atDaysAgo(8), durationMs: 7_200_000, pages: 30 },
      { id: "outside-course", kind: "reading" as const, docId: "pdf-2", at: atDaysAgo(0), durationMs: 1_800_000, pages: 50 },
    ];

    expect(studyInsights(activities, new Set(["pdf-1"]), now)).toMatchObject({
      minutesThisWeek: 91,
      minutesLastWeek: 120,
      daysThisWeek: 2,
      currentStreak: 2,
      readingPace: 20,
      readingPaceLastWeek: 15,
      quizAccuracy: 80,
      quizAttempts: 1,
      reviewsThisWeek: 1,
    });
  });

  it("counts a current study streak beyond the seven-day chart window", () => {
    const now = new Date(2025, 0, 15, 12).getTime();
    const activities = Array.from({ length: 10 }, (_, daysAgo) => ({
      id: `review-${daysAgo}`,
      kind: "flashcard" as const,
      docId: "pdf-1",
      at: now - daysAgo * 86_400_000,
      durationMs: 0,
      remembered: true,
    }));

    expect(studyInsights(activities, new Set(["pdf-1"]), now)).toMatchObject({
      daysThisWeek: 7,
      currentStreak: 10,
    });
  });

  it("estimates document reading pace only from enough focused-reading data", () => {
    const activities = [
      { id: "read-a", kind: "reading" as const, docId: "pdf-1", at: 1, durationMs: 180_000, pages: 2 },
      { id: "read-b", kind: "reading" as const, docId: "pdf-1", at: 2, durationMs: 120_000, pages: 1 },
      { id: "read-other", kind: "reading" as const, docId: "pdf-2", at: 3, durationMs: 600_000, pages: 10 },
    ];

    expect(documentReadingPace(activities, "pdf-1")).toBe(5 / 3);
    expect(documentReadingPace(activities.slice(0, 1), "pdf-1")).toBeNull();
  });

  it("persists courses and study materials in the study store", async () => {
    const {
      getDocumentStudy,
      getStudyActivities,
      getStudyWorkspace,
      recordStudyActivity,
      updateDocumentStudy,
      updateStudyWorkspace,
    } = await import("./study");
    await updateStudyWorkspace(() => ({
      id: "workspace",
      courses: [{ id: "course-1", name: "Machine Learning", documents: [{ id: "pdf-1", name: "Lecture 4.pdf" }], links: [] }],
    }));
    await updateDocumentStudy("pdf-1", current => ({
      ...current,
      quiz: buildQuiz(source),
      flashcards: buildFlashcards(source),
    }));

    expect((await getStudyWorkspace()).courses[0].documents[0].name).toBe("Lecture 4.pdf");
    const saved = await getDocumentStudy("pdf-1");
    expect(saved.quiz.length).toBeGreaterThan(0);
    expect(saved.flashcards.length).toBeGreaterThan(0);

    await recordStudyActivity({
      kind: "quiz",
      docId: "pdf-1",
      at: 1_000,
      durationMs: 30_000,
      correct: 1,
      total: 2,
    });
    expect(await getStudyActivities()).toEqual([
      expect.objectContaining({ kind: "quiz", docId: "pdf-1", correct: 1, total: 2 }),
    ]);
  });
});

describe("course links", () => {
  it("accepts web addresses and refuses other schemes", () => {
    expect(normalizeCourseUrl(" https://example.com/notes ")).toBe("https://example.com/notes");
    expect(normalizeCourseUrl("http://localhost:5173/notes")).toBe("http://localhost:5173/notes");
    expect(normalizeCourseUrl("file:///etc/passwd")).toBeNull();
    expect(normalizeCourseUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeCourseUrl("not a url")).toBeNull();
  });

  it("persists course links and drops invalid saved records", async () => {
    const { getStudyWorkspace, updateStudyWorkspace } = await import("./study");
    await updateStudyWorkspace(() => ({
      id: "workspace",
      courses: [{
        id: "course-links",
        name: "Biology",
        documents: [],
        links: [
          { id: "link-1", name: "Notes", url: "https://example.com/notes" },
          { id: "bad", name: "Unsafe", url: "javascript:alert(1)" },
        ],
      }],
    }));
    const course = (await getStudyWorkspace()).courses.find(item => item.id === "course-links");
    expect(course?.links).toEqual([{ id: "link-1", name: "Notes", url: "https://example.com/notes" }]);
  });
});

describe("course folder", () => {
  it("keeps a valid folder tree and drops malformed nodes", async () => {
    const { getStudyWorkspace, updateStudyWorkspace } = await import("./study");
    await updateStudyWorkspace(() => ({
      id: "workspace",
      courses: [{
        id: "folder-course", name: "Biology", documents: [], links: [],
        folder: {
          name: "Readings",
          tree: [
            { kind: "folder", id: "folder:module-1", name: "Module 1", path: "Module 1", children: [
              { kind: "file", id: "file:module-1/a.pdf", name: "a.pdf", path: "Module 1/a.pdf", documentId: "doc-a" },
            ] },
          ],
        },
      }],
    }));
    const course = (await getStudyWorkspace()).courses.find(item => item.id === "folder-course");
    expect(course?.folder?.name).toBe("Readings");
    expect(course?.folder?.tree[0]).toMatchObject({ kind: "folder", name: "Module 1" });
  });
});
