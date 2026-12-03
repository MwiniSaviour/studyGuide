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
}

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
    localRoute: async () => ({ ok: true, names: [] }),
    hfScan: async () => ({ ok: false, error: "Model browsing is unavailable here." }),
    hfPull: async () => ({ ok: false, error: "Model downloads are unavailable here." }),
    visionDescribe: request => plugin.visionDescribe(request),
    ask: request => plugin.ask(request),
    cancel: id => plugin.cancel(id),
    onEvent(callback) {
      let handle: { remove(): void } | null = null;
      void plugin.addListener("aiEvent", callback).then(listener => { handle = listener; });
      return () => handle?.remove();
    },
  };
}
