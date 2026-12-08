export interface MobilePluginStatus {
  models: LocalModel[];
  active: string;
  budget: { ok: boolean };
}

export interface MobilePlugin {
  status(): Promise<MobilePluginStatus>;
  localStatus(endpoints: LocalEndpoint[]): Promise<LocalRuntimeStatus[]>;
  ask(request: Parameters<StudyGuideAi["ask"]>[0]): Promise<boolean>;
  cancel(id: string): Promise<boolean>;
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
    ask: request => plugin.ask(request),
    cancel: id => plugin.cancel(id),
    onEvent(callback) {
      let live = true;
      let handle: { remove(): void } | null = null;
      void plugin.addListener("aiEvent", callback).then(listener => {
        if (live) handle = listener;
        else void listener.remove();
      });
      return () => {
        live = false;
        const current = handle;
        handle = null;
        current?.remove();
      };
    },
  };
}
