const HOST = "huggingface.co";
const ID = /^[A-Za-z0-9][A-Za-z0-9._\-/]{0,199}$/;

function allowed(url) {
  return url.protocol === "https:" && (url.hostname === HOST || url.hostname === "www." + HOST)
    && url.pathname === "/api/models";
}

function parse(rows, maxBytes) {
  if (!Array.isArray(rows)) return [];
  return rows.filter(row => row && typeof row.id === "string" && ID.test(row.id)
    && Array.isArray(row.tags) && row.tags.some(tag => tag === "gguf" || tag === "litertlm")
    && row.safetensors && typeof row.safetensors.total === "number"
    && row.safetensors.total > 0 && row.safetensors.total <= maxBytes)
    .map(row => ({ id: row.id, downloads: Number.isFinite(row.downloads) ? row.downloads : 0, size: row.safetensors.total }))
    .sort((a, b) => b.downloads - a.downloads)
    .slice(0, 20);
}

function createHfClient({ fetch: fetchImpl }) {
  return {
    async scan(query, maxBytes = 2_000_000_000) {
      const params = new URLSearchParams({ search: String(query || "").slice(0, 100), filter: "gguf",
        sort: "downloads", direction: "-1", limit: "30" });
      const response = await fetchImpl(`https://${HOST}/api/models?${params}`);
      if (!response.ok) throw new Error(`Hugging Face returned ${response.status}.`);
      return parse(await response.json(), maxBytes);
    },
    async scanFromUrl(input, maxBytes = 2_000_000_000) {
      let url;
      try { url = new URL(input); } catch { throw new Error("Enter a Hugging Face address."); }
      if (!allowed(url)) throw new Error("Only Hugging Face model searches are allowed.");
      const response = await fetchImpl(url.toString());
      if (!response.ok) throw new Error(`Hugging Face returned ${response.status}.`);
      return parse(await response.json(), maxBytes);
    },
  };
}

function validModelId(id) {
  return typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9._/:-]{0,199}$/.test(id) && !id.includes("..");
}

module.exports = { createHfClient, parseHfModels: parse, validModelId };
