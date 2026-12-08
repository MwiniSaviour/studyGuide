const { createHash } = require("node:crypto");
const fs = require("node:fs/promises");
const { createReadStream } = require("node:fs");
const path = require("node:path");

const RESERVE = 512 * 1024 * 1024;
const ATTEMPTS = 3;
const BACKOFF_MS = 250;
const CHUNK_IDLE_MS = 30_000;

const tagged = (message, flags) => Object.assign(new Error(message), flags);
const permanent = (message) => tagged(message, { permanent: true });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

const TRANSIENT_CODES = new Set(["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EHOSTUNREACH", "ENETUNREACH",
  "EPIPE", "UND_ERR_SOCKET", "UND_ERR_CONNECT_TIMEOUT"]);

function isTransient(error) {
  if (error?.permanent) return false;
  if (error?.retryable) return true;
  const code = error?.code ?? error?.cause?.code ?? "";
  if (TRANSIENT_CODES.has(code)) return true;
  return /fetch failed|socket hang up|network|reset|timed? ?out/i.test(error?.message ?? "");
}

function modelPath(dir, model) {
  return path.join(dir, `${model.id}.gguf`);
}

async function partialSize(part) {
  try {
    return (await fs.stat(part)).size;
  } catch (error) {
    if (error?.code === "ENOENT") return 0;
    throw error;
  }
}

async function modelStatus(dir, model) {
  const file = modelPath(dir, model);
  try {
    const stat = await fs.stat(file);
    return stat.size === model.sizeBytes
      ? { state: "ready", bytes: stat.size, partialBytes: 0, path: file }
      : { state: "damaged", bytes: stat.size, partialBytes: 0, path: file };
  } catch (error) {
    if (error?.code === "ENOENT") return { state: "missing", bytes: 0, partialBytes: await partialSize(file + ".part"), path: file };
    throw error;
  }
}

async function freeDiskBytes(dir) {
  try {
    const stat = await fs.statfs(dir);
    return Number(stat.bavail) * Number(stat.bsize);
  } catch {
    return Infinity;
  }
}

function contentRange(value) {
  const match = /^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i.exec(String(value ?? "").trim());
  return match ? { start: Number(match[1]), end: Number(match[2]), total: match[3] === "*" ? "*" : Number(match[3]) } : null;
}

async function readWithIdle(reader, idleMs, signal) {
  let timer;
  let onAbort;
  const pending = [reader.read()];
  if (idleMs > 0) {
    pending.push(new Promise((_, reject) => {
      timer = setTimeout(() => reject(tagged("The model download stalled.", { stalled: true, retryable: true })), idleMs);
    }));
  }
  if (signal) {
    pending.push(new Promise((_, reject) => {
      onAbort = () => reject(permanent("Download cancelled."));
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort, { once: true });
    }));
  }
  try {
    return await Promise.race(pending);
  } finally {
    if (timer) clearTimeout(timer);
    if (onAbort) signal.removeEventListener("abort", onAbort);
  }
}

async function consume({ response, file, part, model, append, startAt, onProgress, signal, idleMs }) {
  const hash = createHash("sha256");
  if (append) for await (const chunk of createReadStream(part)) hash.update(chunk);
  const handle = await fs.open(part, append ? "a" : "w");
  let reader;
  let received = startAt;
  const phase = append ? "resume" : "download";
  onProgress(received, phase);
  try {
    reader = response.body.getReader();
    for (;;) {
      const { done, value } = await readWithIdle(reader, idleMs, signal);
      if (done) break;
      const chunk = Buffer.from(value);
      await handle.write(chunk);
      hash.update(chunk);
      received += chunk.length;
      onProgress(received, phase);
    }
  } catch (error) {
    await handle.close().catch(() => {});
    try { await reader?.cancel?.(); } catch { }
    if (signal?.aborted) {
      await fs.rm(part, { force: true }).catch(() => { });
      throw permanent("Download cancelled.");
    }
    throw error;
  }
  await handle.close();
  onProgress(received, "verify");
  if (received !== model.sizeBytes) {
    await fs.rm(part, { force: true });
    throw permanent("The model download is incomplete.");
  }
  if (hash.digest("hex") !== model.sha256) {
    await fs.rm(part, { force: true });
    throw permanent("The downloaded model failed its checksum.");
  }
  await fs.rename(part, file);
  return { ok: true, path: file, bytes: received };
}

async function downloadOnce({ dir, file, part, model, fetchImpl, onProgress, signal, availableBytes, idleMs }) {
  let startAt = await partialSize(part);
  if (startAt > model.sizeBytes) {
    await fs.rm(part, { force: true });
    startAt = 0;
  }
  const free = Number.isFinite(availableBytes) ? availableBytes : await freeDiskBytes(dir);
  if (free < Math.max(0, model.sizeBytes - startAt) + RESERVE) {
    throw permanent("Not enough disk space to install the offline model.");
  }
  let restarted = false;
  for (;;) {
    const response = await fetchImpl(model.url, {
      headers: startAt ? { Range: `bytes=${startAt}-` } : {},
      redirect: "follow",
      signal,
    });
    if (response.status === 416) {
      if (restarted) throw tagged("The model download returned HTTP 416.", { httpStatus: 416, permanent: true });
      await fs.rm(part, { force: true });
      startAt = 0;
      restarted = true;
      continue;
    }
    if (!response.ok) {
      await fs.rm(part, { force: true });
      throw tagged(`The model download returned HTTP ${response.status}.`, { httpStatus: response.status });
    }
    let append = false;
    if (startAt > 0) {
      if (response.status === 206) {
        const range = contentRange(response.headers?.get?.("content-range"));
        if (range?.start === startAt && (range.total === "*" || range.total === model.sizeBytes)) {
          append = true;
        } else {
          if (restarted) throw permanent("The model download returned an invalid byte range.");
          await fs.rm(part, { force: true });
          startAt = 0;
          restarted = true;
          continue;
        }
      } else {
        await fs.rm(part, { force: true });
        startAt = 0;
      }
    }
    if (!response.body) throw permanent("The model download did not contain data.");
    return consume({ response, file, part, model, append, startAt, onProgress, signal, idleMs });
  }
}

async function downloadModel({ dir, model, fetch: fetchImpl, onProgress, signal, availableBytes,
  attempts = ATTEMPTS, backoffMs = BACKOFF_MS, idleMs = CHUNK_IDLE_MS }) {
  if (!fetchImpl) throw new Error("A downloader is required.");
  await fs.mkdir(dir, { recursive: true });
  const file = modelPath(dir, model);
  const part = file + ".part";
  const report = (at, phase, error) => onProgress?.({ at, total: model.sizeBytes, phase, ...(error ? { error } : {}) });

  let last = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (signal?.aborted) throw permanent("Download cancelled.");
    try {
      return await downloadOnce({ dir, file, part, model, fetchImpl, onProgress: report, signal, availableBytes, idleMs });
    } catch (error) {
      if (signal?.aborted) throw permanent("Download cancelled.");
      last = error;
      const retryable = !error?.permanent && (error?.retryable || error?.stalled || isTransient(error)
        || error?.httpStatus >= 500 || error?.httpStatus === 429);
      if (!retryable || attempt === attempts) throw error;
      report(await partialSize(part).catch(() => 0), "resume", error.message);
      await delay(backoffMs * 2 ** (attempt - 1));
    }
  }
  throw last ?? permanent("The model download could not be completed.");
}

async function removeModel(dir, model) {
  await fs.rm(modelPath(dir, model), { force: true });
  await fs.rm(modelPath(dir, model) + ".part", { force: true });
}

module.exports = { modelPath, modelStatus, downloadModel, removeModel };
