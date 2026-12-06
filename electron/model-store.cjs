const { createHash } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

const RESERVE = 512 * 1024 * 1024;

function modelPath(dir, model) {
  return path.join(dir, `${model.id}.gguf`);
}

async function modelStatus(dir, model) {
  const file = modelPath(dir, model);
  try {
    const stat = await fs.stat(file);
    return stat.size === model.sizeBytes
      ? { state: "ready", bytes: stat.size, path: file }
      : { state: "damaged", bytes: stat.size, path: file };
  } catch (error) {
    if (error?.code === "ENOENT") return { state: "missing", bytes: 0, path: file };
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

async function downloadModel({ dir, model, fetch: fetchImpl, onProgress, signal, availableBytes }) {
  if (!fetchImpl) throw new Error("A downloader is required.");
  await fs.mkdir(dir, { recursive: true });
  const file = modelPath(dir, model);
  const part = file + ".part";
  let startAt = 0;
  try { startAt = (await fs.stat(part)).size; } catch (error) { if (error?.code !== "ENOENT") throw error; }
  const free = Number.isFinite(availableBytes) ? availableBytes : await freeDiskBytes(dir);
  if (free < Math.max(0, model.sizeBytes - startAt) + RESERVE) {
    throw new Error("Not enough disk space to install the offline model.");
  }
  const response = await fetchImpl(model.url, {
    headers: startAt ? { Range: `bytes=${startAt}-` } : {},
    redirect: "follow",
    signal,
  });
  if (response.status === 416 && startAt === model.sizeBytes) {
    startAt = 0;
  } else if (!response.ok) {
    throw new Error(`The model download returned HTTP ${response.status}.`);
  }
  const append = startAt > 0 && response.status === 206;
  if (!append) startAt = 0;
  if (!response.body) throw new Error("The model download did not contain data.");
  const hash = createHash("sha256");
  if (append) hash.update(await fs.readFile(part));
  const handle = await fs.open(part, append ? "a" : "w");
  let received = startAt;
  onProgress?.({ at: received, total: model.sizeBytes });
  try {
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      await handle.write(chunk);
      hash.update(chunk);
      received += chunk.length;
      onProgress?.({ at: received, total: model.sizeBytes });
    }
  } catch (error) {
    await handle.close();
    if (signal?.aborted) await fs.rm(part, { force: true });
    throw error;
  }
  await handle.close();
  if (received !== model.sizeBytes) {
    await fs.rm(part, { force: true });
    throw new Error("The model download is incomplete.");
  }
  if (hash.digest("hex") !== model.sha256) {
    await fs.rm(part, { force: true });
    throw new Error("The downloaded model failed its checksum.");
  }
  await fs.rename(part, file);
  return { ok: true, path: file, bytes: received };
}

async function removeModel(dir, model) {
  await fs.rm(modelPath(dir, model), { force: true });
  await fs.rm(modelPath(dir, model) + ".part", { force: true });
}

module.exports = { modelPath, modelStatus, downloadModel, removeModel };