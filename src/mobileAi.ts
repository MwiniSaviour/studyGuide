export interface MobilePluginStatus {
  models: LocalModel[];
  active: string;
  budget: { ok: boolean };
}

/** Keep a phone-sized prompt: the bridge otherwise forwards the whole document. */
export const MOBILE_DOCUMENT_CHARS = 12_000;
export const MOBILE_HISTORY_TURNS = 4;
export const MOBILE_HISTORY_TURN_CHARS = 1_200;
export const MOBILE_CONTEXT_CHARS = 4_000;
export const MOBILE_IDLE_UNLOAD_MS = 60_000;

type AskRequest = Parameters<StudyGuideAi["ask"]>[0];

function cap(text: string, limit: number): string {
  return text.length > limit ? text.slice(0, limit) : text;
}

export function mobileDocumentText(text: string, limit = MOBILE_DOCUMENT_CHARS): string {
  if (text.length <= limit) return text;
  const blocks = text.split(/(?=\[Page \d+\]\n)/).flatMap(block => {
    const match = /^\[Page (\d+)\]\n([\s\S]*)$/.exec(block);
    return match ? [{ page: Number(match[1]), body: match[2].trim() }] : [];
  });
  if (!blocks.length) return text.slice(0, limit);
  const slots = Math.min(blocks.length, 12);
  const pageChars = Math.max(200, Math.floor(limit / slots) - 24);
  return Array.from({ length: slots }, (_, index) =>
    blocks[Math.round(index * (blocks.length - 1) / Math.max(1, slots - 1))])
    .map(({ page, body }) => `[Page ${page}]\n${body.slice(0, pageChars)}`)
    .join("\n\n")
    .slice(0, limit);
}

export function capMobileAsk(request: AskRequest): AskRequest {
  const text = mobileDocumentText(request.document.text);
  return {
    ...request,
    document: {
      ...request.document,
      text,
      truncated: request.document.truncated || text.length < request.document.text.length,
    },
    messages: request.messages.slice(-MOBILE_HISTORY_TURNS).map(message => ({
      ...message,
      content: cap(message.content, MOBILE_HISTORY_TURN_CHARS),
      ...(message.context ? { context: { ...message.context, text: cap(message.context.text, MOBILE_CONTEXT_CHARS) } } : {}),
    })),
  };
}

export interface MobilePlugin {
  status(): Promise<MobilePluginStatus>;
  localStatus(endpoints: LocalEndpoint[]): Promise<LocalRuntimeStatus[]>;
  ask(request: Parameters<StudyGuideAi["ask"]>[0]): Promise<boolean>;
  cancel(id: string): Promise<boolean>;
  unload?(): Promise<boolean>;
  visionDescribe(request: VisionDescribeRequest): Promise<VisionDescribeResult>;
  addListener(name: "aiEvent", callback: (event: AiEvent) => void): Promise<{ remove(): void }>;
  speech?(request: { text: string; model: string }): Promise<{ ok: boolean; text?: string; error?: string }>;
  speak?(request: { text: string; model: string; rate?: number }): Promise<{ ok: boolean; error?: string }>;
  stopSpeech?(): Promise<boolean>;
  listen?(request: { model: string }): Promise<{ ok: boolean; text?: string; error?: string }>;
  startReading?(request: { chunks: { page: number; text: string }[]; start?: number; rate?: number; title?: string }): Promise<ReadingActionResult>;
  pauseReading?(): Promise<ReadingActionResult>;
  resumeReading?(): Promise<ReadingActionResult>;
  stopReading?(): Promise<ReadingActionResult>;
  setReadingRate?(rate: number): Promise<ReadingActionResult>;
}

export interface ReadingActionResult { ok: boolean; error?: string }

const unavailable = async (): Promise<never> => { throw new Error("Providers are unavailable in this build."); };

const offlineStatus = (): AiStatus => ({
  chatgpt: { connected: false, email: "", name: "", welcomeSeen: true, encrypted: false },
  claude: { installed: false, loggedIn: false },
  agy: { installed: false, loggedIn: false, models: [] },
  gemini: { configured: false },
  openrouter: { configured: false },
  custom: { configured: false, baseUrl: "", hasKey: false },
});

export function createMobileAi(plugin: MobilePlugin): StudyGuideAi {
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  const cancelIdleUnload = () => {
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = null;
  };
  const scheduleIdleUnload = () => {
    cancelIdleUnload();
    if (!plugin.unload) return;
    idleTimer = setTimeout(() => {
      idleTimer = null;
      void plugin.unload?.().catch(() => {});
    }, MOBILE_IDLE_UNLOAD_MS);
  };
  return {
    status: async () => offlineStatus(),
    signInChatGPT: unavailable,
    signOutChatGPT: unavailable,
    chatgptWelcomeSeen: async () => true,
    chatgptModels: async () => ({ ok: false, error: "Offline app." }),
    recheckClaude: async () => ({ installed: false, loggedIn: false }),
    recheckAgy: async () => ({ installed: false, loggedIn: false, models: [] }),
    openRouterKey: unavailable,
    openRouterModels: async () => ({ ok: false, error: "Offline app." }),
    geminiKey: unavailable,
    geminiModels: async () => ({ ok: false, error: "Offline app." }),
    customEndpoint: unavailable,
    customModels: async () => ({ ok: false, error: "Offline app." }),
    localStatus: endpoints => plugin.localStatus(endpoints),
    offlineCatalog: async () => [],
    offlineSelect: async () => ({ ok: false, error: "Built-in offline AI is available in the desktop app." }),
    offlineStatus: async () => ({
      totalRamBytes: 0,
      selectedModel: "",
      model: null,
      installed: false,
      modelState: "missing" as const,
      runtime: { state: "stopped", baseUrl: "", token: "", modelPath: "", error: "" },
    }),
    speechWarm: async () => ({ ok: false, error: "Offline voices are available in the desktop app." }),
    offlineDownload: async () => ({ ok: false, error: "Built-in offline AI is available in the desktop app." }),
    offlineCancel: async () => ({ ok: true }),
    offlineRemove: async () => ({ ok: false }),
    offlineStop: async () => ({ ok: true }),
    onOfflineProgress: () => () => {},
    localRoute: async () => ({ ok: true, names: [] }),
    hfScan: async () => ({ ok: false, error: "Model browsing is unavailable here." }),
    hfPull: async () => ({ ok: false, error: "Model downloads are unavailable here." }),
    visionDescribe: request => plugin.visionDescribe(request),
    speak: plugin.speak ? request => plugin.speak!(request) : undefined,
    stopSpeech: plugin.stopSpeech ? () => plugin.stopSpeech!() : undefined,
    listen: plugin.listen ? request => plugin.listen!(request) : undefined,
    startReading: plugin.startReading ? request => plugin.startReading!(request) : undefined,
    pauseReading: plugin.pauseReading ? () => plugin.pauseReading!() : undefined,
    resumeReading: plugin.resumeReading ? () => plugin.resumeReading!() : undefined,
    stopReading: plugin.stopReading ? () => plugin.stopReading!() : undefined,
    setReadingRate: plugin.setReadingRate ? rate => plugin.setReadingRate!(rate) : undefined,
    ask: request => {
      cancelIdleUnload();
      return plugin.ask(capMobileAsk(request)).catch(error => {
        scheduleIdleUnload();
        throw error;
      });
    },
    cancel: id => plugin.cancel(id),
    onEvent(callback) {
      let live = true;
      let handle: { remove(): void } | null = null;
      void plugin.addListener("aiEvent", event => {
        cancelIdleUnload();
        if (event.type === "done" || event.type === "error") scheduleIdleUnload();
        callback(event);
      }).then(listener => {
        if (live) handle = listener;
        else void listener.remove();
      });
      return () => {
        live = false;
        cancelIdleUnload();
        const current = handle;
        handle = null;
        current?.remove();
      };
    },
  };
}
