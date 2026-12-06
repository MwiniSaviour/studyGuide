const path = require("node:path");
const { app, net } = require("electron");
const modelStore = require("./model-store.cjs");
const { createRuntimeManager } = require("./runtime-manager.cjs");
const { speechModel } = require("./speech-models.cjs");

function register(handle, send) {
  const dir = path.join(app.getPath("userData"), "offline-speech");
  const root = app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), "build");
  const executable = path.join(root, "llama-server", `${process.platform}-${process.arch}`,
    process.platform === "win32" ? "llama.exe" : "llama");
  const fetch = (url, options) => net.fetch(url, options);
  const runtimes = new Map();
  let download = null;

  const status = async kind => {
    const model = speechModel(kind);
    if (!model) return null;
    const states = await Promise.all(model.files.map(file => modelStore.modelStatus(dir, file)));
    const installed = states.every(state => state.state === "ready");
    const damaged = states.some(state => state.state === "damaged");
    return {
      kind, id: model.id, name: model.name, license: model.license, source: model.source,
      installed, state: installed ? "ready" : damaged ? "damaged" : "missing",
      bytes: states.reduce((sum, state) => sum + (state.state === "ready" ? state.bytes : 0), 0),
      totalBytes: model.files.reduce((sum, file) => sum + file.sizeBytes, 0),
    };
  };
  const stopRuntime = async kind => {
    const runtime = runtimes.get(kind);
    runtimes.delete(kind);
    if (runtime) await runtime.stop();
  };
  const ensureRuntime = async kind => {
    const model = speechModel(kind);
    const current = await status(kind);
    if (!current?.installed) throw Object.assign(new Error("The offline voice model is not installed yet."), { code: "missing" });
    const modelPath = modelStore.modelPath(dir, model.files.find(file => file.id === model.runtime.model));
    const mmprojPath = modelStore.modelPath(dir, model.files.find(file => file.id === model.runtime.mmproj));
    const existing = runtimes.get(kind);
    if (existing?.status().modelPath === modelPath) return existing.ensureStarted();
    if (existing) await existing.stop();
    const runtime = createRuntimeManager({
      binaryPath: executable, argsPrefix: ["serve"],
      modelPath, mmprojPath, contextTokens: model.contextTokens,
      idleMs: 120_000, fetch,
      extraArgs: kind === "asr" ? ["--jinja", "-ngl", "0"] : ["-ngl", "0"],
    });
    runtimes.set(kind, runtime);
    return runtime.ensureStarted();
  };
  const downloadModel = async kind => {
    const model = speechModel(kind);
    const current = await status(kind);
    if (!model || !current) throw new Error("Unknown voice model.");
    if (current.installed) return { ok: true };
    if (download) return { ok: false, error: "Another voice model is still downloading." };
    const controller = new AbortController();
    download = { kind, controller };
    try {
      let completed = 0;
      for (const file of model.files) {
        const existing = await modelStore.modelStatus(dir, file);
        if (existing.state === "ready") { completed += file.sizeBytes; continue; }
        if (existing.state === "damaged") await modelStore.removeModel(dir, file);
        await modelStore.downloadModel({
          dir, model: file, fetch, signal: controller.signal,
          onProgress: progress => send("studyguide:speech-progress", {
            kind, file: file.id, at: completed + progress.at, total: current.totalBytes,
          }),
        });
        completed += file.sizeBytes;
      }
      return { ok: true };
    } catch (error) {
      return { ok: false, error: controller.signal.aborted ? "Download cancelled." : error?.message || "The voice model could not be downloaded." };
    } finally {
      if (download?.controller === controller) download = null;
    }
  };

  handle("studyguide:speech-status", async () => ({ asr: await status("asr"), tts: await status("tts") }));
  handle("studyguide:speech-warm", async (_event, kind) => {
    if (kind !== "asr" && kind !== "tts") return { ok: false, error: "Unknown voice model." };
    try { await ensureRuntime(kind); return { ok: true }; }
    catch (error) { return { ok: false, error: error?.message || "The voice model could not start." }; }
  });
  handle("studyguide:speech-download", async (_event, kind) => {
    try { return await downloadModel(kind); }
    catch (error) { return { ok: false, error: error?.message || "The voice model could not be downloaded." }; }
  });
  handle("studyguide:speech-cancel", async () => {
    download?.controller.abort();
    download = null;
    return { ok: true };
  });
  handle("studyguide:speech-remove", async (_event, kind) => {
    const model = speechModel(kind);
    if (!model) return { ok: false, error: "Unknown voice model." };
    await stopRuntime(kind);
    for (const file of model.files) await modelStore.removeModel(dir, file);
    return { ok: true };
  });
  handle("studyguide:speech-stop", async () => {
    await Promise.all([...runtimes.keys()].map(stopRuntime));
    return { ok: true };
  });
  handle("studyguide:speech-transcribe", async (_event, wav) => {
    if (typeof wav !== "string" || wav.length < 32 || wav.length > 24_000_000) return { ok: false, error: "Invalid audio." };
    try {
      const runtime = await ensureRuntime("asr");
      const response = await fetch(`${runtime.baseUrl}/v1/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${runtime.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "qwen3-asr",
          messages: [{
            role: "user",
            content: [
              { type: "input_audio", input_audio: { data: wav } },
              { type: "text", text: "Transcribe this audio." },
            ],
          }],
          max_tokens: 2048,
          temperature: 0,
          chat_template_kwargs: { enable_thinking: false },
        }),
        signal: AbortSignal.timeout(120_000),
      });
      const body = await response.text();
      if (!response.ok) return { ok: false, error: `The voice model returned HTTP ${response.status}: ${body.slice(0, 300)}` };
      const payload = JSON.parse(body);
      const content = payload?.choices?.[0]?.message?.content;
      let text = Array.isArray(content)
        ? content.map(part => typeof part === "string" ? part : part?.text ?? "").join(" ")
        : String(content ?? "");
      text = text.replace(/^\s*language\s+[^\n]+\n?/i, "").trim();
      return text ? { ok: true, text } : { ok: false, error: "No speech was detected." };
    } catch (error) {
      return { ok: false, error: error?.code === "missing"
        ? "Download the offline voice model to use voice input."
        : error?.message || "Voice input could not transcribe the audio." };
    }
  });
  handle("studyguide:speech-speak", async (_event, text) => {
    if (typeof text !== "string" || !text.trim()) return { ok: false, error: "Nothing to speak." };
    if (text.length > 8000) text = text.slice(0, 8000);
    try {
      const runtime = await ensureRuntime("tts");
      const response = await fetch(`${runtime.baseUrl}/v1/audio/speech`, {
        method: "POST",
        headers: { Authorization: `Bearer ${runtime.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: "tts", input: text, voice: "af_heart", response_format: "wav" }),
        signal: AbortSignal.timeout(120_000),
      });
      if (!response.ok) return { ok: false, error: `The speech model returned HTTP ${response.status}: ${(await response.text()).slice(0, 300)}` };
      const audio = Buffer.from(await response.arrayBuffer()).toString("base64");
      return { ok: true, audio, mime: response.headers.get("content-type") || "audio/wav" };
    } catch (error) {
      return { ok: false, error: error?.code === "missing"
        ? "Download the offline voice model to hear replies."
        : error?.message || "The reply could not be spoken." };
    }
  });

  app.once("before-quit", () => {
    for (const runtime of runtimes.values()) void runtime.stop();
  });
}

module.exports = { register };


