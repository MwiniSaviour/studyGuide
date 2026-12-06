import { getStudyRecord, updateStudyRecord } from "./recent";

export interface StudyDocument {
  id: string;
  name: string;
}

export interface StudyLink {
  id: string;
  name: string;
  url: string;
}

export interface CourseTreeFile {
  kind: "file";
  id: string;
  name: string;
  path: string;
  documentId: string;
}

export interface CourseTreeFolder {
  kind: "folder";
  id: string;
  name: string;
  path: string;
  children: CourseTreeNode[];
}

export type CourseTreeNode = CourseTreeFolder | CourseTreeFile;

export interface CourseFolder {
  name: string;
  tree: CourseTreeNode[];
}

export interface StudyCourse {
  id: string;
  name: string;
  documents: StudyDocument[];
  links: StudyLink[];
  folder?: CourseFolder;
}

/** Only web addresses can be opened inside the reader; other schemes are refused. */
export function normalizeCourseUrl(value: string): string | null {
  try {
    const text = value.trim();
    if (!text || text.length > 2000) return null;
    const url = new URL(text);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.href;
  } catch {
    return null;
  }
}

export interface StudyWorkspace {
  id: "workspace";
  courses: StudyCourse[];
}

export interface SummaryLine { text: string; page: number }

export interface SummarySection {
  id: string;
  startPage: number;
  endPage: number;
  lines: SummaryLine[];
  updatedAt: number;
  variant: number;
}

export interface StudyQuestion {
  id: string;
  prompt: string;
  choices: string[];
  answer: number;
  explanation: string;
  page: number;
  hint?: string;
}

export interface StudyFlashcard {
  id: string;
  front: string;
  back: string;
  page: number;
  hint?: string;
  intervalDays: number;
  dueAt: number;
  reviews?: number;
  lastReviewedAt?: number;
}

export interface QuizAttempt {
  correct: number;
  total: number;
  completedAt: number;
}

export interface DocumentStudy {
  id: string;
  quiz: StudyQuestion[];
  flashcards: StudyFlashcard[];
  summaries: SummarySection[];
  summaryIndex: number;
  lastAttempt: QuizAttempt | null;
}

export interface CourseProgress {
  percent: number;
  documents: number;
  quizzes: number;
  completedQuizzes: number;
  cards: number;
  reviewedCards: number;
  dueCards: number;
}

export interface StudyActivity {
  id: string;
  kind: "reading" | "quiz" | "flashcard";
  docId: string;
  at: number;
  durationMs: number;
  pages?: number;
  correct?: number;
  total?: number;
  remembered?: boolean;
}

export interface StudyInsights {
  minutesThisWeek: number;
  minutesLastWeek: number;
  daysThisWeek: number;
  currentStreak: number;
  readingPace: number | null;
  readingPaceLastWeek: number | null;
  quizAccuracy: number | null;
  quizAttempts: number;
  reviewsThisWeek: number;
  dailyMinutes: { label: string; minutes: number }[];
}

interface StudyActivityLog {
  id: "analytics";
  events: StudyActivity[];
}

export async function getStudyActivities(): Promise<StudyActivity[]> {
  const saved = await getStudyRecord<StudyActivityLog>("analytics");
  return Array.isArray(saved?.events) ? saved.events.filter(isStudyActivity) : [];
}

export async function recordStudyActivity(activity: Omit<StudyActivity, "id">) {
  const event: StudyActivity = { ...activity, id: crypto.randomUUID() };
  await updateStudyRecord<StudyActivityLog>("analytics", current => ({
    id: "analytics",
    events: [...(Array.isArray(current?.events) ? current.events.filter(isStudyActivity) : []), event].slice(-2000),
  }));
  const channel = new BroadcastChannel("studyguide:study-changed");
  channel.postMessage({ analytics: true });
  channel.close();
}

export function studyInsights(activities: StudyActivity[], documentIds: Set<string>, now = Date.now()): StudyInsights {
  const relevant = activities.filter(activity => documentIds.has(activity.docId) && isStudyActivity(activity));
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const weekStart = new Date(today);
  weekStart.setDate(weekStart.getDate() - 6);
  const previousStart = new Date(weekStart);
  previousStart.setDate(previousStart.getDate() - 7);
  const keyFor = (value: number) => {
    const date = new Date(value);
    return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  };
  const inThisWeek = relevant.filter(activity => activity.at >= weekStart.getTime() && activity.at <= now);
  const inLastWeek = relevant.filter(activity =>
    activity.at >= previousStart.getTime() && activity.at < weekStart.getTime());
  const dailyMinutes: StudyInsights["dailyMinutes"] = [];
  const days = new Set(inThisWeek.map(activity => keyFor(activity.at)));
  const allActivityDays = new Set(relevant.filter(activity => activity.at <= now).map(activity => keyFor(activity.at)));

  for (let offset = 6; offset >= 0; offset--) {
    const day = new Date(today);
    day.setDate(day.getDate() - offset);
    const dayKey = keyFor(day.getTime());
    const minutes = relevant.filter(activity => activity.at <= now && keyFor(activity.at) === dayKey)
      .reduce((sum, activity) => sum + activity.durationMs, 0) / 60_000;
    dailyMinutes.push({
      label: day.toLocaleDateString(undefined, { weekday: "short" }),
      minutes: Math.round(minutes * 10) / 10,
    });
  }

  const readingPaceFor = (events: StudyActivity[]) => {
    const reading = events.filter(activity => activity.kind === "reading");
    const duration = reading.reduce((sum, activity) => sum + activity.durationMs, 0);
    const pages = reading.reduce((sum, activity) => sum + (activity.pages ?? 0), 0);
    return duration >= 5 * 60_000 && pages >= 3 ? pages / (duration / 3_600_000) : null;
  };
  const quizEvents = relevant.filter(activity => activity.kind === "quiz" &&
    activity.at >= now - 30 * 86_400_000 && activity.total && activity.total > 0);
  const quizTotal = quizEvents.reduce((sum, activity) => sum + (activity.total ?? 0), 0);
  const quizCorrect = quizEvents.reduce((sum, activity) => sum + (activity.correct ?? 0), 0);
  let currentStreak = 0;
  let streakDay = new Date(today);
  if (!allActivityDays.has(keyFor(streakDay.getTime()))) {
    streakDay.setDate(streakDay.getDate() - 1);
    if (!allActivityDays.has(keyFor(streakDay.getTime()))) streakDay = new Date(0);
  }
  while (streakDay.getTime() > 0 && allActivityDays.has(keyFor(streakDay.getTime()))) {
    currentStreak++;
    streakDay.setDate(streakDay.getDate() - 1);
  }

  return {
    minutesThisWeek: Math.round(inThisWeek.reduce((sum, activity) => sum + activity.durationMs, 0) / 60_000 * 10) / 10,
    minutesLastWeek: Math.round(inLastWeek.reduce((sum, activity) => sum + activity.durationMs, 0) / 60_000 * 10) / 10,
    daysThisWeek: days.size,
    currentStreak,
    readingPace: readingPaceFor(inThisWeek),
    readingPaceLastWeek: readingPaceFor(inLastWeek),
    quizAccuracy: quizTotal ? Math.round(quizCorrect / quizTotal * 100) : null,
    quizAttempts: quizEvents.length,
    reviewsThisWeek: inThisWeek.filter(activity => activity.kind === "flashcard").length,
    dailyMinutes,
  };
}

export function documentReadingPace(activities: StudyActivity[], docId: string): number | null {
  const reading = activities.filter(activity => activity.docId === docId && activity.kind === "reading" &&
    isStudyActivity(activity));
  const durationMs = reading.reduce((sum, activity) => sum + activity.durationMs, 0);
  const pages = reading.reduce((sum, activity) => sum + (activity.pages ?? 0), 0);
  return durationMs >= 5 * 60_000 && pages >= 3 ? durationMs / 60_000 / pages : null;
}

export function courseProgress(course: StudyCourse, recent: Map<string, { lastPage: number; pages: number }>,
  studies: Map<string, DocumentStudy>, now = Date.now()): CourseProgress {
  let readingTotal = 0;
  let quizzes = 0;
  let completedQuizzes = 0;
  let quizScore = 0;
  let cards = 0;
  let reviewedCards = 0;
  let dueCards = 0;

  for (const document of course.documents) {
    const recentFile = recent.get(document.id);
    if (recentFile && recentFile.pages > 0) {
      readingTotal += Math.min(1, Math.max(0, recentFile.lastPage / recentFile.pages));
    }
    const saved = studies.get(document.id);
    if (!saved) continue;
    if (saved.quiz.length) {
      quizzes++;
      if (saved.lastAttempt && saved.lastAttempt.total > 0) {
        completedQuizzes++;
        quizScore += Math.min(1, Math.max(0, saved.lastAttempt.correct / saved.lastAttempt.total));
      }
    }
    for (const card of saved.flashcards) {
      cards++;
      const reviewed = (card.reviews ?? (card.intervalDays > 0 ? 1 : 0)) > 0;
      if (reviewed) {
        reviewedCards++;
        if (card.dueAt <= now) dueCards++;
      }
    }
  }

  const signals: number[] = [];
  if (course.documents.length) signals.push(readingTotal / course.documents.length);
  if (quizzes) signals.push(quizScore / quizzes);
  if (cards) signals.push(reviewedCards / cards);
  return {
    percent: signals.length ? Math.round(signals.reduce((sum, value) => sum + value, 0) / signals.length * 100) : 0,
    documents: course.documents.length,
    quizzes,
    completedQuizzes,
    cards,
    reviewedCards,
    dueCards,
  };
}

const EMPTY_WORKSPACE: StudyWorkspace = { id: "workspace", courses: [] };
export const emptyDocumentStudy = (docId: string): DocumentStudy => ({
  id: `document:${docId}`,
  quiz: [],
  flashcards: [],
  summaries: [],
  summaryIndex: 0,
  lastAttempt: null,
});

function sanitizeTree(value: unknown, depth = 0): CourseTreeNode[] | null {
  if (!Array.isArray(value) || depth > 12) return null;
  const nodes: CourseTreeNode[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") return null;
    const node = raw as Record<string, unknown>;
    if (typeof node.id !== "string" || typeof node.name !== "string" || typeof node.path !== "string") return null;
    if (node.kind === "folder") {
      const children = sanitizeTree(node.children, depth + 1);
      if (!children) return null;
      nodes.push({ kind: "folder", id: node.id, name: node.name, path: node.path, children });
    } else if (node.kind === "file") {
      if (typeof node.documentId !== "string") return null;
      nodes.push({ kind: "file", id: node.id, name: node.name, path: node.path, documentId: node.documentId });
    } else return null;
    if (nodes.length > 500) return null;
  }
  return nodes;
}

export async function getStudyWorkspace() {
  const saved = await getStudyRecord<StudyWorkspace>("workspace");
  if (!saved || !Array.isArray(saved.courses)) return EMPTY_WORKSPACE;
  return {
    id: "workspace" as const,
    courses: saved.courses.filter(course => course && typeof course.id === "string" &&
      typeof course.name === "string" && Array.isArray(course.documents))
      .map(course => ({
        id: course.id,
        name: course.name,
        documents: course.documents.filter(doc => doc && typeof doc.id === "string" && typeof doc.name === "string"),
        links: Array.isArray(course.links) ? course.links.filter((link): link is StudyLink =>
          !!link && typeof link.id === "string" && typeof link.name === "string" &&
          typeof link.url === "string" && normalizeCourseUrl(link.url) !== null) : [],
        ...(course.folder && typeof course.folder.name === "string" ?
          (() => {
            const tree = sanitizeTree(course.folder!.tree);
            return tree ? { folder: { name: course.folder!.name, tree } } : {};
          })() : {}),
      })),
  };
}

export function updateStudyWorkspace(update: (workspace: StudyWorkspace) => StudyWorkspace) {
  return updateStudyRecord<StudyWorkspace>("workspace", current => update(
    current && Array.isArray(current.courses) ? current : EMPTY_WORKSPACE,
  ));
}

export async function getDocumentStudy(docId: string) {
  const saved = await getStudyRecord<DocumentStudy>(`document:${docId}`);
  if (!saved) return emptyDocumentStudy(docId);
  const legacy = (saved as DocumentStudy & { summary?: unknown }).summary;
  const parsed = normalizeSummarySections(saved.summaries);
  const summaries = parsed.length ? parsed : migrateSummarySections(normalizeSummary(legacy));
  const summaryIndex = Number.isInteger(saved.summaryIndex)
    ? Math.min(Math.max(0, saved.summaryIndex), Math.max(0, summaries.length - 1)) : 0;
  return {
    id: `document:${docId}`,
    quiz: Array.isArray(saved.quiz) ? saved.quiz.filter(isStudyQuestion) : [],
    flashcards: Array.isArray(saved.flashcards) ? saved.flashcards.filter(isFlashcard) : [],
    summaries,
    summaryIndex,
    lastAttempt: saved.lastAttempt && Number.isFinite(saved.lastAttempt.correct) && Number.isFinite(saved.lastAttempt.total)
      ? saved.lastAttempt : null,
  };
}

export function updateDocumentStudy(docId: string, update: (study: DocumentStudy) => DocumentStudy) {
  const id = `document:${docId}`;
  return updateStudyRecord<DocumentStudy>(id, current => {
    const raw = (current ?? {}) as DocumentStudy & { summary?: unknown };
    const parsed = normalizeSummarySections(raw.summaries);
    const summaries = parsed.length ? parsed : migrateSummarySections(normalizeSummary(raw.summary));
    const next = update({
      ...emptyDocumentStudy(docId),
      ...(current ?? emptyDocumentStudy(docId)),
      quiz: Array.isArray(current?.quiz) ? current.quiz.filter(isStudyQuestion) : [],
      flashcards: Array.isArray(current?.flashcards) ? current.flashcards.filter(isFlashcard) : [],
      summaries,
      summaryIndex: Number.isInteger(current?.summaryIndex) ? current!.summaryIndex : 0,
    });
    const nextSummaries = normalizeSummarySections(next.summaries);
    return {
      ...next,
      summaries: nextSummaries,
      summaryIndex: Number.isInteger(next.summaryIndex)
        ? Math.min(Math.max(0, next.summaryIndex), Math.max(0, nextSummaries.length - 1)) : 0,
    };
  });
}

function normalizeSummary(value: unknown): SummaryLine[] {
  if (!Array.isArray(value)) return [];
  return value.map(line => {
    if (typeof line === "string") return { text: line, page: 1 };
    if (line && typeof line === "object" && typeof (line as SummaryLine).text === "string"
      && Number.isFinite((line as SummaryLine).page)) {
      return { text: (line as SummaryLine).text, page: (line as SummaryLine).page };
    }
    return null;
  }).filter((line): line is SummaryLine => line !== null);
}

function normalizeSummarySections(value: unknown): SummarySection[] {
  if (!Array.isArray(value)) return [];
  const sections: SummarySection[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const section = raw as Partial<SummarySection>;
    const startPage = Number(section.startPage);
    const endPage = Number(section.endPage);
    if (!Number.isInteger(startPage) || !Number.isInteger(endPage) || startPage < 1 || endPage < startPage) continue;
    sections.push({
      id: typeof section.id === "string" && section.id ? section.id : `summary-${startPage}-${endPage}`,
      startPage,
      endPage,
      lines: normalizeSummary(section.lines),
      updatedAt: Number.isFinite(section.updatedAt) ? Number(section.updatedAt) : 0,
      variant: Number.isFinite(section.variant) ? Math.max(0, Math.trunc(Number(section.variant))) : 0,
    });
  }
  return sections.sort((a, b) => a.startPage - b.startPage || a.endPage - b.endPage);
}

function isStudyQuestion(value: unknown): value is StudyQuestion {
  if (!value || typeof value !== "object") return false;
  const question = value as StudyQuestion;
  return typeof question.id === "string" && typeof question.prompt === "string" &&
    Array.isArray(question.choices) && question.choices.every(choice => typeof choice === "string") &&
    Number.isInteger(question.answer) && question.answer >= 0 && question.answer < question.choices.length &&
    typeof question.explanation === "string" && Number.isFinite(question.page) &&
    (question.hint === undefined || typeof question.hint === "string");
}

function isFlashcard(value: unknown): value is StudyFlashcard {
  if (!value || typeof value !== "object") return false;
  const card = value as StudyFlashcard;
  return typeof card.id === "string" && typeof card.front === "string" && typeof card.back === "string" &&
    Number.isFinite(card.page) && Number.isFinite(card.intervalDays) && Number.isFinite(card.dueAt) &&
    (card.hint === undefined || typeof card.hint === "string");
}

function isStudyActivity(value: unknown): value is StudyActivity {
  if (!value || typeof value !== "object") return false;
  const activity = value as StudyActivity;
  return typeof activity.id === "string" &&
    (activity.kind === "reading" || activity.kind === "quiz" || activity.kind === "flashcard") &&
    typeof activity.docId === "string" && Number.isFinite(activity.at) &&
    Number.isFinite(activity.durationMs) && activity.durationMs >= 0 &&
    (activity.pages === undefined || Number.isFinite(activity.pages) && activity.pages >= 0) &&
    (activity.correct === undefined || Number.isFinite(activity.correct)) &&
    (activity.total === undefined || Number.isFinite(activity.total)) &&
    (activity.remembered === undefined || typeof activity.remembered === "boolean");
}

interface SourceSentence {
  text: string;
  page: number;
}

const stopWords = new Set([
  "about", "after", "again", "also", "among", "because", "before", "being", "between", "could", "does",
  "during", "each", "from", "have", "into", "more", "most", "other", "over", "same", "should", "some",
  "such", "than", "that", "their", "there", "these", "they", "this", "those", "through", "under", "using",
  "very", "which", "while", "where", "when", "with", "would", "your",
]);

function sourceSentences(text: string): SourceSentence[] {
  const pages = [...text.matchAll(/\[Page\s+(\d+)\]\s*([\s\S]*?)(?=\n\[Page\s+\d+\]|\s*$)/g)];
  const blocks = pages.length ? pages.map(match => ({ page: Number(match[1]), text: match[2] })) : [{ page: 1, text }];
  return blocks.flatMap(block => block.text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
    .map(sentence => sentence.trim())
    .filter(sentence => sentence.length >= 35 && sentence.split(/\s+/).length >= 6)
    .map(sentence => ({ text: sentence, page: block.page })));
}

function termsIn(text: string) {
  return [...new Set(text.match(/\b[a-zA-Z][a-zA-Z'-]{4,}\b/g) ?? [])]
    .filter(term => !stopWords.has(term.toLowerCase()));
}

function escapeRegex(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const SUMMARY_WINDOW = 10;

export function summaryWindows(numPages: number, size = SUMMARY_WINDOW) {
  const pages = Math.max(1, Math.trunc(numPages));
  const step = Math.max(1, Math.trunc(size));
  const windows: { startPage: number; endPage: number }[] = [];
  for (let start = 1; start <= pages; start += step) {
    windows.push({ startPage: start, endPage: Math.min(pages, start + step - 1) });
  }
  return windows;
}

function termsSet(text: string) {
  return new Set(termsIn(text).map(term => term.toLowerCase()));
}

function jaccard(left: Set<string>, right: Set<string>) {
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const term of left) if (right.has(term)) shared++;
  return shared / (left.size + right.size - shared);
}

function trimSummaryLine(text: string) {
  const clean = text.trim();
  if (clean.length <= 280) return clean;
  const cut = clean.slice(0, 280);
  const boundary = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "), cut.lastIndexOf(", "));
  if (boundary >= 100) return cut.slice(0, boundary + 1).trim();
  return `${cut.replace(/\s+\S*$/, "").trim()}…`;
}

/** Builds one coherent extractive summary from the sentences inside a page window. */
export function buildSectionSummary(text: string, startPage: number, endPage: number, limit = 6, variant = 0) {
  const sentences = sourceSentences(text)
    .filter(sentence => sentence.page >= startPage && sentence.page <= endPage)
    .map((sentence, index) => ({ ...sentence, index, terms: termsSet(sentence.text) }))
    .filter(sentence => sentence.terms.size > 0);
  if (!sentences.length) return [];

  const frequencies = new Map<string, number>();
  for (const sentence of sentences) {
    for (const term of sentence.terms) frequencies.set(term, (frequencies.get(term) ?? 0) + 1);
  }
  const raw = sentences.map(sentence => {
    const terms = termsIn(sentence.text);
    const termScore = terms.reduce((sum, term) => sum + 1 / (frequencies.get(term.toLowerCase()) ?? 1), 0)
      / Math.sqrt(terms.length || 1);
    const centrality = sentences.length === 1 ? 1
      : sentences.reduce((sum, other) => other === sentence ? sum : sum + jaccard(sentence.terms, other.terms), 0)
        / (sentences.length - 1);
    return { sentence, termScore, centrality };
  });
  const maxTerm = Math.max(...raw.map(item => item.termScore), 1);
  const maxCentral = Math.max(...raw.map(item => item.centrality), 1);
  const scored = raw.map(item => ({
    ...item,
    base: item.centrality / maxCentral + 0.15 * item.termScore / maxTerm,
  }));
  const ranked = [...scored].sort((a, b) => b.base - a.base || a.sentence.index - b.sentence.index);
  const start = ranked[Math.min(Math.abs(Math.trunc(variant)), Math.min(2, ranked.length - 1))];
  const chosen = [start];
  const remaining = ranked.filter(item => item !== start);
  const eligible = ranked.slice(0, Math.max(1, Math.ceil(ranked.length * 0.75)));

  while (chosen.length < Math.max(1, limit)) {
    let best: typeof scored[number] | null = null;
    let bestScore = -Infinity;
    for (const candidate of remaining) {
      if (!eligible.includes(candidate)) continue;
      const relatedness = Math.max(...chosen.map(item => jaccard(candidate.sentence.terms, item.sentence.terms)), 0);
      const redundancy = chosen.reduce((sum, item) => sum + jaccard(candidate.sentence.terms, item.sentence.terms), 0) / chosen.length;
      const score = 0.6 * candidate.base + 0.3 * relatedness - 0.2 * redundancy;
      if (score > bestScore) { bestScore = score; best = candidate; }
    }
    if (!best || bestScore < 0.08) break;
    chosen.push(best);
  }

  return chosen
    .sort((a, b) => a.sentence.index - b.sentence.index)
    .map(item => ({ text: trimSummaryLine(item.sentence.text), page: item.sentence.page }));
}

export function buildSummarySections(text: string, numPages: number, limit = 6, variant = 0): SummarySection[] {
  return summaryWindows(numPages).map(window => ({
    id: `summary-${window.startPage}-${window.endPage}`,
    startPage: window.startPage,
    endPage: window.endPage,
    lines: buildSectionSummary(text, window.startPage, window.endPage, limit, variant),
    updatedAt: Date.now(),
    variant,
  }));
}

export function migrateSummarySections(lines: (string | SummaryLine)[]): SummarySection[] {
  const groups = new Map<number, SummaryLine[]>();
  for (const line of normalizeSummary(lines)) {
    const start = Math.max(1, Math.floor((Math.max(1, line.page) - 1) / SUMMARY_WINDOW) * SUMMARY_WINDOW + 1);
    const list = groups.get(start) ?? [];
    list.push(line);
    groups.set(start, list);
  }
  return [...groups.entries()].sort(([a], [b]) => a - b).map(([start, grouped]) => ({
    id: `summary-${start}-${start + SUMMARY_WINDOW - 1}`,
    startPage: start,
    endPage: start + SUMMARY_WINDOW - 1,
    lines: grouped.sort((a, b) => a.page - b.page),
    updatedAt: 0,
    variant: 0,
  }));
}
export function buildQuiz(text: string, limit = 8, summary: (string | SummaryLine)[] = []): StudyQuestion[] {
  const saved = summary.map(line => {
    const raw = typeof line === "string" ? line : line.text;
    return {
      page: typeof line === "string" ? Number(raw.match(/\[Page\s+(\d+)\]/)?.[1] ?? 1) : line.page,
      text: raw.replace(/\[Page\s+\d+\]/g, "").trim(),
    };
  }).filter(line => line.text.length >= 35);
  const sentences = [...saved, ...sourceSentences(text)];
  const allTerms = [...new Set(sentences.flatMap(sentence => termsIn(sentence.text)))];
  if (allTerms.length < 2) return [];
  const questions: StudyQuestion[] = [];
  const used = new Set<string>();

  for (const [index, sentence] of sentences.entries()) {
    const answerTerm = termsIn(sentence.text).find(term => allTerms.includes(term) && !used.has(term.toLowerCase()));
    if (!answerTerm) continue;
    const distractors = allTerms.filter(term => term.toLowerCase() !== answerTerm.toLowerCase())
      .sort((a, b) => Math.abs(a.length - answerTerm.length) - Math.abs(b.length - answerTerm.length))
      .slice(0, 3);
    const choices = [answerTerm, ...distractors];
    if (choices.length < 2) continue;
    const prompt = sentence.text.replace(new RegExp(`\\b${escapeRegex(answerTerm)}\\b`, "i"), "_____");
    questions.push({
      id: `q-${sentence.page}-${index}-${answerTerm.toLowerCase()}`,
      prompt: `Choose the term that completes this statement:\n${prompt}`,
      choices,
      answer: 0,
      explanation: sentence.text,
      page: sentence.page,
      hint: answerTerm,
    });
    used.add(answerTerm.toLowerCase());
    if (questions.length >= limit) break;
  }
  return questions;
}

function cardFrom(sentence: SourceSentence, used: Set<string>): StudyFlashcard | null {
  const pattern = /^(.*?)\s+(?:is|are|means|refers to)\s+(.+)$/i;
  const match = sentence.text.match(pattern);
  const lead = match ? match[1] : termsIn(sentence.text)[0] ?? "";
  const term = lead.replace(/^(?:a|an|the)\s+/i, "").split(/\s+/)[0].replace(/[^A-Za-z0-9-]/g, "");
  if (!term || used.has(term.toLowerCase())) return null;
  const definition = (match ? match[2] : sentence.text)
    .replace(/[.;,:\s]+$/, "").trim().slice(0, 120);
  if (!definition) return null;
  used.add(term.toLowerCase());
  return {
    id: `f-${sentence.page}-${used.size}-${term.toLowerCase()}`,
    front: term,
    back: definition,
    page: sentence.page,
    hint: term,
    intervalDays: 0,
    dueAt: 0,
    reviews: 0,
  };
}

export function buildFlashcards(text: string, limit = 24, summary: (string | SummaryLine)[] = []): StudyFlashcard[] {
  const cards: StudyFlashcard[] = [];
  const used = new Set<string>();
  const fromSummary = summary.map(line => {
    const raw = typeof line === "string" ? line : line.text;
    return {
      page: typeof line === "string" ? Number(raw.match(/\[Page\s+(\d+)\]/)?.[1] ?? 1) : line.page,
      text: raw.replace(/\[Page\s+\d+\]/g, "").trim(),
    };
  })
    .filter(line => line.text.length >= 10)
    .sort((a, b) => a.page - b.page);
  for (const sentence of [...fromSummary, ...sourceSentences(text)]) {
    const card = cardFrom(sentence, used);
    if (card) cards.push(card);
    if (cards.length >= limit) break;
  }
  return cards;
}

export function buildSummary(text: string, limit = 5) {
  const pages = sourceSentences(text).map(sentence => sentence.page);
  const lastPage = Math.max(1, ...pages);
  return buildSectionSummary(text, 1, lastPage, limit, 0);
}
