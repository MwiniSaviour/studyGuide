import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { savedLocalEndpoints, savedMode, savedProvider } from "./ai";

export interface QuickPassage { text: string; page: number; markId?: string }

export function buildQuickMessages(passage: QuickPassage, followUps: string[]) {
  const first = { role: "user" as const, content: `Explain this passage in plain words.\n[Page ${passage.page}]\n${passage.text}` };
  return [first, ...followUps.map(content => ({ role: "user" as const, content }))];
}

interface Turn { role: "user" | "assistant"; content: string; error?: string }

export function QuickDiscuss({ passage, onClose, onSave }: {
  passage: QuickPassage;
  onClose: () => void;
  onSave: (answer: string) => void;
}) {
  const ai = window.studyGuideDesktop?.ai;
  const [messages, setMessages] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef<string | null>(null);
  const followUps = useRef<string[]>([]);
  const answers = useRef<string[]>([]);
  const questionRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!ai) return;
    return ai.onEvent(event => {
      if (event.id !== busyRef.current) return;
      setMessages(list => {
        const next = list.slice();
        const last = next[next.length - 1];
        if (!last || last.role !== "assistant") return list;
        if (event.type === "delta") {
          const text = last.content + (event.text ?? "");
          answers.current.push(event.text ?? "");
          next[next.length - 1] = { ...last, content: text };
        }
        if (event.type === "error") next[next.length - 1] = { ...last, error: event.message || "Couldn't answer." };
        return next;
      });
      if (event.type !== "delta") { busyRef.current = null; setBusy(false); }
    });
  }, [ai]);

  const ask = useCallback(async (question: string) => {
    if (!ai || !question.trim() || busyRef.current) return;
    const id = crypto.randomUUID();
    busyRef.current = id;
    setBusy(true);
    followUps.current = [...followUps.current, question.trim()];
    setMessages(list => [...list, { role: "user", content: question.trim() }, { role: "assistant", content: "" }]);
    setInput("");
    try {
      const mode = savedMode();
      let provider: "local" | "chatgpt" | "claude" | "agy" | "gemini" | "openrouter" | "custom" = "local";
      let model = "";
      let baseUrl: string | undefined;
      if (mode === "offline") {
        const statuses = await ai.localStatus(savedLocalEndpoints());
        const found = statuses.flatMap(status => status.models.map(modelInfo => ({ ...modelInfo, baseUrl: status.baseUrl })))[0];
        if (!found) throw new Error("No local model is available.");
        model = found.id;
        baseUrl = found.baseUrl;
      } else {
        provider = savedProvider() as typeof provider;
        model = "";
      }
      await ai.ask({ id, provider, model, baseUrl,
        document: { name: `Passage p. ${passage.page}`, text: `[Page ${passage.page}]\n${passage.text}\n\n`, truncated: false, recognized: false },
        messages: buildQuickMessages(passage, followUps.current) });
    } catch (error) {
      setMessages(list => {
        const next = list.slice();
        next[next.length - 1] = { role: "assistant", content: "", error: error instanceof Error ? error.message : "Couldn't answer." };
        return next;
      });
      busyRef.current = null;
      setBusy(false);
    }
  }, [ai, passage]);

  useEffect(() => { void ask("Explain this passage in plain words."); }, []);

  return <div className="quick-discuss" role="dialog" aria-label="Passage discussion">
    <div className="quick-discuss-head">
      <strong>Page {passage.page}</strong>
      <button className="pill-btn" aria-label="Close passage discussion" title="Close" onClick={onClose}><Icon name="close" size={14} /></button>
    </div>
    <div className="quick-discuss-body">
      {messages.map((turn, index) => (
        <div key={index} className={`quick-turn ${turn.role}`}>
          {turn.error ? <p className="study-tool-error">{turn.error}</p> : <p>{turn.content || (busy ? "…" : "")}</p>}
        </div>
      ))}
    </div>
    <form onSubmit={event => { event.preventDefault(); void ask(input); }}>
      <input ref={questionRef} value={input} aria-label="Ask a follow-up" placeholder="Ask a follow-up…"
        onChange={event => setInput(event.target.value)} />
      <button className="btn ghost" type="submit" disabled={!input.trim() || busy}>Ask</button>
      <button className="btn primary" type="button" disabled={!answers.current.length}
        onClick={() => onSave(answers.current.join("").trim().slice(0, 2000))}>Save note</button>
    </form>
  </div>;
}
