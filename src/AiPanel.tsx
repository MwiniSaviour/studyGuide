import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./icons";
import { copyText } from "./clipboard";
import type { PDFDocumentProxy } from "./pdf";
import { getAiHistory, getRecent, saveAiHistory } from "./recent";
import { ocrSession } from "./lib/ocr";
import { AGY_URL, CLAUDE_CODE_URL, PROVIDERS, savedGeminiMode, savedLocalEndpoints, savedMode, savedProvider, savedVisionEnabled, savedVisionModel, saveAiPreference, saveMode, saveVisionEnabled, signInChatGPT, subscribeAiPreferences, USAGE_URL } from "./ai";
import { getVisualNotes, onStoredDataCleared, saveVisualNotes } from "./recent";
import { capNotes, pageOrder, renderPageImage, visibleNotes, type VisualNote } from "./visualNotes";
import { Modal } from "./Dialogs";
import { readSetting } from "./preferences";
import { loadPdf } from "./pdf";
import { StudyTools } from "./StudyTools";
import type { StudyCourse } from "./study";
import { documentText, MAX_DOC_CHARS } from "./documentText";

export { documentText } from "./documentText";

const AiMarkdown = lazy(() => import("./AiMarkdown").then((module) => ({ default: module.AiMarkdown })));

export interface AiContext {
  text: string;
  page: number;
}

interface Message extends AiMessage {
  context?: AiContext;
  error?: { message: string; code?: string; link?: string };
}

const CLAUDE_MODELS = [
  { id: "", name: "Default model" },
  { id: "sonnet", name: "Sonnet" },
  { id: "opus", name: "Opus" },
  { id: "haiku", name: "Haiku" },
];

// ── Panel ─────────────────────────────────────────────────────────────────────────────────
// Keep partial replies and provider errors when the panel closes. Protected documents are session-only.
const conversations = new Map<string, { messages: Message[]; generation: number; persist: boolean }>();
let lastChatClear = 0;
export function forgetClearedChats(generation: number) {
  lastChatClear = Math.max(lastChatClear, generation);
  for (const [id, chat] of conversations) {
    if (chat.persist && chat.generation < generation) conversations.delete(id);
  }
}

function rememberChat(id: string, persist: boolean, messages: Message[], generation: number) {
  if (!persist || generation >= lastChatClear) conversations.set(id, { messages, generation, persist });
}

function CopyResponse({ text }: { text: string }) {
  const [label, setLabel] = useState("Copy response");
  useEffect(() => {
    if (label === "Copy response") return;
    const timer = window.setTimeout(() => setLabel("Copy response"), 2200);
    return () => window.clearTimeout(timer);
  }, [label]);

  return (
    <button className="link small copy-response" title="Copy response as Markdown"
      onClick={async () => setLabel(await copyText(text) ? "Copied" : "Copy failed")}>
      <Icon name={label === "Copied" ? "check" : "copy"} size={13} />
      <span aria-live="polite">{label}</span>
    </button>
  );
}

// Failed and empty answers aren't kept.
const storedMessages = (messages: Message[]) =>
  messages.filter((m) => !m.error && m.content).map(({ role, content, context }) => ({ role, content, ...(context ? { context } : {}) }));

function NewConversationDialog({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  return <div onMouseDownCapture={event => {
    // The backdrop closes on mousedown; its default action must not blur the restored button.
    if (event.target === event.currentTarget.querySelector(".modal-backdrop")) event.preventDefault();
  }} onKeyDown={event => {
    event.stopPropagation();
    if (event.key === "Escape") { event.preventDefault(); onCancel(); }
    if (event.key !== "Tab") return;
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>("button");
    const first = buttons[0], last = buttons[buttons.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }}>
    <Modal title="Start a new conversation?" onClose={onCancel}>
      <div className="password-form">
        <p>The current conversation for this document will be deleted. This cannot be undone.</p>
        <div className="form-actions">
          <button className="btn ghost" autoFocus onClick={onCancel}>Cancel</button>
          <button className="btn primary" onClick={onConfirm}>Delete conversation</button>
        </div>
      </div>
    </Modal>
  </div>;
}

function Conversation({ messages, busy, docName, context, onGoToPage, provider, onSignIn, onSuggestion }: {
  messages: Message[];
  busy: string | null;
  docName: string;
  context: AiContext | null;
  onGoToPage: (n: number) => void;
  provider: string;
  onSignIn: () => void;
  onSuggestion: (question: string) => void;
}) {
  return <>
    {messages.length === 0 && (
      <div className="ai-empty">
        <p>Ask anything about <strong>{docName.replace(/\.pdf$/i, "")}</strong>, or select text in the document and choose <em>Ask AI</em>.</p>
        <div className="suggestions">
          {(context ? ["Explain this in simple terms", "Why does this matter?", "Summarize this passage"]
            : ["Summarize this document", "What are the key takeaways?", "What questions does this leave open?"]).map((q) => (
            <button key={q} className="suggestion" onClick={() => onSuggestion(q)}>{q}</button>
          ))}
        </div>
      </div>
    )}
    {messages.map((m, i) => (
      <div key={i} className={`msg ${m.role}`}>
        {m.role === "user" ? (
          <>
            {m.context && <blockquote>p. {m.context.page}: {m.context.text.length > 220 ? m.context.text.slice(0, 220) + "…" : m.context.text}</blockquote>}
            <p>{m.content}</p>
          </>
        ) : m.error ? (
          <div className="msg-error">
            <p>{m.error.message}</p>
            {m.error.code === "usage_limit" && provider === "chatgpt" && (
              <a className="btn primary" href={m.error.link || USAGE_URL} target="_blank" rel="noreferrer">Manage usage</a>
            )}
            {m.error.code === "signed_out" && provider === "chatgpt" && (
              <button className="btn primary" onClick={onSignIn}>Continue with ChatGPT</button>
            )}
          </div>
        ) : m.content ? (
          <>
            <Suspense fallback={<p style={{ whiteSpace: "pre-wrap" }}>{m.content}</p>}>
              <AiMarkdown text={m.content} onPage={onGoToPage} />
            </Suspense>
            {(!busy || i < messages.length - 1) && <CopyResponse text={m.content} />}
          </>
        ) : (
          <div className="typing" aria-label="Thinking"><span /><span /><span /></div>
        )}
      </div>
    ))}
  </>;
}

const LOCAL_SUGGESTIONS = [
  { id: "ollama pull qwen3:0.6b", body: "4–6 GB devices — fastest, for short questions" },
  { id: "ollama pull qwen3:1.7b", body: "8 GB devices — balanced default" },
  { id: "ollama pull qwen3:4b", body: "12 GB and up — best answers on long documents" },
];

function LocalSetup({ statuses, onSwitchOnline, onSettings }: {
  statuses: LocalRuntimeStatus[];
  onSwitchOnline: () => void;
  onSettings: () => void;
}) {
  const detected = statuses.filter(status => status.ok);
  const models = detected.flatMap(status => status.models.map(model => ({ ...model, baseUrl: status.baseUrl })));
  return <div className="ai-card">
    <h3>Ask AI runs on this device</h3>
    <p>Questions, page passages and answers stay here. Nothing is sent online.</p>
    {models.length > 0 ? (
      <>
        <p><strong>Already on this device:</strong></p>
        <ul className="local-models">
          {models.map(model => <li key={`${model.baseUrl}:${model.id}`}><code>{model.id}</code> · {model.source}{model.bytes ? ` · ${(model.bytes / 1_000_000_000).toFixed(1)} GB` : ""}</li>)}
        </ul>
        <p className="fine">Choose one from the model list below to start asking.</p>
      </>
    ) : (
      <>
        <p>No local model is running. Install Ollama, then download a model in a terminal:</p>
        <div className="suggestions local-suggestions">
          {LOCAL_SUGGESTIONS.map(suggestion => (
            <div key={suggestion.id} className="local-suggestion">
              <code>{suggestion.id}</code>
              <span className="fine">{suggestion.body}</span>
            </div>
          ))}
        </div>
        <p className="fine">llama.cpp's <code>llama-server</code> works too. The network is used only to download a runtime or model.</p>
      </>
    )}
    <div className="ai-card-actions">
      <button className="btn ghost" onClick={onSettings}>Local settings</button>
      <button className="link small" onClick={onSwitchOnline}>Switch to online</button>
    </div>
  </div>;
}

interface Props {
  pdf: PDFDocumentProxy;
  docId: string;
  /** Save the conversation with the document (off for password-protected documents). */
  persist: boolean;
  docName: string;
  context: AiContext | null;
  onClearContext: () => void;
  onGoToPage: (n: number) => void;
  onSettings: () => void;
  onClose: () => void;
  course: StudyCourse | null;
  studyPersist: boolean;
  onRecognizeText: () => void;
  currentPage: number;
}

export function AiPanel({ pdf, docId, persist, docName, context, onClearContext, onGoToPage, onSettings, onClose, course, studyPersist, onRecognizeText, currentPage }: Props) {
  const ai = window.studyGuideDesktop?.ai;
  const [status, setStatus] = useState<AiStatus | null>(null);
  const mode = useSyncExternalStore(subscribeAiPreferences, savedMode);
  const [endpoints, setEndpoints] = useState<LocalEndpoint[]>(() => savedLocalEndpoints());
  const [localStatuses, setLocalStatuses] = useState<LocalRuntimeStatus[]>([]);
  const [localChoice, setLocalChoice] = useState<{ id: string; baseUrl: string; bytes: number } | null>(null);
  const visionEnabled = useSyncExternalStore(subscribeAiPreferences, savedVisionEnabled);
  const visionModel = useSyncExternalStore(subscribeAiPreferences, savedVisionModel);
  const [notes, setNotes] = useState<VisualNote[]>([]);
  const [notesGeneration, setNotesGeneration] = useState<number | null>(null);
  const [visionPaused, setVisionPaused] = useState(false);
  const provider = useSyncExternalStore(subscribeAiPreferences, savedProvider);
  const geminiMode = useSyncExternalStore(subscribeAiPreferences, savedGeminiMode);
  const askProvider = mode === "offline" ? "local" : provider === "gemini" && geminiMode === "agy" ? "agy" : provider;
  const keyRevision = useSyncExternalStore(subscribeAiPreferences, () => readSetting("studyguide:ai-key-revision"));
  const [models, setModels] = useState<{ id: string; name: string }[]>([]);
  const agyModels = useMemo(() => [{ id: "", name: "Default model" }, ...(status?.agy?.models ?? [])], [status?.agy?.models]);
  const modelKey = `studyguide:ai-model:${askProvider}`;
  const savedModel = useSyncExternalStore(subscribeAiPreferences, () => readSetting(modelKey) ?? "");
  const cloudModel = askProvider === "chatgpt" && models.length && !models.some(m => m.id === savedModel) ? models[0].id
    : askProvider === "agy" && savedModel && !agyModels.some(m => m.id === savedModel) ? "" : savedModel;
  const availableLocal = localStatuses.filter(entry => entry.ok).flatMap(entry => entry.models.map(entryModel => ({ ...entryModel, baseUrl: entry.baseUrl })));
  const localModel = localChoice && availableLocal.some(entry => entry.id === localChoice.id && entry.baseUrl === localChoice.baseUrl)
    ? localChoice : availableLocal[0] ?? null;
  const vlm = availableLocal.find(entry => entry.id === visionModel) ?? null;
  const visionReady = mode === "offline" && !!ai && !!vlm && visionEnabled && !visionPaused;
  const model = mode === "offline" ? (localModel?.id ?? "") : cloudModel;
  const [messages, setMessages] = useState<Message[]>(() => conversations.get(docId)?.messages ?? []);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [confirmNew, setConfirmNew] = useState(false);
  const [studyTab, setStudyTab] = useState<"chat" | "quiz" | "flashcards" | "summary">("chat");
  const [generationRequest, setGenerationRequest] = useState<{ tab: "quiz" | "flashcards"; id: number } | null>(null);
  const generationSequence = useRef(0);
  const busyRef = useRef<string | null>(null);
  const preparing = useRef<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const newConversationRef = useRef<HTMLButtonElement>(null);
  const cancelNew = () => { setConfirmNew(false); newConversationRef.current?.focus(); };

  // The panel is mounted per document (keyed by docId in App), so this conversation always belongs to docId.
  const [generation, setGeneration] = useState<number | null>(() => conversations.get(docId)?.generation ?? (persist ? null : 0));
  const loaded = generation !== null;
  useEffect(() => {
    if (loaded) return;
    let cancelled = false;
    void getAiHistory(docId).then(({ messages, generation }) => {
      if (cancelled) return;
      setMessages(messages);
      setGeneration(generation);
    });
    return () => { cancelled = true; };
  }, [docId, loaded]);
  useEffect(() => {
    if (generation === null) return;
    rememberChat(docId, persist, messages, generation);
    // Save once an answer has finished (not on every streamed word).
    if (persist && !busy) void saveAiHistory(docId, storedMessages(messages), generation);
  }, [docId, messages, busy, generation, persist]);
  useEffect(() => subscribeAiPreferences(() => setEndpoints(savedLocalEndpoints())), []);
  useEffect(() => {
    if (!ai || mode !== "offline") { setLocalStatuses([]); return; }
    let current = true;
    const refresh = () => {
      void ai.localStatus(endpoints).then(value => { if (current) setLocalStatuses(value); })
        .catch(() => { if (current) setLocalStatuses([]); });
    };
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    return () => { current = false; window.clearInterval(timer); };
  }, [ai, mode, endpoints]);
  useEffect(() => {
    if (!persist) { setNotes([]); setNotesGeneration(0); return; }
    let current = true;
    void getVisualNotes(docId).then(value => {
      if (current) { setNotes(value.notes); setNotesGeneration(value.generation); }
    }).catch(() => { if (current) setNotesGeneration(0); });
    return () => { current = false; };
  }, [docId, persist]);
  useEffect(() => {
    if (notesGeneration === null || !persist) return;
    void saveVisualNotes(docId, notes.map(({ page, text, createdAt }) => ({ page, text, createdAt })), notesGeneration);
  }, [docId, notes, notesGeneration, persist]);
  useEffect(() => onStoredDataCleared((category, generation) => {
    if (category === "vision" && generation > (notesGeneration ?? 0)) { setNotes([]); setNotesGeneration(generation); }
  }), [notesGeneration]);
  useEffect(() => {
    if (mode === "offline") return;
    let current = true;
    void ai?.status().then(value => { if (current) setStatus(value); }).catch(() => { if (current) setSetupError("Couldn't check AI connections."); });
    return () => { current = false; };
  }, [ai, keyRevision, mode]);
  useEffect(() => { if (context) inputRef.current?.focus(); }, [context]);

  // ChatGPT's model list depends on the signed-in account.
  const chatgptConnected = !!status?.chatgpt.connected;
  useEffect(() => {
    setSetupError(null);
    if (!ai || mode !== "online" || provider !== "chatgpt" || !chatgptConnected) return;
    let current = true;
    void ai.chatgptModels().then((result) => {
      if (!current) return;
      if (!result.ok) {
        if (result.code === "signed_out") void ai.status().then(setStatus);
        setSetupError(result.error ?? null);
        return;
      }
      setModels(result.models ?? []);
    });
    return () => { current = false; };
  }, [ai, mode, provider, chatgptConnected]);

  // Stream answers into the last assistant message.
  useEffect(() => {
    if (!ai) return;
    return ai.onEvent((event) => {
      if (event.id !== busyRef.current) return;
      setMessages((list) => {
        const next = list.slice();
        const last = next[next.length - 1];
        if (!last || last.role !== "assistant") return list;
        if (event.type === "delta") next[next.length - 1] = { ...last, content: last.content + (event.text ?? "") };
        if (event.type === "error") next[next.length - 1] = { ...last, error: { message: event.message ?? "Something went wrong.", code: event.code, link: event.link } };
        return next;
      });
      if (event.type !== "delta") {
        busyRef.current = null;
        setBusy(null);
        if (event.code === "signed_out") void ai.status().then(setStatus);
      }
    });
  }, [ai]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const connected = {
    chatgpt: chatgptConnected,
    claude: !!status?.claude.installed && status.claude.loggedIn,
    agy: !!status?.agy?.installed && !!status.agy.loggedIn,
    gemini: !!status?.gemini?.configured && !!model,
    openrouter: !!status?.openrouter?.configured && !!model,
    custom: !!status?.custom?.configured && !!model,
  };
  const ready = loaded && (mode === "offline" ? !!localModel : !!(connected as Record<string, boolean>)[askProvider]);

  // Closing the panel, entering focus mode, or opening another document ends an answer in progress the way Stop does.
  // Otherwise it keeps running unseen, holds one of the two answers allowed at a time, and comes back never finishing.
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  useEffect(() => () => {
    preparing.current = null;
    const id = busyRef.current;
    if (!id) return;
    busyRef.current = null;
    void ai?.cancel(id);
    const list = messagesRef.current;
    const last = list[list.length - 1];
    const kept = last?.role === "assistant" && !last.content && !last.error ? list.slice(0, -1) : list;
    if (generation !== null) {
      rememberChat(docId, persist, kept, generation);
      if (persist) void saveAiHistory(docId, storedMessages(kept), generation);
    }
  }, [ai, docId, persist, generation]);
  const stop = () => {
    if (!busy) return;
    if (preparing.current !== busy) { void ai?.cancel(busy); return; }
    preparing.current = null;
    busyRef.current = null;
    setBusy(null);
    setMessages(list => list.slice(0, -1));
  };

  const describePage = useCallback(async (page: number) => {
    if (!ai || !vlm || busyRef.current) return;
    const already = notes.some(note => note.page === page);
    if (already) return;
    try {
      const image = await renderPageImage(pdf, page);
      const result = await ai.visionDescribe({ baseUrl: vlm.baseUrl, model: vlm.id, image, bytes: vlm.bytes, question: "Describe this page" });
      if (!result.ok) throw new Error(result.error || "Vision failed.");
      const text = (result.text || "").trim().slice(0, 200);
      setNotes(list => [...list.filter(note => note.page !== page), { page, text, createdAt: Date.now() }]);
    } catch {
      setNotes(list => [...list.filter(note => note.page !== page), { page, text: "", createdAt: Date.now(), failed: true }]);
    }
  }, [ai, vlm, pdf, notes]);

  useEffect(() => {
    if (!visionReady || !persist) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      for (const page of pageOrder(currentPage, pdf.numPages)) {
        if (cancelled || busyRef.current || input.trim()) return;
        if (notes.some(note => note.page === page)) continue;
        await describePage(page);
      }
    }, 5000);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [visionReady, persist, currentPage, pdf, notes, input, busy, describePage]);

  const send = useCallback(async (question: string) => {
    if (!ai || !question.trim() || busyRef.current || !ready) return;
    const turn: Message = { role: "user", content: question.trim(), ...(context ? { context } : {}) };
    const history = [...messages.filter((m) => !m.error && m.content), turn];
    const id = crypto.randomUUID();
    preparing.current = id;
    busyRef.current = id;
    setBusy(id);
    setMessages([...messages, turn, { role: "assistant", content: "" }]);
    setInput("");
    onClearContext();
    try {
      const session = ocrSession(pdf);
      const currentDocument = (askProvider === "gemini" || askProvider === "openrouter" || askProvider === "custom") && context
        ? { text: "", truncated: true, recognized: !!session && (session.embedded.has(context.page) || !!session.pages.get(context.page)?.length) }
        : await documentText(pdf);
      if (preparing.current !== id) return;
      let document = currentDocument;
      if (course) {
        const parts = [`[Course: ${course.name}]`, `[Active document: ${docName}]\n${currentDocument.text}`];
        let remaining = MAX_DOC_CHARS - parts.join("\n\n").length;
        let truncated = currentDocument.truncated;
        let recognized = currentDocument.recognized;
        const documents = course.documents.filter(item => item.id !== docId);
        for (const studyDocument of documents) {
          if (preparing.current !== id) return;
          if (remaining <= 0) { truncated = true; break; }
          const recent = await getRecent(studyDocument.id);
          if (!recent) throw new Error(`Couldn't load ${studyDocument.name} from Recent.`);
          const otherPdf = await loadPdf(new Uint8Array(await recent.data.arrayBuffer()), new AbortController().signal);
          try {
            const extracted = await documentText(otherPdf);
            const block = `\n[Course document: ${studyDocument.name}]\n${extracted.text}`;
            const included = block.slice(0, remaining);
            parts.push(included);
            remaining -= included.length;
            truncated ||= extracted.truncated || included.length < block.length;
            recognized ||= extracted.recognized;
          } finally {
            await otherPdf.loadingTask.destroy();
          }
        }
        document = { text: parts.join("\n\n"), truncated, recognized };
      }
      if (mode === "offline" && notes.length) {
        const chosen = capNotes(visibleNotes(document.text, question, notes));
        if (chosen.length) {
          const labels = chosen.map(note => `[Visual note p. ${note.page}]\n${note.text}`).join("\n\n");
          document = { ...document, text: `${document.text}\n\n${labels}\n\n` };
        }
      }
      if (preparing.current !== id) return;
      preparing.current = null;
      await ai.ask({ id, provider: askProvider, model, baseUrl: mode === "offline" ? localModel?.baseUrl : undefined,
        bytes: mode === "offline" ? localModel?.bytes : undefined, contextTokens: mode === "offline" ? 4096 : undefined,
        document: { name: course ? `${docName} (${course.name})` : docName, ...document },
        messages: history.map(({ role, content, context }) => ({ role, content, ...(context ? { context } : {}) })) });
    } catch (error) {
      if (busyRef.current !== id) return;
      preparing.current = null;
      busyRef.current = null;
      setBusy(null);
      setMessages((list) => {
        const next = list.slice();
        const detail = error instanceof Error && error.message.startsWith("Couldn't load ") ? ` ${error.message}` : "";
        const message = course ? `studyGuide couldn't prepare the course documents.${detail} Check that course files are still in Recent and try again.`
          : "studyGuide couldn't send that question.";
        next[next.length - 1] = { role: "assistant", content: "", error: { message } };
        return next;
      });
    }
  }, [ai, pdf, context, messages, askProvider, model, mode, localModel, docName, docId, course, notes, onClearContext, ready]);

  const signIn = async () => {
    if (!ai) return;
    setSigningIn(true);
    setSetupError(null);
    const result = await signInChatGPT(ai);
    setSigningIn(false);
    setSetupError(result.error);
    setStatus(result.status);
  };

  const placeholder = !ready ? (mode === "offline" ? "Start a local model to ask questions" : "Connect an AI provider to ask questions")
    : context ? "Ask about the selected passage…" : "Ask about this document…";

  return (
    <aside className="ai-panel study-panel" aria-label="Course AI Study Assistant">
      <header className="ai-head">
        <div className="ai-title"><Icon name="sparkle" size={16} /> Course AI Study Assistant</div>
        {ai && (mode === "offline" ? (
          <button className="ai-mode" aria-label="Switch to online providers" title="Switch to online providers"
            disabled={!!busy} onClick={() => saveMode("online")}>Offline · Local only</button>
        ) : (
          <>
            <select className="ai-provider" aria-label="AI provider" value={provider} disabled={!!busy}
              onChange={event => saveAiPreference("studyguide:ai-provider", event.target.value)}>
              {Object.entries(PROVIDERS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
            <button className="link small" disabled={!!busy} onClick={() => saveMode("offline")}>Use offline</button>
          </>
        ))}
        <div className="ai-head-actions">
          <button ref={newConversationRef} className="pill-btn" title="New conversation" aria-label="New conversation" disabled={!messages.length || !!busy} onClick={() => setConfirmNew(true)}>
            <Icon name="plus" size={15} />
          </button>
          <button className="pill-btn" title="Close" aria-label="Close Ask AI" onClick={onClose}>
            <Icon name="close" size={15} />
          </button>
        </div>
      </header>

      <nav className="study-tabs" role="tablist" aria-label="Study assistant tools">
        {([
          ["chat", "AI Chat"],
          ["quiz", "Quizzes"],
          ["flashcards", "Flashcards"],
          ["summary", "Summary"],
        ] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={studyTab === id} className={studyTab === id ? "active" : ""}
            onClick={() => setStudyTab(id)}>{label}</button>
        ))}
      </nav>

      {studyTab === "chat" ? <>
      {course && (
        <div className="study-context">
          <Icon name="book" size={14} />
          <span>Context: {course.name} ({course.documents.length} {course.documents.length === 1 ? "file" : "files"})</span>
        </div>
      )}
      <div className="ai-body" ref={listRef}>
        {!ai ? (
          <div className="ai-card"><p>Ask AI is available in the studyGuide desktop app.</p></div>
        ) : mode === "offline" ? (
          ready ? (
            <Conversation messages={messages} busy={busy} docName={docName} context={context} onGoToPage={onGoToPage}
              provider={provider} onSignIn={signIn} onSuggestion={(question) => void send(question)} />
          ) : (
            <LocalSetup statuses={localStatuses} onSwitchOnline={() => saveMode("online")} onSettings={onSettings} />
          )
        ) : !status ? (
          <p className="ai-checking">Checking connections…</p>
        ) : provider === "chatgpt" && !chatgptConnected ? (
          <div className="ai-card">
            <h3>Use your ChatGPT plan</h3>
            <p>Sign in with ChatGPT to ask questions using your existing ChatGPT plan (Go, Plus, or Pro). No API key needed.</p>
            {/* Stays clickable while waiting: a closed browser tab is opened again. */}
            <button className="btn primary chatgpt-btn" onClick={signIn}>
              {signingIn ? "Open the sign-in page again" : "Continue with ChatGPT"}
            </button>
            {signingIn && <p className="fine">Finish signing in in your browser, then come back here.</p>}
            <p className="fine">When you ask, studyGuide sends your question and the document's text to OpenAI. Nothing is sent otherwise.</p>
          </div>
        ) : provider === "claude" && !(status.claude.installed && status.claude.loggedIn) ? (
          <div className="ai-card">
            <h3>Use your Claude subscription</h3>
            {!status.claude.installed ? (
              <p>studyGuide uses Claude Code, Anthropic's official app, signed in with your own Claude Pro or Max account. Install Claude Code, sign in once, then check again.</p>
            ) : (
              <p>Claude Code is installed but not signed in. Open a terminal, run <code>claude</code>, and sign in with your Claude account.</p>
            )}
            <div className="ai-card-actions">
              {!status.claude.installed && <a className="btn ghost" href={CLAUDE_CODE_URL} target="_blank" rel="noreferrer">Get Claude Code</a>}
              <button className="btn primary" onClick={async () => setStatus({ ...status, claude: await ai.recheckClaude() })}>Check again</button>
            </div>
            <p className="fine">studyGuide never sees your Claude password or tokens. When you ask, it sends your question and the document's text to Anthropic through Claude Code.</p>
          </div>
        ) : askProvider === "agy" && !connected.agy ? (
          <div className="ai-card">
            <h3>Use your Antigravity subscription</h3>
            {!status.agy?.installed ? (
              <p>studyGuide uses the Antigravity CLI (<code>agy</code>), signed in with your Google AI or Antigravity subscription. Install it, sign in once, then check again.</p>
            ) : (
              <p>Antigravity CLI is installed but not signed in. Open a terminal, run <code>agy</code>, and sign in with your Google account.</p>
            )}
            <div className="ai-card-actions">
              {!status.agy?.installed && <a className="btn ghost" href={AGY_URL} target="_blank" rel="noreferrer">Get Antigravity</a>}
              <button className="btn primary" onClick={async () => setStatus({ ...status, agy: await ai.recheckAgy() })}>Check again</button>
            </div>
            <button className="link small" onClick={() => { saveAiPreference("studyguide:ai-gemini-mode", "api"); onSettings(); }}>Or use a Gemini API key</button>
            <p className="fine">studyGuide never sees your Google password or tokens. When you ask, it sends your question and the document's text through the Antigravity CLI with tools blocked.</p>
          </div>
        ) : askProvider === "gemini" && !connected.gemini ? (
          <div className="ai-card">
            <h3>Connect Gemini API</h3>
            <p>{status.gemini?.configured ? "Choose a model for your questions." : "Use your own Gemini API key and choose a model in Settings."}</p>
            <div className="ai-card-actions">
              <button className="btn primary" onClick={onSettings}>Open Ask AI settings</button>
            </div>
            <button className="link small" onClick={() => saveAiPreference("studyguide:ai-gemini-mode", "agy")}>Or use your Antigravity subscription</button>
          </div>
        ) : provider === "openrouter" && !connected.openrouter ? (
          <div className="ai-card">
            <h3>Connect OpenRouter</h3>
            <p>{status.openrouter?.configured ? "Choose a model for your questions." : "Use your own API key and choose a model in Settings."}</p>
            <button className="btn primary" onClick={onSettings}>Open Ask AI settings</button>
          </div>
        ) : provider === "custom" && !connected.custom ? (
          <div className="ai-card">
            <h3>Connect an endpoint</h3>
            <p>{status.custom?.configured ? "Choose a model for your questions." : "Enter your server's address, an optional key, and a model in Settings."}</p>
            <button className="btn primary" onClick={onSettings}>Open Ask AI settings</button>
          </div>
        ) : (
          <>
            {provider === "chatgpt" && !status.chatgpt.welcomeSeen && (
              <div className="ai-card ai-welcome">
                <p><strong>You're connected{status.chatgpt.email ? ` as ${status.chatgpt.email}` : ""}.</strong> Questions you ask in studyGuide use your ChatGPT plan. You can manage usage in ChatGPT settings.</p>
                <div className="ai-card-actions">
                  <a className="btn ghost" href={USAGE_URL} target="_blank" rel="noreferrer">Manage usage</a>
                  <button className="btn primary" onClick={async () => { await ai.chatgptWelcomeSeen(); setStatus(await ai.status()); }}>Got it</button>
                </div>
              </div>
            )}
            <Conversation messages={messages} busy={busy} docName={docName} context={context} onGoToPage={onGoToPage}
              provider={provider} onSignIn={signIn} onSuggestion={(question) => void send(question)} />
          </>
        )}
        {setupError && <div className="msg-error"><p>{setupError}</p></div>}
      </div>

      <footer className="ai-foot">
        {mode === "offline" && ai && vlm && (
          <div className="vision-row">
            <details className="vision-notes">
              <summary>Vision{notes.length ? ` · ${notes.length}` : ""}</summary>
              {notes.length === 0 ? <p className="fine">No visual notes yet.</p> : notes.slice(0, 8).map(note => (
                <div key={note.page} className="vision-note">
                  <button className="link small" onClick={() => onGoToPage(note.page)}>p. {note.page}</button>
                  <span>{note.failed ? "Couldn't describe this page." : note.text || "No description."}</span>
                  <button className="link small" aria-label={`Delete visual note for page ${note.page}`} onClick={() => setNotes(list => list.filter(item => item.page !== note.page))}>×</button>
                </div>
              ))}
            </details>
            <button className="link small" disabled={!!busy} onClick={() => void describePage(currentPage)}>Describe page</button>
            {visionEnabled && <button className="link small" onClick={() => setVisionPaused(value => !value)}>{visionPaused ? "Resume" : "Pause"}</button>}
          </div>
        )}
        {ready && (
          <div className="study-quick-actions" aria-label="Study shortcuts">
            <button onClick={() => {
              setStudyTab("quiz");
              setGenerationRequest({ tab: "quiz", id: ++generationSequence.current });
            }}>Generate quiz from course</button>
            <button onClick={() => {
              setStudyTab("flashcards");
              setGenerationRequest({ tab: "flashcards", id: ++generationSequence.current });
            }}>Create flashcards</button>
            <button onClick={() => void send("Explain the key formula in this document and define each term.")}>Explain formula</button>
          </div>
        )}
        {context && (
          <div className="context-chip">
            <span>p. {context.page}: “{context.text.length > 90 ? context.text.slice(0, 90) + "…" : context.text}”</span>
            <button onClick={onClearContext} aria-label="Ask about the whole document instead" title="Ask about the whole document instead">
              <Icon name="close" size={12} />
            </button>
          </div>
        )}
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          <textarea
            ref={inputRef}
            value={input}
            rows={2}
            disabled={!ready}
            placeholder={placeholder}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(input);
              }
            }}
          />
          {busy ? (
            <button type="button" className="send-btn" onClick={stop} title="Stop" aria-label="Stop">
              <Icon name="stop" size={15} />
            </button>
          ) : (
            <button type="submit" className="send-btn" disabled={!ready || !input.trim()} title="Send (Enter)" aria-label="Send">
              <Icon name="send" size={16} />
            </button>
          )}
        </form>
        {ready && (mode === "offline" ? (
          <div className="ai-meta">
            <select value={localModel?.id ?? ""} aria-label="Local model"
              onChange={(e) => {
                const chosen = availableLocal.find(entry => `${entry.baseUrl}\u0000${entry.id}` === e.target.value);
                setLocalChoice(chosen ? { id: chosen.id, baseUrl: chosen.baseUrl, bytes: chosen.bytes } : null);
              }}>
              {availableLocal.map(entry => <option key={`${entry.baseUrl}:${entry.id}`} value={`${entry.baseUrl}\u0000${entry.id}`}>{entry.name}</option>)}
            </select>
            <span>Offline · runs on this device · 4K context</span>
          </div>
        ) : (
          <div className="ai-meta">
            {askProvider === "gemini" || askProvider === "openrouter" || askProvider === "custom" ? <button className="link small router-model-link" title={model} onClick={onSettings}>{model}</button> :
            <select value={model} onChange={(e) => saveAiPreference(modelKey, e.target.value)} aria-label="Model">
              {(askProvider === "chatgpt" ? models : askProvider === "agy" ? agyModels : CLAUDE_MODELS).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>}
            {askProvider === "chatgpt" ? (
              <span>Using ChatGPT plan · <a href={USAGE_URL} target="_blank" rel="noreferrer">Manage usage</a></span>
            ) : askProvider === "agy" ? <span>Using Antigravity</span> : askProvider === "gemini" ? <span>Billed by Google</span> : askProvider === "openrouter" ? <span>Billed by OpenRouter</span> : askProvider === "custom" ? (
              <span title={status?.custom.baseUrl}>Sent to {status?.custom.configured ? new URL(status.custom.baseUrl).host : "your endpoint"}</span>
            ) : (
              <span>{status?.claude.subscription ? "Using your Claude subscription via Claude Code" : "Using Claude Code"}</span>
            )}
          </div>
        ))}
      </footer>
      </> : (
        <StudyTools pdf={pdf} docId={docId} docName={docName} tab={studyTab}
          onGoToPage={onGoToPage} onRecognizeText={onRecognizeText} generationRequest={generationRequest} persist={studyPersist} />
      )}
      {confirmNew && createPortal(<NewConversationDialog onCancel={cancelNew} onConfirm={() => {
        setConfirmNew(false);
        setMessages([]);
        inputRef.current?.focus();
      }} />, document.body)}
    </aside>
  );
}
