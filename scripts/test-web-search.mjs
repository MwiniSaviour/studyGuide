// Offline checks for the grounded web-search fallback: no network, PDF or account is needed.
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createWebSearch, endpointUrl, MAX_RESULTS, MAX_SOURCE_CHARS, MAX_RESPONSE_BYTES, CACHE_MS } = require("../electron/web-search.cjs");
const { chatRequest, claudePrompt } = require("../electron/ai-prompt.cjs");

let passed = 0;
const check = (name, test) => { test(); passed++; console.log(`ok  ${name}`); };
const checkAsync = async (name, test) => { await test(); passed++; console.log(`ok  ${name}`); };
const document = { name: "notes.pdf", text: "[Page 12] The document says X.", truncated: false, recognized: false };

check("accepts https endpoints and rejects other schemes", () => {
  assert.equal(endpointUrl("https://search.example.com/search?format=json"), "https://search.example.com/search?format=json");
  assert.equal(endpointUrl("http://search.example.com/search"), null);
  assert.equal(endpointUrl("file:///etc/passwd"), null);
  assert.equal(endpointUrl("not a url"), null);
});

check("allows loopback http only with explicit local approval", () => {
  assert.equal(endpointUrl("http://127.0.0.1:8080/search"), null);
  assert.equal(endpointUrl("http://127.0.0.1:8080/search", { allowLocal: true }), "http://127.0.0.1:8080/search");
  assert.equal(endpointUrl("http://localhost:8080/search", { allowLocal: true }), "http://localhost:8080/search");
});

check("refuses credentials and key-bearing endpoint URLs", () => {
  assert.equal(endpointUrl("https://user:pass@search.example.com/search"), null);
  assert.equal(endpointUrl("https://search.example.com/search?key=secret"), null);
  assert.equal(endpointUrl("https://search.example.com/search?api_token=secret"), null);
  assert.equal(endpointUrl("https://search.example.com/search#frag"), null);
});

const searchResponse = (payload) => ({ ok: true, status: 200, body: new ReadableStream({
  start(controller) { controller.enqueue(new TextEncoder().encode(JSON.stringify(payload))); controller.close(); },
}) });

const sample = (n = 8) => ({ results: Array.from({ length: n }, (_, i) => ({
  title: `Source ${i}`, url: `https://example.com/${i}`, content: "word ".repeat(400),
})) });

await checkAsync("clips results to five short snippets with valid cited links", async () => {
  const search = createWebSearch({ fetch: async () => searchResponse(sample()) });
  const { sources, error } = await search.search({ baseUrl: "https://search.example.com/search", query: "test" });
  assert.equal(error, null);
  assert.equal(sources.length, MAX_RESULTS);
  for (const source of sources) {
    assert.equal(source.url.startsWith("https://"), true);
    assert.ok(source.title.length <= 160);
    assert.ok(source.snippet.length <= MAX_SOURCE_CHARS);
  }
});

await checkAsync("skips unusable results without failing the search", async () => {
  const search = createWebSearch({ fetch: async () => searchResponse({ results: [
    { title: "Bad", url: "javascript:alert(1)", content: "x" },
    { title: "No URL", content: "x" },
    { title: "Good", url: "https://example.com/good", content: "ok" },
  ] }) });
  const { sources, error } = await search.search({ baseUrl: "https://search.example.com/search", query: "q" });
  assert.equal(error, null);
  assert.deepEqual(sources.map(s => s.title), ["Good"]);
});

await checkAsync("caches identical queries for ten minutes in memory only", async () => {
  let calls = 0;
  let clock = 1_000;
  const search = createWebSearch({ fetch: async () => { calls++; return searchResponse(sample(1)); }, now: () => clock });
  const config = { baseUrl: "https://search.example.com/search", query: "cached" };
  await search.search(config);
  await search.search(config);
  assert.equal(calls, 1);
  clock += CACHE_MS - 1;
  await search.search(config);
  assert.equal(calls, 1);
  clock += 2;
  await search.search(config);
  assert.equal(calls, 2);
  search.clearCache();
  await search.search(config);
  assert.equal(calls, 3);
});

await checkAsync("passes an abort signal and reports a timeout", async () => {
  let aborted = false;
  const search = createWebSearch({ timeoutMs: 15, fetch: async (_url, options) => {
    await new Promise((_, reject) => options.signal.addEventListener("abort", () => { aborted = true; reject(new Error("aborted")); }, { once: true }));
  } });
  const { sources, error } = await search.search({ baseUrl: "https://search.example.com/search", query: "slow" });
  assert.deepEqual(sources, []);
  assert.equal(aborted, true);
  assert.match(error, /timed out|stopped/i);
});

await checkAsync("returns a notice instead of throwing when the endpoint fails", async () => {
  const search = createWebSearch({ fetch: async () => { throw new Error("connect ECONNREFUSED https://secret:abc@host"); } });
  const { sources, error } = await search.search({ baseUrl: "https://search.example.com/search?key=secret", query: "q" });
  assert.deepEqual(sources, []);
  assert.ok(error);
  assert.doesNotMatch(error, /secret|ECONNREFUSED|https:/i);
});

await checkAsync("does not cache failures", async () => {
  let calls = 0;
  const search = createWebSearch({ fetch: async () => { calls++; if (calls === 1) throw new Error("down"); return searchResponse(sample(1)); } });
  const config = { baseUrl: "https://search.example.com/search", query: "retry" };
  assert.ok((await search.search(config)).error);
  assert.equal((await search.search(config)).error, null);
  assert.equal(calls, 2);
});

await checkAsync("caps oversized responses", async () => {
  const search = createWebSearch({ fetch: async () => ({ ok: true, status: 200, body: new ReadableStream({
    start(controller) { for (let i = 0; i < MAX_RESPONSE_BYTES / 1000 + 2; i++) controller.enqueue(new Uint8Array(1000)); controller.close(); },
  }) }) });
  const { sources, error } = await search.search({ baseUrl: "https://search.example.com/search", query: "huge" });
  assert.deepEqual(sources, []);
  assert.match(error, /too large|oversized/i);
});

check("injects web sources as separate prompt context with citation rules", () => {
  const sources = [{ title: "Web title", url: "https://example.com/a", snippet: "A short snippet." }];
  const request = chatRequest("model", { ...document, webSources: sources }, [{ role: "user", content: "Question?" }]);
  assert.match(request.instructions, /Web Sources/);
  assert.match(request.instructions, /\[Web: title\]\(url\)/);
  assert.match(request.instructions, /supporting context/i);
  assert.match(request.instructions, /\(p\. 12\)|Cite specific information/);
  assert.doesNotMatch(request.instructions, /render HTML/i);
  assert.equal(request.input[0].role, "user");
  assert.ok(request.input.some(item => item.role === "user" && String(item.content).includes("Web title")));
  const claude = claudePrompt({ ...document, webSources: sources }, [{ role: "user", content: "Question?" }]);
  assert.match(claude.system, /Web Sources/);
  assert.match(claude.input, /Web title/);
});

check("does not add web instructions when search is off", () => {
  const request = chatRequest("model", document, [{ role: "user", content: "Question?" }]);
  assert.doesNotMatch(request.instructions, /Web Sources/);
});

check("shows native Gemini grounding as plain-text sources and searches", () => {
  const { groundingFooter } = require("../electron/gemini.cjs");
  const footer = groundingFooter({
    groundingChunks: [{ web: { title: "Example [site]", uri: "https://example.com/a" } }, { web: { title: "Bad", uri: "javascript:alert(1)" } }],
    webSearchQueries: ["latest results"],
    searchEntryPoint: { renderedContent: "<style>...</style>" },
  });
  assert.match(footer, /Web sources:/);
  assert.match(footer, /\[Example site\]\(https:\/\/example\.com\/a\)/);
  assert.match(footer, /Related searches: latest results/);
  assert.doesNotMatch(footer, /<style>|javascript:/);
});

check("validates web-search requests before IPC reaches a provider", () => {
  const { validRequest } = require("../electron/ai.cjs");
  const base = { id: "x", provider: "chatgpt", model: "m", document: { name: "n.pdf", text: "t", truncated: false, recognized: false },
    messages: [{ role: "user", content: "q" }] };
  assert.equal(validRequest({ ...base, webSearch: { mode: "endpoint", query: "q" } }), true);
  assert.equal(validRequest({ ...base, webSearch: { mode: "native" } }), true);
  assert.equal(validRequest({ ...base, webSearch: { mode: "bogus" } }), false);
  assert.equal(validRequest({ ...base, webSearch: { mode: "endpoint", query: "x".repeat(501) } }), false);
});

console.log(`${passed} web-search checks passed`);
