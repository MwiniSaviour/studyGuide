const HOST = "huggingface.co";
const ID = /^[A-Za-z0-9][A-Za-z0-9._\-/]{0,199}$/;

function allowed(url) {
  return url.protocol === "https:" && (url.hostname === HOST || url.hostname === "www." + HOST)
    && url.pathname === "/api/models";
}

function sizeOf(info) {
  return info?.gguf?.totalFileSize ?? info?.gguf?.total ?? info?.safetensors?.total ?? 0;
}

async function parse(rows, maxBytes, fetchImpl) {
  if (!Array.isArray(rows)) return [];
  const candidates = rows.filter(row => row && typeof row.id === "string" && ID.test(row.id)
    && Array.isArray(row.tags) && row.tags.some(tag => tag === "gguf" || tag === "litertlm")).slice(0, 12);
  const details = await Promise.all(candidates.map(async row => {
    try {
      const response = await fetchImpl(`https://${HOST}/api/models/${row.id}`, { cache: "no-store" });
      if (!response.ok) return null;
      const info = await response.json();
      const size = sizeOf(info);
      if (!(size > 0) || size > maxBytes) return null;
      return { id: row.id, downloads: Number.isFinite(row.downloads) ? row.downloads : 0, size,
        ollamaCompatible: isOllamaLibraryId(row.id) };
    } catch { return null; }
  }));
  return details.filter(Boolean).sort((a, b) => b.downloads - a.downloads).slice(0, 20);
}

function createHfClient({ fetch: fetchImpl }) {
  return {
    async scan(query, maxBytes = 2_000_000_000) {
      const params = new URLSearchParams({ search: String(query || "").slice(0, 100), filter: "gguf",
        sort: "downloads", direction: "-1", limit: "30" });
      const response = await fetchImpl(`https://${HOST}/api/models?${params}`, { cache: "no-store" });
      if (!response.ok) throw new Error(`Hugging Face returned ${response.status}.`);
      return parse(await response.json(), maxBytes, fetchImpl);
    },
    async scanFromUrl(input, maxBytes = 2_000_000_000) {
      let url;
      try { url = new URL(input); } catch { throw new Error("Enter a Hugging Face address."); }
      if (!allowed(url)) throw new Error("Only Hugging Face model searches are allowed.");
      const response = await fetchImpl(url.toString(), { cache: "no-store" });
      if (!response.ok) throw new Error(`Hugging Face returned ${response.status}.`);
      return parse(await response.json(), maxBytes, fetchImpl);
    },
  };
}

function validModelId(id) {
  return typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9._/:-]{0,199}$/.test(id) && !id.includes("..");
}

function isOllamaLibraryId(id) {
  return validModelId(id) && !id.includes("/");
}

module.exports = { createHfClient, parseHfModels: parse, validModelId, isOllamaLibraryId };
