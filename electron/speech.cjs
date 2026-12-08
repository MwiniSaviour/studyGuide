const path = require("node:path");
const { app, net } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const crypto = require("node:crypto");
const modelStore = require("./model-store.cjs");
const { speechModel } = require("./speech-models.cjs");

const RUN_TIMEOUT = 120_000;

// Windows Defender quarantined the llama-server.exe name, so the packaged copy is renamed.
function binaryName(name, platform = process.platform) {
  if (platform !== "win32") return name;
  return name === "llama-server" ? "studyguide-runtime.exe" : `${name}.exe`;
}

function binaryPath(root, name, platform = process.platform, arch = process.arch) {
  return path.join(root, "llama-server", `${platform}-${arch}`, binaryName(name, platform));
}

function register(handle, send) {
  const dir = path.join(app.getPath("userData"), "offline-speech");
  const root = app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), "build");
  const bin = name => binaryPath(root, name);
  const children = new Set();
  let download = null;
  let asrChat = null;
  let asrQueue = Promise.resolve();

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
  const paths = kind => {
    const model = speechModel(kind);
    return {
      model: modelStore.modelPath(dir, model.files.find(file => file.id === model.runtime.model)),
      mmproj: modelStore.modelPath(dir, model.files.find(file => file.id === model.runtime.mmproj)),
    };
  };
  const run = (name, args, timeout = RUN_TIMEOUT) => new Promise((resolve, reject) => {
    const child = spawn(bin(name), args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    children.add(child);
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      try { child.kill(); } catch { }
      reject(new Error("The voice model took too long to answer."));
    }, timeout);
    child.stdout.on("data", chunk => { stdout += String(chunk); });
    child.stderr.on("data", chunk => { stderr += String(chunk); });
    child.once("error", error => {
      clearTimeout(timer);
      children.delete(child);
      reject(error);
    });
    child.once("exit", code => {
      clearTimeout(timer);
      children.delete(child);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(stderr.trim().split(/\r?\n/).slice(-3).join(" ") || `The voice model exited with code ${code}.`));
    });
  });
  const startAsrChat = () => {
    if (asrChat?.child && asrChat.child.exitCode == null) return asrChat.ready;
    const { model, mmproj } = paths("asr");
    const child = spawn(bin("llama-mtmd-cli"), ["-m", model, "-mm", mmproj, "-c", "4096", "-ngl", "0", "--no-mmproj-offload"],
      { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    children.add(child);
    let buffer = "";
    let stderr = "";
    let idle = null;
    const waitForPrompt = (start, timeout = RUN_TIMEOUT) => new Promise((resolve, reject) => {
      const deadline = Date.now() + timeout;
      const check = () => {
        const index = buffer.indexOf("\n> ", start);
        if (index >= 0) return resolve(buffer.slice(start, index));
        if (child.exitCode != null) return reject(new Error(stderr.trim().split(/\r?\n/).slice(-2).join(" ") || "The voice model stopped."));
        if (Date.now() > deadline) return reject(new Error("The voice model took too long to answer."));
        setTimeout(check, 50);
      };
      check();
    });
    const resetIdle = () => {
      if (idle) clearTimeout(idle);
      idle = setTimeout(() => { if (asrChat?.child === child) { asrChat = null; try { child.kill(); } catch { } } }, 120_000);
      idle.unref?.();
    };
    child.stdout.on("data", chunk => { buffer += String(chunk); });
    child.stderr.on("data", chunk => { stderr += String(chunk); });
    child.once("exit", () => { children.delete(child); if (asrChat?.child === child) asrChat = null; });
    const chat = {
      child,
      ready: waitForPrompt(0, 180_000).then(() => { resetIdle(); }),
      async command(line) {
        const start = buffer.length;
        child.stdin.write(`${line}\n`);
        const output = await waitForPrompt(start);
        resetIdle();
        return output;
      },
    };
    asrChat = chat;
    return chat.ready;
  };
  const withAsr = (work) => {
    const task = asrQueue.then(work, work);
    asrQueue = task.catch(() => {});
    return task;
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
          dir, model: file, fetch: (url, options) => net.fetch(url, options), signal: controller.signal,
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
    for (const file of model.files) await modelStore.removeModel(dir, file);
    return { ok: true };
  });
  handle("studyguide:speech-stop", async () => {
    for (const child of children) { try { child.kill(); } catch { } }
    return { ok: true };
  });
  handle("studyguide:speech-transcribe", async (_event, wav) => {
    if (typeof wav !== "string" || wav.length < 32 || wav.length > 24_000_000) return { ok: false, error: "Invalid audio." };
    const current = await status("asr");
    if (!current?.installed) return { ok: false, error: "Download the offline voice model to use voice input.", code: "missing" };
    const file = path.join(app.getPath("temp"), `studyguide-voice-${crypto.randomUUID()}.wav`);
    try {
      await fs.writeFile(file, Buffer.from(wav, "base64"));
      const text = await withAsr(async () => {
        await startAsrChat();
        const chat = asrChat;
        if (!chat) throw new Error("The voice model could not start.");
        await chat.command("/clear");
        await chat.command(`/audio ${file}`);
        const output = await chat.command("Transcribe this audio.");
        const clean = output.replace(/\x1b\[[0-9;]*m/g, "");
        const marker = clean.lastIndexOf("<asr_text>");
        return marker < 0 ? "" : clean.slice(marker + "<asr_text>".length).replace(/\[end of text\]/gi, "").trim();
      });
      return text ? { ok: true, text } : { ok: false, error: "No speech was detected." };
    } catch (error) {
      if (asrChat) {
        try { asrChat.child.kill(); } catch { }
        asrChat = null;
      }
      return { ok: false, error: error?.message || "Voice input could not transcribe the audio." };
    } finally {
      await fs.rm(file, { force: true }).catch(() => {});
    }
  });
  handle("studyguide:speech-speak", async (_event, text) => {
    if (typeof text !== "string" || !text.trim()) return { ok: false, error: "Nothing to speak." };
    const current = await status("tts");
    if (!current?.installed) return { ok: false, error: "Download the offline voice model to hear replies.", code: "missing" };
    const file = path.join(app.getPath("temp"), `studyguide-speech-${crypto.randomUUID()}.wav`);
    try {
      const { model, mmproj } = paths("tts");
      await run("llama-tts", [
        "-m", model, "-mm", mmproj, "-p", text.slice(0, 8000), "--tts-voice", "af_heart",
        "-c", "512", "-ngl", "0", "--no-mmproj-offload", "-o", file,
      ]);
      const audio = Buffer.from(await fs.readFile(file)).toString("base64");
      return { ok: true, audio, mime: "audio/wav" };
    } catch (error) {
      return { ok: false, error: error?.message || "The reply could not be spoken." };
    } finally {
      await fs.rm(file, { force: true }).catch(() => {});
    }
  });

  app.once("before-quit", () => {
    for (const child of children) { try { child.kill(); } catch { } }
  });
}

module.exports = { register, binaryName, binaryPath };


