import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./icons";
import { MoreMenu } from "./MoreMenu";
import type { Mark, MarkupState, StandaloneNote } from "./markup";
import { discussionPreview, type SavedDiscussion } from "./discussionNotes";
import { clipboardImages, fileToDataUrl } from "./noteImages";
import { imageFiles, registerImageDropTarget } from "./imageDropTarget";
import { htmlToPlain, htmlWithImages, sanitizeNoteHtml, titleFromText } from "./richNote";

interface Props {
  state: MarkupState;
  onExport: (format: "markdown" | "json") => void;
  persisted: boolean;
  onReveal: (id: string) => void;
  onNote: (id: string, text: string, html: string) => void;
  onRemove: (id: string) => void;
  onDocNote: (text: string, html: string) => void;
  onAsk: (mark: Mark) => void;
  onDiscussNote: (text: string, page: number) => void;
  onAskNote: (text: string, page: number) => void;
  onNewNote: () => void;
  onStandaloneNote: (id: string, text: string, html: string) => void;
  onStandaloneTitle: (id: string, title: string) => void;
  onRemoveStandaloneNote: (id: string) => void;
  onContinueDiscussion: (discussion: SavedDiscussion) => void;
  onDeleteDiscussion: (id: string) => void;
  onGoToPage: (page: number) => void;
}

function useDebouncedText(value: string, commit: (value: string) => void) {
  const [draft, setDraft] = useState(value);
  const timer = useRef(0);
  const focused = useRef(false);
  const draftRef = useRef(draft);
  const valueRef = useRef(value);
  const commitRef = useRef(commit);
  draftRef.current = draft;
  valueRef.current = value;
  commitRef.current = commit;
  useEffect(() => { if (!focused.current) setDraft(value); }, [value]);
  useEffect(() => () => {
    window.clearTimeout(timer.current);
    if (draftRef.current !== valueRef.current) commitRef.current(draftRef.current);
  }, []);
  return {
    value: draft,
    onChange: (next: string) => {
      setDraft(next);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => commit(next), 400);
    },
    onFocus: () => { focused.current = true; },
    onBlur: () => {
      focused.current = false;
      window.clearTimeout(timer.current);
      if (draft !== value) commit(draft);
    },
  };
}

type RichEditorProps = {
  html: string;
  placeholder: string;
  ariaLabel: string;
  onChange: (text: string, html: string) => void;
  onOpenImage?: (src: string, remove: () => void) => void;
  className?: string;
};

function RichNoteEditor({ html, placeholder, ariaLabel, onChange, onOpenImage, className = "" }: RichEditorProps) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const changeRef = useRef(onChange);
  const htmlRef = useRef(html);
  const emittedRef = useRef<string | null>(null);
  const emitRef = useRef<() => void>(() => {});
  changeRef.current = onChange;

  useEffect(() => {
    if (html === emittedRef.current) return;
    if (ref.current && ref.current.innerHTML !== html) ref.current.innerHTML = html;
    emittedRef.current = html;
    htmlRef.current = html;
  }, [html]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const emit = () => {
    const clean = sanitizeNoteHtml(ref.current?.innerHTML ?? htmlRef.current);
    htmlRef.current = clean;
    emittedRef.current = clean;
    changeRef.current(htmlToPlain(clean), clean);
  };
  emitRef.current = emit;
  const schedule = () => {
    htmlRef.current = sanitizeNoteHtml(ref.current?.innerHTML ?? htmlRef.current);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(emit, 400);
  };
  const range = () => {
    const selection = window.getSelection();
    if (!selection?.rangeCount || !ref.current) return null;
    const candidate = selection.getRangeAt(0);
    if (!ref.current.contains(candidate.commonAncestorContainer)) return null;
    return candidate.cloneRange();
  };
  const restore = (selected: Range | null) => {
    if (!selected) return;
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(selected);
  };

  const wrap = (tag: "mark" | "span", style?: string) => {
    const selected = range();
    if (!selected || selected.collapsed) return;
    const wrapper = document.createElement(tag);
    if (style) wrapper.setAttribute("style", style);
    try {
      selected.surroundContents(wrapper);
    } catch {
      wrapper.appendChild(selected.extractContents());
      selected.insertNode(wrapper);
    }
    restore(selected);
    emit();
  };

  const format = (command: string, value?: string) => {
    ref.current?.focus();
    restore(range());
    document.execCommand(command, false, value);
    emit();
  };

  const insertImages = async (files: File[]) => {
    const images = await Promise.all(files.filter(file => file.type.startsWith("image/")).map(fileToDataUrl));
    const clean = images.filter((src): src is string => !!src);
    if (!clean.length || !ref.current) return;
    const selected = range();
    const target = selected ?? document.createRange();
    if (!selected) {
      target.selectNodeContents(ref.current);
      target.collapse(false);
    }
    target.deleteContents();
    for (const src of clean) {
      const image = document.createElement("img");
      image.className = "note-inline-image";
      image.src = src;
      image.alt = "Pasted image";
      const line = document.createElement("p");
      line.appendChild(document.createElement("br"));
      target.insertNode(line);
      target.insertNode(image);
      target.setStartAfter(image);
      target.collapse(true);
    }
    restore(target);
    emit();
  };

  useEffect(() => registerImageDropTarget(ref.current, files => insertImages(files)), []);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key === "b") { event.preventDefault(); format("bold"); }
    else if (key === "u") { event.preventDefault(); format("underline"); }
    else if (key === "h" && event.shiftKey) { event.preventDefault(); wrap("mark", "background-color: #ffd84d"); }
    else if (key === "]") { event.preventDefault(); wrap("span", "font-size: 1.25em"); }
    else if (key === "[") { event.preventDefault(); wrap("span", "font-size: 0.8em"); }
    else return;
    event.stopPropagation();
  };

  return <div className="note-editor-wrap">
    <div className="note-toolbar" role="toolbar" aria-label="Note formatting">
      <button type="button" onMouseDown={event => event.preventDefault()} onClick={() => format("bold")} aria-label="Bold" title="Bold (Ctrl+B)"><Icon name="bold" size={13} /></button>
      <button type="button" onMouseDown={event => event.preventDefault()} onClick={() => format("underline")} aria-label="Underline" title="Underline (Ctrl+U)"><Icon name="underline" size={13} /></button>
      <button type="button" onMouseDown={event => event.preventDefault()} onClick={() => wrap("mark", "background-color: #ffd84d")} aria-label="Highlight" title="Highlight (Ctrl+Shift+H)"><Icon name="highlight" size={13} /></button>
      <button type="button" onMouseDown={event => event.preventDefault()} onClick={() => wrap("span", "font-size: 1.25em")} aria-label="Increase text size" title="Larger text (Ctrl+])"><Icon name="fontUp" size={13} /></button>
      <button type="button" onMouseDown={event => event.preventDefault()} onClick={() => wrap("span", "font-size: 0.8em")} aria-label="Decrease text size" title="Smaller text (Ctrl+[)"><Icon name="fontDown" size={13} /></button>
    </div>
    <div
      ref={ref}
      className={`note-editor ${className}`}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={ariaLabel}
      data-placeholder={placeholder}
      onClick={event => {
        const target = event.target;
        if (!(target instanceof HTMLImageElement) || !target.classList.contains("note-inline-image") || !onOpenImage) return;
        event.preventDefault();
        event.stopPropagation();
        onOpenImage(target.src, () => { target.remove(); emit(); });
      }}
      onInput={schedule}
      onBlur={() => { window.clearTimeout(timer.current); emit(); }}
      onKeyDown={onKeyDown}
      onPaste={event => {
        const files = clipboardImages(event.clipboardData);
        if (!files.length) return;
        event.preventDefault();
        event.stopPropagation();
        void insertImages(files);
      }}
      onDrop={event => {
        const files = imageFiles(event.dataTransfer.files);
        if (!files.length) return;
        event.preventDefault();
        event.stopPropagation();
        void insertImages(files);
      }}
      onDragOver={event => { event.preventDefault(); event.stopPropagation(); }}
    />
  </div>;
}

type LargeNoteImage = { src: string; remove: () => void };

function NoteImageLightbox({ image, onClose }: { image: LargeNoteImage; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); onClose(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  return createPortal(
    <div className="note-image-lightbox" role="dialog" aria-modal="true" aria-label="Note image"
      onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="note-image-lightbox-body">
        <img src={image.src} alt="Note image enlarged" />
        <div className="note-image-lightbox-actions">
          <button type="button" className="btn ghost" onClick={() => { image.remove(); onClose(); }}>Remove image</button>
          <button type="button" className="btn primary" autoFocus onClick={onClose}>Close</button>
        </div>
      </div>
    </div>, document.body);
}

function CardHeader({ page, title, editableTitle, expanded, onToggle, onReveal, onTitle }: {
  page: number; title: string; editableTitle: boolean; expanded: boolean;
  onToggle: () => void; onReveal: () => void; onTitle?: (title: string) => void;
}) {
  const text = useDebouncedText(title, value => onTitle?.(value));
  return <div className="card-header">
    <button className="card-toggle" aria-expanded={expanded} onClick={onToggle}>
      <span className={expanded ? "card-chevron open" : "card-chevron"}><Icon name="chevronRight" size={12} /></span>
      <span className="mark-page">p. {page}</span>
      {editableTitle ? (
        <input className="note-title" aria-label="Note title" value={text.value} placeholder="Note"
          onChange={event => text.onChange(event.target.value)} onFocus={text.onFocus} onBlur={text.onBlur}
          onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()} />
      ) : <span className="card-preview">{title}</span>}
    </button>
    <button className="card-reveal" onClick={onReveal} aria-label="Show on page" title="Show on page"><Icon name="file" size={13} /></button>
  </div>;
}

function NoteActions({ onDiscuss, onAsk, onDelete, labels }: {
  onDiscuss: () => void; onAsk: () => void; onDelete: () => void; labels: { ask: string; delete: string };
}) {
  return <div className="mark-actions">
    <button className="pill-btn" onClick={onDiscuss} title="Discuss" aria-label="Discuss"><Icon name="note" size={14} /></button>
    <button className="pill-btn" onClick={onAsk} title="Ask AI" aria-label={labels.ask}><Icon name="sparkle" size={14} /></button>
    <button className="pill-btn" onClick={onDelete} title="Delete" aria-label={labels.delete}><Icon name="trash" size={14} /></button>
  </div>;
}

export function NotesPanel({ state, onExport, persisted: _persisted, onReveal, onNote, onRemove, onDocNote, onAsk,
  onDiscussNote, onAskNote, onNewNote, onStandaloneNote, onStandaloneTitle, onRemoveStandaloneNote,
  onContinueDiscussion, onDeleteDiscussion, onGoToPage }: Props) {
  const [largeImage, setLargeImage] = useState<LargeNoteImage | null>(null);
  const documentText = htmlToPlain(state.noteHtml) || state.note;
  const defaultNote: StandaloneNote = {
    id: "doc", page: 1, text: documentText,
    html: state.noteHtml || htmlWithImages(documentText, state.noteImages?.doc),
    title: titleFromText(documentText) || "Note", createdAt: 0,
  };
  const highlights = state.marks.filter(mark => mark.type === "highlight" || (mark.type === "freetext" && mark.text));
  const other = state.marks.length - highlights.length;
  const discussions = Object.values(state.discussions ?? {}).sort((a, b) => a.createdAt - b.createdAt);
  const standalone = [defaultNote, ...(state.standaloneNotes ?? []).sort((a, b) => a.createdAt - b.createdAt)];
  const hasNotes = !!state.marks.length || !!documentText.trim() || !!state.bookmarkedPages?.length
    || !!discussions.length || standalone.length > 1 || !!Object.keys(state.noteImages ?? {}).length;

  return (
    <div className="notes-panel">
      <div className="notes-head">
        <span>{highlights.length ? `${highlights.length} highlight${highlights.length === 1 ? "" : "s"}` : "Notes"}</span>
        <div className="notes-head-actions">
          <button className="pill-btn" onClick={onNewNote} title="New note" aria-label="New note"><Icon name="plus" size={14} /></button>
          <MoreMenu label="Export" items={[
            { kind: "action", icon: "copy", label: "Copy Markdown", disabled: !hasNotes, onSelect: () => onExport("markdown") },
            { kind: "action", icon: "download", label: "Save JSON…", disabled: state.bookmarkedPages === null, onSelect: () => onExport("json") },
          ]} />
        </div>
      </div>

      <ul className="mark-list">
        {standalone.map(note => (
          <StandaloneCard key={note.id} note={note.id === "doc" ? note
            : { ...note, html: note.html || htmlWithImages(note.text, state.noteImages?.[note.id]) }} isDefault={note.id === "doc"}
            onNote={note.id === "doc" ? (_id, text, html) => onDocNote(text, html)
              : (id, text, html) => onStandaloneNote(id, text, html)}
            onTitle={note.id === "doc" ? undefined : onStandaloneTitle}
            onRemove={note.id === "doc" ? () => onDocNote("", "") : onRemoveStandaloneNote}
            onDiscuss={onDiscussNote} onAsk={onAskNote} onGoToPage={onGoToPage}
            onOpenImage={(src, remove) => setLargeImage({ src, remove })} />
        ))}
      </ul>

      {highlights.length > 0 && <ul className="mark-list">
        {highlights.map(mark => (
          <MarkCard key={mark.id} mark={mark.noteHtml ? mark
            : { ...mark, noteHtml: htmlWithImages(mark.note, state.noteImages?.[mark.id]) }} onReveal={onReveal} onNote={onNote}
            onRemove={onRemove} onAsk={onAsk} onDiscuss={onDiscussNote}
            onOpenImage={(src, remove) => setLargeImage({ src, remove })} />
        ))}
      </ul>}
      {other > 0 && <p className="notes-foot">Plus {other} drawing{other === 1 ? "" : "s"} on the pages.</p>}

      {discussions.length > 0 && <>
        <div className="notes-head"><span>Discussions</span></div>
        <ul className="mark-list">
          {discussions.map(discussion => (
            <DiscussionCard key={discussion.id} discussion={discussion}
              onContinue={onContinueDiscussion} onDelete={onDeleteDiscussion} onGoToPage={onGoToPage}
              onDiscuss={onDiscussNote} onAsk={onAskNote} />
          ))}
        </ul>
      </>}
      {largeImage && <NoteImageLightbox image={largeImage} onClose={() => setLargeImage(null)} />}
    </div>
  );
}

function MarkCard({ mark, onReveal, onNote, onRemove, onAsk, onDiscuss, onOpenImage }: {
  mark: Mark;
  onReveal: (id: string) => void;
  onNote: (id: string, text: string, html: string) => void;
  onRemove: (id: string) => void;
  onAsk: (mark: Mark) => void;
  onDiscuss: (text: string, page: number) => void;
  onOpenImage: (src: string, remove: () => void) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const html = mark.noteHtml || (mark.note ? `<p>${mark.note}</p>` : "");
  return (
    <li className={`mark-card${expanded ? " expanded" : ""}`} style={{ "--mark": mark.color } as React.CSSProperties}>
      <CardHeader page={mark.page + 1} title={mark.text || (mark.type === "freetext" ? "Text box" : "Highlight")}
        editableTitle={false} expanded={expanded} onToggle={() => setExpanded(value => !value)}
        onReveal={() => onReveal(mark.id)} />
      {expanded && <>
        <RichNoteEditor html={html} placeholder="Add a note…" ariaLabel="Note" className="mark-note"
          onChange={(text, next) => onNote(mark.id, text, next)} onOpenImage={onOpenImage} />
        <NoteActions onDiscuss={() => onDiscuss(mark.text, mark.page + 1)} onAsk={() => onAsk(mark)}
          onDelete={() => onRemove(mark.id)} labels={{ ask: "Ask AI about this highlight", delete: "Delete highlight" }} />
      </>}
    </li>
  );
}

function StandaloneCard({ note, isDefault, onNote, onTitle, onRemove, onDiscuss, onAsk, onGoToPage, onOpenImage }: {
  note: StandaloneNote;
  isDefault: boolean;
  onNote: (id: string, text: string, html: string) => void;
  onTitle?: (id: string, title: string) => void;
  onRemove: (id: string) => void;
  onDiscuss: (text: string, page: number) => void;
  onAsk: (text: string, page: number) => void;
  onGoToPage: (page: number) => void;
  onOpenImage: (src: string, remove: () => void) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const text = note.text || htmlToPlain(note.html);
  return (
    <li className={`mark-card standalone-note${expanded ? " expanded" : ""}`}>
      <CardHeader page={note.page} title={note.title || "Note"} editableTitle={!isDefault && !!onTitle}
        expanded={expanded} onToggle={() => setExpanded(value => !value)} onReveal={() => onGoToPage(note.page)}
        onTitle={onTitle ? value => onTitle(note.id, value) : undefined} />
      {expanded && <>
        <RichNoteEditor html={note.html || ""} placeholder="Write a note…" ariaLabel="Note" className="mark-note"
          onChange={(nextText, html) => onNote(note.id, nextText, html)} onOpenImage={onOpenImage} />
        <NoteActions onDiscuss={() => onDiscuss(text, note.page)} onAsk={() => onAsk(text, note.page)}
          onDelete={() => onRemove(note.id)} labels={{ ask: "Ask AI about this note", delete: isDefault ? "Clear note" : "Delete note" }} />
      </>}
    </li>
  );
}

function DiscussionCard({ discussion, onContinue, onDelete, onGoToPage, onDiscuss, onAsk }: {
  discussion: SavedDiscussion;
  onContinue: (discussion: SavedDiscussion) => void;
  onDelete: (id: string) => void;
  onGoToPage: (page: number) => void;
  onDiscuss: (text: string, page: number) => void;
  onAsk: (text: string, page: number) => void;
}) {
  const text = discussionPreview(discussion);
  const [expanded, setExpanded] = useState(false);
  return (
    <li className={`mark-card discussion-card${expanded ? " expanded" : ""}`} style={{ "--mark": "var(--accent)" } as React.CSSProperties}>
      <CardHeader page={discussion.passage.page} title={text} editableTitle={false} expanded={expanded}
        onToggle={() => setExpanded(value => !value)} onReveal={() => onGoToPage(discussion.passage.page)} />
      {expanded && <>
        <NoteActions onDiscuss={() => onDiscuss(text, discussion.passage.page)}
          onAsk={() => onAsk(text, discussion.passage.page)} onDelete={() => onDelete(discussion.id)}
          labels={{ ask: "Ask AI about this discussion", delete: "Delete discussion" }} />
        <button className="link small" aria-label="Continue discussion" onClick={() => onContinue(discussion)}>Continue discussion</button>
      </>}
    </li>
  );
}
