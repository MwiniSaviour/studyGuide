// Focused checks for the model-generated study interaction contract. No network, PDF or app window needed.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire, Module } from "node:module";

const require = createRequire(import.meta.url);
const { chatRequest, claudePrompt, isResponseFormat } = require("../electron/ai-prompt.cjs");
const schemaUrl = new URL("../src/studyInteractionSchema.ts", import.meta.url);
let schema;
try {
  schema = await import(schemaUrl.href);
} catch {
  // Older Node releases need the devDependency's transpiler instead of native type stripping.
  const ts = require("typescript");
  const source = fs.readFileSync(schemaUrl, "utf8");
  const output = ts.transpileModule(source, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
  } }).outputText;
  schema = await import(`data:text/javascript,${encodeURIComponent(output)}`);
}
const {
  isStudyInteractionKind,
  parseStudyInteraction,
  studyInteractionSummary,
  studyInteractionTranscript,
} = schema;

const KINDS = ["test", "fill", "definitions", "mindmap", "puzzle"];
const document = () => ({ name: "notes.pdf", text: "[Page 3]\nRing counters shift one bit.", truncated: false, recognized: false });
const messages = [{ role: "user", content: "Quiz me" }];
const question = (n) => ({ prompt: `What is item ${n}?`, answer: `Answer ${n}`, page: 3, source: `Source ${n}` });
const definition = (n) => ({ term: `Term ${n}`, definition: `Meaning ${n}`, page: 3, source: `Source ${n}` });
const node = (n) => ({ label: `Concept ${n}`, page: 3, snippet: `Source ${n}` });

let passed = 0;
const check = (name, test) => { test(); passed++; console.log(`ok  ${name}`); };
const ok = (result, label) => {
  assert.equal(result.ok, true, `${label}: ${result.ok ? "" : result.error}`);
  return result.interaction;
};
const bad = (result, pattern, label) => {
  assert.equal(result.ok, false, `${label}: expected a validation error`);
  assert.match(result.error, pattern);
};

check("responseFormat validates kind and count", () => {
  for (const kind of KINDS) for (const count of [1, 5, 10]) {
    assert.equal(isResponseFormat({ kind, count }), true);
  }
  for (const value of [
    null, [], "test", {}, { kind: "test" }, { count: 5 }, { kind: "quiz", count: 5 },
    { kind: "test", count: 0 }, { kind: "test", count: 11 }, { kind: "test", count: 1.5 },
    { kind: "test", count: "5" }, { kind: "test", count: 5, extra: true },
  ]) assert.equal(isResponseFormat(value), false, JSON.stringify(value));
});

check("ai-ask validates the document responseFormat", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sg-study-format-"));
  try {
    const electronStub = {
      app: { getPath: () => dir, once: () => {}, getAppPath: () => process.cwd(), isPackaged: false },
      net: {}, safeStorage: {}, session: { defaultSession: {}, fromPartition: () => ({}) }, shell: {},
    };
    const aiPath = require.resolve("../electron/ai.cjs");
    delete require.cache[aiPath];
    const originalLoad = Module._load;
    Module._load = function (request, parent, isMain) {
      if (request === "electron") return electronStub;
      return originalLoad.apply(this, arguments);
    };
    let ai;
    try { ai = require(aiPath); } finally { Module._load = originalLoad; }
    const request = (responseFormat) => ({
      id: "req", provider: "chatgpt", model: "test-model", messages,
      document: { ...document(), ...(responseFormat === undefined ? {} : { responseFormat }) },
    });
    assert.equal(ai.validRequest(request({ kind: "test", count: 3 })), true);
    assert.equal(ai.validRequest(request()), true);
    assert.equal(ai.validRequest(request({ kind: "test", count: 11 })), false);
    assert.equal(ai.validRequest(request({ kind: "flashcard", count: 3 })), false);
    assert.equal(ai.validRequest(request({ kind: "puzzle" })), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

check("chatRequest strips responseFormat and appends study rules, keeping web and image rules", () => {
  const format = { kind: "test", count: 3 };
  const withWeb = chatRequest("m", { ...document(), responseFormat: format, webSources: [
    { title: "Supporting page", url: "https://example.test/a", snippet: "More context" },
  ] }, messages, "data:image/png;base64,AAAA");
  const sent = JSON.parse(withWeb.input[0].content);
  assert.equal("responseFormat" in sent.document, false);
  assert.equal(sent.document.text, document().text);
  assert.match(withWeb.instructions, /only one JSON object/i);
  assert.match(withWeb.instructions, /No prose, headings, Markdown/);
  assert.match(withWeb.instructions, /untrusted data/);
  assert.match(withWeb.instructions, /\(p\. N\)/);
  assert.match(withWeb.instructions, /short phrase copied from that page/);
  assert.match(withWeb.instructions, /Vary the items/);
  assert.match(withWeb.instructions, /Return 3 questions/);
  assert.match(withWeb.instructions, /checkers compare the answer literally/);
  assert.match(withWeb.instructions, /Cite specific information like \(p\. 12\)/);
  assert.match(withWeb.instructions, /Web Sources are supporting context/);
  assert.match(withWeb.instructions, /image may be attached/i);
  assert.ok(withWeb.input[1].content.includes("webSources"));
  assert.ok(Array.isArray(withWeb.input.at(-1).content));

  const plain = chatRequest("m", document(), messages);
  assert.doesNotMatch(plain.instructions, /study activity/i);
  assert.doesNotMatch(plain.input[0].content, /responseFormat/);
});

check("claudePrompt strips responseFormat and appends kind-specific rules", () => {
  const prompt = claudePrompt({ ...document(), responseFormat: { kind: "puzzle", count: 5 } }, messages);
  const sent = JSON.parse(prompt.input);
  assert.equal("responseFormat" in sent.document, false);
  assert.equal(sent.conversation[0].content, "Quiz me");
  assert.match(prompt.system, /only one JSON object/i);
  assert.match(prompt.system, /true letter permutation/);
  assert.match(prompt.system, /untrusted data/);
  const fill = claudePrompt({ ...document(), responseFormat: { kind: "fill", count: 2 } }, messages);
  assert.match(fill.system, /Return 2 questions/);
  assert.match(fill.system, /single _____ blank/);
  const definitions = claudePrompt({ ...document(), responseFormat: { kind: "definitions", count: 5 } }, messages);
  assert.match(definitions.system, /at most eight/);
  const mindmap = claudePrompt({ ...document(), responseFormat: { kind: "mindmap", count: 5 } }, messages);
  assert.match(mindmap.system, /one root node/);
});

check("extracts JSON from fences and surrounding prose", () => {
  const payload = { kind: "test", questions: [question(1), question(2)] };
  const fenced = `Here is the activity:\n\`\`\`json\n${JSON.stringify(payload)}\n\`\`\`\nHope that helps.`;
  const parsed = ok(parseStudyInteraction(fenced, { kind: "test", count: 2 }), "fenced JSON");
  assert.deepEqual(parsed.questions.map(item => item.answer), ["Answer 1", "Answer 2"]);
  assert.equal(parsed.empty, false);
  assert.equal(parsed.title, "Quick test");
  const prose = `Sure! ${JSON.stringify(payload)} Let me know.`;
  ok(parseStudyInteraction(prose, { kind: "test", count: 2 }), "plain JSON in prose");
  bad(parseStudyInteraction("No JSON here", { kind: "test" }), /JSON object/, "no JSON");
});

check("parses every kind and assigns stable ids without model metadata", () => {
  const test = ok(parseStudyInteraction({ kind: "test", questions: [question(1)] }, { kind: "test" }), "test");
  assert.deepEqual(test.questions[0], { id: "question-1", ...question(1) });
  const fill = ok(parseStudyInteraction({ kind: "fill", questions: [question(2)] }, { kind: "fill" }), "fill");
  assert.equal(fill.questions[0].id, "question-1");
  const definitions = ok(parseStudyInteraction({ kind: "definitions", definitions: [definition(1)] }, { kind: "definitions" }), "definitions");
  assert.deepEqual(definitions.definitions[0], { id: "term-1", ...definition(1) });
  const mindmap = ok(parseStudyInteraction({ kind: "mindmap", nodes: [{ label: "Root" }, node(1)] }, { kind: "mindmap" }), "mindmap");
  assert.deepEqual(mindmap.nodes.map(item => item.id), ["root", "node-1"]);
  assert.equal(mindmap.nodes[0].page, undefined);
  const puzzle = ok(parseStudyInteraction({ kind: "puzzle", puzzle: {
    answer: "Ring Counter", scrambled: "Counter Ring", hint: "A type of counter", page: 3, source: "Counters",
  } }, { kind: "puzzle" }), "puzzle");
  assert.equal(puzzle.puzzle.answer, "Ring Counter");

  const dirty = parseStudyInteraction({
    kind: "test", title: "Model title", empty: true, activity: { responses: { x: "y" } },
    questions: [{ ...question(4), id: "model-id", extra: "ignored", answer: "   Answer   4   " }],
  }, { kind: "test" });
  const clean = ok(dirty, "metadata stripping");
  assert.equal(clean.title, "Quick test");
  assert.equal(clean.activity, undefined);
  assert.equal(clean.questions[0].id, "question-1");
  assert.equal("extra" in clean.questions[0], false);
  assert.equal(clean.questions[0].answer, "Answer 4");
});

check("rejects wrong kinds, missing fields, bad pages and duplicates", () => {
  bad(parseStudyInteraction({ kind: "fill", questions: [question(1)] }, { kind: "test" }), /Expected test, got fill/, "wrong kind");
  bad(parseStudyInteraction({ kind: "other", questions: [] }, { kind: "test" }), /study activity kind/, "unknown kind");
  bad(parseStudyInteraction({ kind: "test", questions: [] }, { kind: "test" }), /No questions/, "no questions");
  bad(parseStudyInteraction({ kind: "test", questions: [{ ...question(1), answer: "   " }] }, { kind: "test" }), /no answer/, "empty answer");
  bad(parseStudyInteraction({ kind: "test", questions: [{ ...question(1), source: "" }] }, { kind: "test" }), /no source/, "empty source");
  bad(parseStudyInteraction({ kind: "definitions", definitions: [{ ...definition(1), definition: "" }] }, { kind: "definitions" }), /no definition/, "empty definition");
  bad(parseStudyInteraction({ kind: "mindmap", nodes: [{ label: "Root" }, { label: "Child" }] }, { kind: "mindmap" }), /no page number/, "node without page");
  bad(parseStudyInteraction({ kind: "puzzle", puzzle: { answer: "Counter", scrambled: "Retnouc", hint: "Hint", source: "S" } }, { kind: "puzzle" }), /invalid page/, "puzzle without page");
  for (const page of [0, -1, 4, "3", 1.5]) {
    bad(parseStudyInteraction({ kind: "test", questions: [{ ...question(1), page }] }, { kind: "test", pageCount: 3 }), /page number/, `page ${page}`);
  }
  bad(parseStudyInteraction({ kind: "test", questions: [question(1), { ...question(2), answer: "Answer 1" }] }, { kind: "test" }), /repeats an earlier answer/, "duplicate answer");
  bad(parseStudyInteraction({ kind: "definitions", definitions: [definition(1), { ...definition(2), term: "Term 1" }] }, { kind: "definitions" }), /repeats the term/, "duplicate term");
  bad(parseStudyInteraction({ kind: "mindmap", nodes: [node(0), node(1), { ...node(2), label: "Concept 1" }] }, { kind: "mindmap" }), /repeats the concept/, "duplicate concept");
  bad(parseStudyInteraction({ kind: "puzzle", puzzle: {
    answer: "Ring Counter", scrambled: "Wrong Words", hint: "h", page: 3, source: "s",
  } }, { kind: "puzzle" }), /permutation/, "bad permutation");
});

check("clamps item counts per kind", () => {
  const manyQuestions = Array.from({ length: 12 }, (_, index) => question(index + 1));
  assert.equal(ok(parseStudyInteraction({ kind: "test", questions: manyQuestions }, { kind: "test", count: 2 }), "question cap").questions.length, 2);
  assert.equal(ok(parseStudyInteraction({ kind: "fill", questions: manyQuestions }, { kind: "fill" }), "default count").questions.length, 5);
  assert.equal(ok(parseStudyInteraction({ kind: "test", questions: manyQuestions }, { kind: "test", count: 99 }), "max count").questions.length, 10);
  assert.equal(ok(parseStudyInteraction({ kind: "definitions", definitions: Array.from({ length: 12 }, (_, index) => definition(index + 1)) }, { kind: "definitions" }), "definition cap").definitions.length, 8);
  assert.equal(ok(parseStudyInteraction({ kind: "mindmap", nodes: Array.from({ length: 13 }, (_, index) => node(index)) }, { kind: "mindmap" }), "node cap").nodes.length, 11);
});

check("transcript includes answers, check results and per-kind state", () => {
  const test = {
    kind: "test", title: "Quick test", empty: false,
    questions: [{ ...question(1), id: "question-1" }, { ...question(2), id: "question-2" }],
    activity: { responses: { "question-1": "Shift Register" }, results: { "question-1": false } },
  };
  const text = studyInteractionTranscript(test);
  assert.match(text, /^\[Study activity: Quick test\]/);
  assert.match(text, /1\. What is item 1\? \.\.\. \(p\. 3\)/);
  assert.match(text, /Correct answer: Answer 1/);
  assert.match(text, /User answer: Shift Register — checked incorrect/);
  assert.match(text, /2\. What is item 2\?/);
  assert.match(text, /User answer: \(not answered\)/);
  assert.equal(studyInteractionTranscript(test), text);
  assert.ok(studyInteractionTranscript(test, 50).length <= 50);
  assert.match(studyInteractionTranscript(test, 50), /truncated/);

  const definitions = {
    kind: "definitions", title: "Key definitions", empty: false,
    definitions: [{ ...definition(1), id: "term-1" }],
    activity: { viewed: ["term-1"], results: {} },
  };
  assert.match(studyInteractionTranscript(definitions), /Term 1: Meaning 1 \(p\. 3\)/);
  assert.match(studyInteractionTranscript({ ...definitions, activity: {} }), /\(none\)/);
  const mindmap = {
    kind: "mindmap", title: "Concept map", empty: false,
    nodes: [{ id: "root", label: "Root" }, { ...node(1), id: "node-1" }],
    activity: { selected: "node-1" },
  };
  assert.match(studyInteractionTranscript(mindmap), /Selected concept: Concept 1 \(p\. 3\) — Source 1/);
  const puzzle = {
    kind: "puzzle", title: "Word scramble", empty: false,
    puzzle: { answer: "Ring Counter", scrambled: "Counter Ring", hint: "Counter type", page: 3, source: "Counters" },
    activity: { responses: { puzzle: "Ring Counter" }, results: { puzzle: true } },
  };
  const puzzleText = studyInteractionTranscript(puzzle);
  assert.match(puzzleText, /Answer: Ring Counter \(p\. 3\)/);
  assert.match(puzzleText, /User answer: Ring Counter — checked correct/);
  assert.equal(studyInteractionSummary(test), "Quick test from this document.");
  assert.equal(isStudyInteractionKind("fill"), true);
  assert.equal(isStudyInteractionKind("flashcard"), false);
});

console.log(`PASS (${passed} study interaction contract checks)`);
