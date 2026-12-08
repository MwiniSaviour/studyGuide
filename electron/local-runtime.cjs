
const { chatRequest, outputTokensFor, outputLimitError, logFinish } = require("./ai-prompt.cjs");
const { readAnswer } = require("./chat-completions.cjs");

const KINDS = new Set(["ollama", "llama-server"]);
const Q4_K_M_BPW = 4.89;
const OVERHEAD = 500_000_000;
const KV_BYTES = 1;
const LAYERS = 32;
const KV_HEADS = 8;
const HEAD_DIM = 128;
const STOPWORDS = new Set(["the", "a", "an", "and", "or", "of", "for", "on", "in", "to", "is", "are", "what", "does", "do", "how", "why", "with", "about", "this", "that", "it", "as", "by"]);
const VISION_INSTRUCTIONS = "Describe this page's charts, figures, tables and layout in at most 200 characters. Say 'Mostly text' when there is little to describe. Never invent content.";

function isLoopback(baseUrl) {
  if (typeof baseUrl !== "string" || baseUrl.length > 512) return false;
  let url;
  try { url = new URL(baseUrl); } catch { return false; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  if (url.username || url.password || url.search || url.hash) return false;
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) return false;
  return true;
}

function parseLocalEndpoints(input) {
  if (!Array.isArray(input)) return [];
  return input.filter(item => item && KINDS.has(item.kind) && isLoopback(item.baseUrl))
    .map(item => ({ kind: item.kind, baseUrl: new URL(item.baseUrl).origin,
      ...(typeof item.token === "string" && item.token ? { token: item.token } : {}) }));
}

function friendlyProbeError(error) {
  const message = String(error?.message ?? "");
  if (error?.name === "AbortError" || /timed? ?out|abort/i.test(message)) {
    return "The local runtime didn't respond in time.";
  }
  const code = error?.cause?.code ?? error?.code ?? "";
  if (code === "ECONNREFUSED" || code === "ECONNRESET" || code === "ENOTFOUND" || /fetch failed|network/i.test(message)) {
    return "The local runtime isn't running. Start it and try again.";
  }
  return message || "The local runtime is unavailable.";
}

function bearerFor(baseUrl, endpoints, token) {
  if (typeof token === "string" && token) return { Authorization: `Bearer ${token}` };
  let origin;
  try { origin = new URL(baseUrl).origin; } catch { return {}; }
  const found = endpoints.find(endpoint => endpoint.baseUrl === origin && typeof endpoint.token === "string" && endpoint.token);
  return found ? { Authorization: `Bearer ${found.token}` } : {};
}

function parseOllamaTags(json) {
  const rows = Array.isArray(json?.models) ? json.models : [];
  return rows.filter(row => row && typeof row.name === "string" && row.name.length > 0 && row.name.length <= 256
    && Number.isFinite(row.size) && row.size >= 0)
    .map(row => ({ id: row.name, name: row.name, bytes: row.size, source: "ollama" }));
}

function parseLlamaModels(json) {
  const rows = Array.isArray(json?.data) ? json.data : [];
  return rows.filter(row => row && typeof row.id === "string" && /^[\x21-\x7e]{1,256}$/.test(row.id))
    .map(row => ({ id: row.id, name: row.id, bytes: 0, source: "llama-server" }));
}

function paramsFromName(name) {
  const match = String(name).match(/(\d+(?:\.\d+)?)\s*b\b/i);
  const value = match ? Number(match[1]) : 3;
  return Number.isFinite(value) && value > 0 ? value : 3;
}

function localBudget({ model, bytes = 0, contextTokens = 4096, availableBytes }) {
  const available = Number.isFinite(availableBytes) && availableBytes > 0 ? availableBytes : 4 * 1024 ** 3;
  const modelBytes = Number.isFinite(bytes) && bytes > 0 ? bytes : paramsFromName(model) * Q4_K_M_BPW / 8 * 1_000_000_000;
  const compute = (context) => {
    const kv = 2 * LAYERS * KV_HEADS * HEAD_DIM * context * KV_BYTES;
    const total = modelBytes + kv + OVERHEAD;
    return { ok: total <= available, contextTokens: context, weightsBytes: modelBytes, kvBytes: kv, totalBytes: total };
  };
  let result = compute(contextTokens);
  if (!result.ok && contextTokens !== 2048) result = compute(2048);
  return result;
}

function pageBlocks(text) {
  const matches = [...String(text || "").matchAll(/\[Page (\d+)\]\n/g)];
  return matches.map((match, index) => {
    const start = match.index + match[0].length;
    const end = index + 1 < matches.length ? matches[index + 1].index : String(text).length;
    return { page: Number(match[1]), text: String(text).slice(start, end).trim() };
  });
}

function selectPassages(text, question, maxChars) {
  const limit = Number.isFinite(maxChars) && maxChars > 0 ? maxChars : 16_000;
  const words = (String(question || "").toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter(word => !STOPWORDS.has(word));
  const wanted = new Set(words);
  const blocks = pageBlocks(String(text || ""))
    .map(block => {
      let score = 0;
      for (const word of (block.text.toLowerCase().match(/[a-z0-9]{3,}/g) || [])) if (wanted.has(word)) score++;
      return { ...block, score };
    })
    .sort((a, b) => b.score - a.score || a.page - b.page);
  const ranked = blocks.some(block => block.score > 0) ? blocks.filter(block => block.score > 0) : blocks;
  const chosen = [];
  let remaining = limit;
  for (const block of ranked) {
    if (remaining <= 0) break;
    const content = block.text.slice(0, remaining);
    chosen.push({ page: block.page, text: content });
    remaining -= content.length;
  }
  return chosen;
}

function buildRequest(model, document, messages, maxChars, maxOutputTokens) {
  const last = messages[messages.length - 1];
  const marker = last?.context ? `[Page ${last.context.page}]\n` : "";
  const passageChars = Math.max(0, maxChars - marker.length - 2);
  const selection = last?.context
    ? [{ page: last.context.page, text: String(last.context.text).slice(0, passageChars) }]
    : selectPassages(document.text, last?.content, maxChars);
  const body = selection.map(p => `[Page ${p.page}]\n${p.text}`).join("\n\n");
  const source = { ...document, text: body + "\n\n", truncated: selection.length === 0,
    ...(last?.context ? { passageIncluded: true } : {}) };
  const { instructions, input, max_tokens } = chatRequest(model, source, messages, undefined, maxOutputTokens);
  return { model, stream: true, max_tokens, messages: [{ role: "system", content: instructions }, ...input] };
}

function createLocalRuntime({ fetch: fetchImpl, endpoints = [] }) {
  const allowed = parseLocalEndpoints(endpoints);
  const resident = new Map();
  const unload = async (baseUrl, model) => {
    if (resident.get(baseUrl) !== model) return;
    resident.delete(baseUrl);
    const endpoint = allowed.find(entry => entry.baseUrl === new URL(baseUrl).origin);
    if (!endpoint || endpoint.kind !== "ollama") return;
    try {
      await fetchImpl(endpoint.baseUrl + "/api/generate", {
        method: "POST", body: JSON.stringify({ model, keep_alive: 0 }), signal: AbortSignal.timeout(5_000),
      });
    } catch { }
  };
  const makeRoom = async (baseUrl, model) => {
    for (const [url, loaded] of resident.entries()) {
      if (url !== baseUrl && loaded !== model) await unload(url, loaded);
      else if (url === baseUrl && loaded !== model) await unload(url, loaded);
    }
    resident.set(baseUrl, model);
  };
  return {
    endpoints: allowed,
    async status() {
      const results = [];
      for (const endpoint of allowed) {
        const path = endpoint.kind === "ollama" ? "/api/tags" : "/v1/models";
        try {
          const response = await fetchImpl(endpoint.baseUrl + path, { signal: AbortSignal.timeout(3000),
            ...(endpoint.token ? { headers: { Authorization: `Bearer ${endpoint.token}` } } : {}) });
          if (!response.ok) {
            const detail = await response.text().catch(() => "");
            throw new Error(`status ${response.status}${detail ? `: ${detail.slice(0, 180).trim()}` : ""}`);
          }
          const json = await response.json();
          const models = endpoint.kind === "ollama" ? parseOllamaTags(json) : parseLlamaModels(json);
          results.push({ kind: endpoint.kind, baseUrl: endpoint.baseUrl, ok: true, models });
        } catch (error) {
          results.push({ kind: endpoint.kind, baseUrl: endpoint.baseUrl, ok: false, models: [], error: friendlyProbeError(error) });
        }
      }
      return results;
    },
    async ask({ baseUrl, model, bytes = 0, token, document, messages, contextTokens = 4096, maxOutputTokens }, emit, signal) {
      if (!isLoopback(baseUrl)) throw new Error("Local answers can only go to a loopback address.");
      if (typeof model !== "string" || !model.trim()) throw new Error("Choose a local model first.");
      await makeRoom(baseUrl, model);
      // Keep at least a third of the context for the answer, so a long document can't crowd out output.
      const budget = Math.max(256, Math.min(outputTokensFor(document, maxOutputTokens), Math.floor(contextTokens / 3)));
      // Keep headroom for the system instructions and message overhead as well as tokens.
      const maxChars = Math.max(512, contextTokens - budget) * 3;
      const body = JSON.stringify(buildRequest(model, document, messages, maxChars, budget));
      const url = baseUrl.replace(/\/+$/, "") + "/v1/chat/completions";
      const response = await fetchImpl(url, {
        method: "POST",
        body,
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal,
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(`The local runtime returned HTTP ${response.status}${detail ? `: ${detail.slice(0, 180).trim()}` : ""}.`);
      }
      try { await readAnswer("Local model", response, emit); }
      catch (error) { throw outputLimitError("Local model", error); }
      logFinish("Local model", "stop");
    },
    async describe({ baseUrl, model, bytes = 0, token, image, question = "Describe this page" }, emit, signal) {
      if (!isLoopback(baseUrl)) throw new Error("Vision can only use a loopback address.");
      if (typeof model !== "string" || !model.trim()) throw new Error("Choose a vision model first.");
      if (typeof image !== "string" || !image.startsWith("data:image/")) throw new Error("A page image is required.");
      await makeRoom(baseUrl, model);
      const body = JSON.stringify({ model, stream: true, messages: [
        { role: "system", content: VISION_INSTRUCTIONS },
        { role: "user", content: [{ type: "text", text: question }, { type: "image_url", image_url: { url: image } }] },
      ] });
      const response = await fetchImpl(baseUrl.replace(/\/+$/, "") + "/v1/chat/completions", {
        method: "POST", body, credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", signal,
        headers: { "Content-Type": "application/json", Accept: "text/event-stream", ...bearerFor(baseUrl, allowed, token) },
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(`The vision model returned HTTP ${response.status}${detail ? `: ${detail.slice(0, 180).trim()}` : ""}. Check that it supports images.`);
      }
      try { await readAnswer("Vision model", response, emit); }
      catch (error) { throw outputLimitError("Vision model", error); }
    },
    async route({ baseUrl, model, token, question, documents = [] }, signal) {
      if (!isLoopback(baseUrl)) throw new Error("Routing can only use a loopback address.");
      if (typeof model !== "string" || !model.trim()) throw new Error("Choose a model first.");
      await makeRoom(baseUrl, model);
      const names = documents.map(entry => String(entry?.name ?? "").slice(0, 120)).filter(Boolean).slice(0, 20);
      const prompt = `Available documents: ${names.join(", ") || "none"}\nQuestion: ${String(question || "").slice(0, 500)}\nReply with NONE, or only the names from the list separated by commas. No other words.`;
      const body = JSON.stringify({ model, stream: false, messages: [
        { role: "system", content: "You select documents. Reply with NONE or matching names only." },
        { role: "user", content: prompt },
      ] });
      const response = await fetchImpl(baseUrl.replace(/\/+$/, "") + "/v1/chat/completions", {
        method: "POST", body, credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", signal,
        headers: { "Content-Type": "application/json", Accept: "application/json", ...bearerFor(baseUrl, allowed, token) },
      });
      if (!response.ok) throw new Error(`Routing failed (${response.status}).`);
      const json = await response.json();
      const answer = String(json?.choices?.[0]?.message?.content ?? "").toLowerCase();
      return names.filter(name => answer.includes(name.toLowerCase()));
    },
  };
}

module.exports = { isLoopback, parseOllamaTags, parseLlamaModels, parseLocalEndpoints, friendlyProbeError, localBudget, selectPassages, buildRequest, createLocalRuntime };
