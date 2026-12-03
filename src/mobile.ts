import { Capacitor, registerPlugin } from "@capacitor/core";
import { createMobileAi, type MobilePlugin } from "./mobileAi";

export function installMobileDesktop(): boolean {
  if (!Capacitor.isNativePlatform()) return false;
  const plugin = registerPlugin<MobilePlugin>("StudyGuideAi");
  window.studyGuideDesktop = {
    ai: createMobileAi(plugin),
    platform: Capacitor.getPlatform(),
    onOpenFile: () => () => {},
    onConverting: () => () => {},
    onOpenFailed: () => () => {},
    onTabCommand: () => () => {},
    onMenuCommand: () => () => {},
    setCanPrint: () => {},
    getPrinters: async () => [],
    printSheets: async () => ({ ok: false, error: "Printing is unavailable on this phone." }),
    openDocument: async () => ({ name: "", data: new Uint8Array() }),
    ready: async () => true,
    fetchPdf: async () => null,
    cancelFetchPdf: async () => true,
    getAppInfo: async () => ({ version: "", mode: "package" as const, location: "", platform: Capacitor.getPlatform(), notifyOnly: true }),
    openDownload: async () => {},
    downloadOcrModel: async () => new Uint8Array(),
    openInstallation: async () => "",
    setTheme: () => {},
    installUpdate: () => {},
    onUpdateStatus: (callback: (status: UpdateStatus) => void) => { callback({ state: "unsupported" }); return () => {}; },
    checkForUpdates: () => {},
    getAutoUpdateEnabled: async () => false,
    setAutoUpdateEnabled: async () => false,
  } as unknown as StudyGuideDesktop;
  document.documentElement.classList.add("phone", `platform-${Capacitor.getPlatform()}`);
  return true;
}
