import type { ExamPaper } from "./examSchema";

const STOP = new Set([
  "this", "that", "with", "from", "have", "were", "which", "document", "text", "given", "answer",
  "question", "using", "based", "following", "contains", "according", "also", "into", "their",
  "there", "these", "those", "when", "what", "where", "will", "would", "could", "should", "about",
  "after", "before", "paper", "instruction", "instructions", "selected", "passage", "passages",
]);

function terms(value: string): string[] {
  return String(value ?? "").toLowerCase().match(/[a-z0-9]{4,}/g) ?? [];
}

/** Finds questions whose source was not copied from the document, such as questions built from system instructions. */
export function ungroundedExamQuestions(paper: ExamPaper, documentText: string): string[] {
  const documentTerms = new Set(terms(documentText));
  return paper.questions.flatMap((question, index) => {
    const sourceTerms = terms(question.source).filter(term => !STOP.has(term));
    if (sourceTerms.length === 0) return [`Question ${index + 1} has no document source.`];
    const hits = sourceTerms.filter(term => documentTerms.has(term)).length;
    return hits / sourceTerms.length < 0.5 ? [`Question ${index + 1} cites text that is not in the document.`] : [];
  });
}
