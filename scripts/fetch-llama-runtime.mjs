import { spawnSync } from "node:child_process";
import { createWriteStream, mkdirSync, rmSync, existsSync, readdirSync, statSync, renameSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const RELEASE = "b13023";
const assets = {
  "win32-x64": "llama-b13023-bin-win-vulkan-x64.zip",
  "darwin-arm64": "llama-b13023-bin-macos-arm64.tar.gz",
  "darwin-x64": "llama-b13023-bin-macos-x64.tar.gz",
  "linux-x64": "llama-b13023-bin-ubuntu-vulkan-x64.tar.gz",
  "linux-arm64": "llama-b13023-bin-ubuntu-vulkan-arm64.tar.gz",
};

const key = `${process.platform}-${process.arch}`;
const asset = assets[key];
if (!asset) throw new Error(`No llama.cpp runtime asset is mapped for ${key}.`);
const root = path.resolve(import.meta.dirname, "..");
const target = path.join(root, "build", "llama-server", key);
const existing = path.join(target, process.platform === "win32" ? "llama-server.exe" : "llama-server");
if (existsSync(existing) && !process.argv.includes("--force")) {
  console.log(`Runtime already present: ${existing}`);
  process.exit(0);
}
const archive = path.join(tmpdir(), asset);
const url = `https://github.com/ggml-org/llama.cpp/releases/download/${RELEASE}/${asset}`;

console.log(`Downloading ${url}`);
const response = await fetch(url, { redirect: "follow" });
if (!response.ok || !response.body) throw new Error(`Download failed with HTTP ${response.status}.`);
await pipeline(Readable.fromWeb(response.body), createWriteStream(archive));
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });

const extract = asset.endsWith(".zip")
  ? spawnSync("tar", ["-xf", archive, "-C", target], { stdio: "inherit" })
  : spawnSync("tar", ["-xzf", archive, "-C", target], { stdio: "inherit" });
if (extract.status !== 0) throw new Error("Could not extract the runtime archive.");

const name = process.platform === "win32" ? "llama-server.exe" : "llama-server";
function findBinary(dir) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      const nested = findBinary(full);
      if (nested) return nested;
    } else if (entry === name) return full;
  }
  return null;
}
const found = findBinary(target);
if (!found) throw new Error(`The runtime archive did not contain ${name}.`);
if (path.dirname(found) !== target) {
  for (const entry of readdirSync(path.dirname(found))) {
    renameSync(path.join(path.dirname(found), entry), path.join(target, entry));
  }
  rmSync(path.dirname(found), { recursive: true, force: true });
}
const binary = path.join(target, name);
if (!existsSync(binary)) throw new Error(`The runtime archive did not contain ${name}.`);
console.log(`Ready: ${binary}`);