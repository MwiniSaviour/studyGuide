import type { ExamPaper, ExamQuestion, ExamType, TestMode } from "./examSchema";
import { buildQuiz } from "./study";

type Request = { mode: TestMode; examType: ExamType; count: number };

export function buildFallbackPaper({ mode, examType, count }: Request, documentText: string): ExamPaper {
  const quiz = buildQuiz(documentText, Math.max(1, count));
  const objective: ExamQuestion[] = quiz.map((question, index) => ({
    id: `fallback-question-${index + 1}`,
    kind: "mcq",
    section: "objective",
    prompt: question.prompt,
    page: question.page,
    source: question.explanation.slice(0, 300),
    hint: question.hint?.slice(0, 200),
    marks: 1,
    options: question.choices,
    correctIndex: question.answer,
    explanation: question.explanation,
  }));
  const standard = mode === "exam" && examType === "standard";
  const questions = standard ? objective.slice(0, Math.max(1, count - 1)) : objective.slice(0, count);
  if (standard && questions.length) {
    const first = quiz[0];
    questions.push({
      id: `fallback-question-${questions.length + 1}`,
      kind: "theory",
      section: "theory",
      prompt: `Explain the significance of ${first?.hint || "the main idea"} in this document.`,
      page: first?.page ?? 1,
      source: (first?.explanation ?? documentText).slice(0, 300),
      hint: first?.hint?.slice(0, 200),
      marks: 10,
      explanation: first?.explanation ?? "",
      criteria: ["Understanding", "Explanation", "Use of evidence"],
      rubricId: "theory-short",
    });
  }
  const blueprint = { objective: questions.filter(question => question.section === "objective").length,
    theory: questions.filter(question => question.section === "theory").length,
    practical: questions.filter(question => question.section === "practical").length };
  return {
    id: `fallback-paper-${Date.now().toString(36)}`,
    mode,
    examType,
    title: mode === "exam" ? "Document examination" : "Document quiz",
    instructions: "Answer all questions. Cite the page you used.",
    questions,
    totalMarks: questions.reduce((total, question) => total + question.marks, 0),
    blueprint,
    generatedAt: Date.now(),
    model: "document",
    reviewNotes: [],
  };
}
