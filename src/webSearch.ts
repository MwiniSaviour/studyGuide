// Plain rules for the Web control: when a mode applies and why it does not.
export type WebSearchMode = "off" | "endpoint" | "native";

export const WEB_SEARCH_MODES: { id: WebSearchMode; name: string }[] = [
  { id: "off", name: "Off" },
  { id: "endpoint", name: "Endpoint" },
  { id: "native", name: "Native" },
];

export function effectiveWebMode(mode: WebSearchMode, provider: string, offline: boolean): WebSearchMode {
  if (offline) return "off";
  if (mode === "native" && provider !== "gemini") return "off";
  return mode;
}

export function webSearchUnavailable(mode: WebSearchMode, provider: string, offline: boolean, configured: boolean): string {
  if (offline && mode !== "off") return "Web search is unavailable with local AI.";
  if (mode === "native" && provider !== "gemini") return "Native web search is only available with Gemini (API key).";
  if (mode === "endpoint" && !configured) return "Add a web search endpoint in Settings to use Web: endpoint.";
  return "";
}

export function nextWebSearchMode(mode: WebSearchMode): WebSearchMode {
  return mode === "off" ? "endpoint" : mode === "endpoint" ? "native" : "off";
}
