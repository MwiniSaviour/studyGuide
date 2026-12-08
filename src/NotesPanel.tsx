import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { MoreMenu } from "./MoreMenu";
import type { Mark, MarkupState, StandaloneNote } from "./markup";
import { discussionPreview, type SavedDiscussion } from "./discussionNotes";
import { clipboardImages, droppedImages, imagesFromFiles } from "./noteImages";
import { imageFiles, registerImageDropTarget } from "./imageDropTarget";

interface Props {
  state: MarkupState;
  onExport: (format: "markdown" | "json") => void;
  persisted: boolean;
  onReveal: (id: string) => void;
  onNote: (id: string, note: string) => void;
  onRemove: (id: string) => void;
  onDocNote: (note: string) => void;
  onAsk: (mark: Mark) => void;
  onDiscussNote: (text: string, page: number) => void;
  onAskNote: (text: string, page: number) => void;
  onNewNote: () => void;
  onStandaloneNote: (id: string, note: string) => void;
  onRemoveStandaloneNote: (id: string) => void;
  onNoteImages: (key: string, images: string[]) => void;
  onContinueDiscussion: (discussion: SavedDiscussion) => void;
  onDeleteDiscussion: (id: string) => void;
  onGoToPage: (page: number) => void;
}

/** Commits text after the reader pauses typing (and on blur), so every keystroke isn't a save. */
function useDebouncedField(value: string, commit: (v: string) => void) {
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
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      const next = e.target.value;
      setDraft(next);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => commit(next), 500);
    },
    onFocus: () => { focused.current = true; },
    onBlur: () => {
      focused.current = false;
      window.clearTimeout(timer.current);
      if (draft !== value) commit(draft);
    },
  };
}

function fit(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight + 2}px`;
}
const autoGrow = (e: React.FormEvent<HTMLTextAreaElement>) => fit(e.currentTarget);

function useImageInput(key: string, images: string[] | undefined, onNoteImages: Props["onNoteImages"]) {
  const add = async (files: File[]) => {
    const added = await imagesFromFiles(files);
    if (added.length) onNoteImages(key, [...(images ?? []), ...added].slice(0, 4));
  };
  const addRef = useRef(add);
  addRef.current = add;
  let unregister: (() => void) | null = null;
  const dropTargetRef = useCallback((element: HTMLTextAreaElement | null) => {
    unregister?.();
    unregister = element ? registerImageDropTarget(element, files => addRef.current(files)) : null;
  }, []);
  useEffect(() => () => unregister?.(), []);
  return {
    dropTargetRef,
    onPaste: (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
      const files = clipboardImages(event.clipboardData);
      if (!files.length) return;
      event.preventDefault();
      event.stopPropagation();
      void add(files);
    },
    onDrop: (event: React.DragEvent<HTMLTextAreaElement>) => {
      const files = imageFiles(event.dataTransfer.files);
      if (!files.length) return;
      event.preventDefault();
      event.stopPropagation();
      void add(files);
    },
    onDragOver: (event: React.DragEvent<HTMLTextAreaElement>) => {
      event.preventDefault();
      event.stopPropagation();
    },
  };
}

export function NoteImages({ images, onChange }: { images: string[] | undefined; onChange: (images: string[]) => void }) {
  if (!images?.length) return null;
  return <div className="note-images">
    {images.map((image, index) => (
      <span className="note-image" key={`${image.slice(0, 40)}-${index}`}>
        <img src={image} alt={`Pasted image ${index + 1}`} />
        <button type="button" aria-label={`Remove pasted image ${index + 1}`}
          onClick={() => onChange(images.filter((_, i) => i !== index))}><Icon name="close" size={11} /></button>
      </span>
    ))}
  </div>;
}

/** A textarea that grows with its content, including content set from outside. */
function GrowingTextarea({ dropTargetRef, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  dropTargetRef?: (element: HTMLTextAreaElement | null) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    fit(ref.current);
    dropTargetRef?.(ref.current);
  }, [props.value, dropTargetRef]);
  return <textarea ref={ref} {...props} onInput={autoGrow} />;
}

function CardHeader({ page, preview, expanded, onToggle, onReveal }: {
  page: number; preview: string; expanded: boolean; onToggle: () => void; onReveal: () => void;
}) {
  return <div className="card-header">
    <button className="card-toggle" aria-expanded={expanded} onClick={onToggle}>
      <span className={expanded ? "card-chevron open" : "card-chevron"}><Icon name="chevronRight" size={12} /></span>
      <span className="mark-page">p. {page}</span>
      <span className="card-preview">{preview}</span>
    </button>
    <button className="card-reveal" onClick={onReveal} aria-label="Show on page" title="Show on page">
      <Icon name="file" size={13} />
    </button>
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

export function NotesPanel({ state, onExport, persisted, onReveal, onNote, onRemove, onDocNote, onAsk,
  onDiscussNote, onAskNote, onNewNote, onStandaloneNote, onRemoveStandaloneNote, onNoteImages,
  onContinueDiscussion, onDeleteDiscussion, onGoToPage }: Props) {
  const docNote = useDebouncedField(state.note, onDocNote);
  const docImages = useImageInput("doc", state.noteImages?.doc, onNoteImages);
  const highlights = state.marks.filter((m) => m.type === "highlight" || (m.type === "freetext" && m.text));
  const other = state.marks.length - highlights.length;
  const discussions = Object.values(state.discussions ?? {}).sort((a, b) => a.createdAt - b.createdAt);
  const standalone = [...(state.standaloneNotes ?? [])].sort((a, b) => a.createdAt - b.createdAt);
  const hasNotes = !!state.marks.length || !!docNote.value.trim() || !!state.bookmarkedPages?.length
    || !!discussions.length || !!standalone.length || !!Object.keys(state.noteImages ?? {}).length;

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

      <GrowingTextarea className="doc-note" placeholder="Notes about this document…" aria-label="Notes about this document"
        rows={3} {...docNote} {...docImages} />
      <NoteImages images={state.noteImages?.doc} onChange={images => onNoteImages("doc", images)} />

      {standalone.length > 0 && <ul className="mark-list">{standalone.map(note => (
        <StandaloneCard key={note.id} note={note} images={state.noteImages?.[note.id]}
          onNote={onStandaloneNote} onRemove={onRemoveStandaloneNote} onDiscuss={onDiscussNote}
          onAsk={onAskNote} onNoteImages={onNoteImages} onGoToPage={onGoToPage} />
      ))}</ul>}

      {highlights.length === 0 && standalone.length === 0 ? (
        <div className="notes-empty">
          <Icon name="highlight" size={22} />
          <p>Select text and click a color to highlight it, or use + to add a note.</p>
        </div>
      ) : highlights.length > 0 && (
        <ul className="mark-list">
          {highlights.map((mark) => (
            <MarkCard key={mark.id} mark={mark} images={state.noteImages?.[mark.id]}
              onReveal={onReveal} onNote={onNote} onRemove={onRemove} onAsk={onAsk}
              onDiscuss={onDiscussNote} onNoteImages={onNoteImages} />
          ))}
        </ul>
      )}
      {other > 0 && <p className="notes-foot">Plus {other} drawing{other === 1 ? "" : "s"} on the pages.</p>}

      {discussions.length > 0 && <>
        <div className="notes-head"><span>Discussions</span></div>
        <ul className="mark-list">
          {discussions.map(discussion => (
            <DiscussionCard key={discussion.id} discussion={discussion} images={state.noteImages?.[discussion.id]}
              onContinue={onContinueDiscussion} onDelete={onDeleteDiscussion} onGoToPage={onGoToPage}
              onDiscuss={onDiscussNote} onAsk={onAskNote} onNoteImages={onNoteImages} />
          ))}
        </ul>
      </>}
    </div>
  );
}

function MarkCard({ mark, images, onReveal, onNote, onRemove, onAsk, onDiscuss, onNoteImages }: {
  mark: Mark;
  images: string[] | undefined;
  onReveal: (id: string) => void;
  onNote: (id: string, note: string) => void;
  onRemove: (id: string) => void;
  onAsk: (mark: Mark) => void;
  onDiscuss: (text: string, page: number) => void;
  onNoteImages: Props["onNoteImages"];
}) {
  const note = useDebouncedField(mark.note, (v) => onNote(mark.id, v.trim()));
  const imageInput = useImageInput(mark.id, images, onNoteImages);
  const [expanded, setExpanded] = useState(false);
  return (
    <li className={`mark-card${expanded ? " expanded" : ""}`} style={{ "--mark": mark.color } as React.CSSProperties}>
      <CardHeader page={mark.page + 1} preview={mark.text || (mark.type === "freetext" ? "Text box" : "Highlight")}
        expanded={expanded} onToggle={() => setExpanded(value => !value)} onReveal={() => onReveal(mark.id)} />
      {expanded && <>
        <GrowingTextarea className="mark-note" placeholder="Add a note…" aria-label="Note" rows={1} {...note} {...imageInput} />
        <NoteImages images={images} onChange={next => onNoteImages(mark.id, next)} />
        <NoteActions onDiscuss={() => onDiscuss(mark.text, mark.page + 1)} onAsk={() => onAsk(mark)}
          onDelete={() => onRemove(mark.id)} labels={{ ask: "Ask AI about this highlight", delete: "Delete highlight" }} />
      </>}
    </li>
  );
}

function StandaloneCard({ note, images, onNote, onRemove, onDiscuss, onAsk, onNoteImages, onGoToPage }: {
  note: StandaloneNote;
  images: string[] | undefined;
  onNote: (id: string, text: string) => void;
  onRemove: (id: string) => void;
  onDiscuss: (text: string, page: number) => void;
  onAsk: (text: string, page: number) => void;
  onNoteImages: Props["onNoteImages"];
  onGoToPage: (page: number) => void;
}) {
  const text = useDebouncedField(note.text, (value) => onNote(note.id, value.trim()));
  const imageInput = useImageInput(note.id, images, onNoteImages);
  const [expanded, setExpanded] = useState(false);
  return (
    <li className={`mark-card standalone-note${expanded ? " expanded" : ""}`}>
      <CardHeader page={note.page} preview={text.value || "Note"} expanded={expanded}
        onToggle={() => setExpanded(value => !value)} onReveal={() => onGoToPage(note.page)} />
      {expanded && <>
        <GrowingTextarea className="mark-note" placeholder="Write a note…" aria-label="Note" rows={2} {...text} {...imageInput} />
        <NoteImages images={images} onChange={next => onNoteImages(note.id, next)} />
        <NoteActions onDiscuss={() => onDiscuss(text.value, note.page)} onAsk={() => onAsk(text.value, note.page)}
          onDelete={() => onRemove(note.id)} labels={{ ask: "Ask AI about this note", delete: "Delete note" }} />
      </>}
    </li>
  );
}

function DiscussionCard({ discussion, images, onContinue, onDelete, onGoToPage, onDiscuss, onAsk, onNoteImages }: {
  discussion: SavedDiscussion;
  images: string[] | undefined;
  onContinue: (discussion: SavedDiscussion) => void;
  onDelete: (id: string) => void;
  onGoToPage: (page: number) => void;
  onDiscuss: (text: string, page: number) => void;
  onAsk: (text: string, page: number) => void;
  onNoteImages: Props["onNoteImages"];
}) {
  const text = discussionPreview(discussion);
  const [expanded, setExpanded] = useState(false);
  return (
    <li className={`mark-card discussion-card${expanded ? " expanded" : ""}`} style={{ "--mark": "var(--accent)" } as React.CSSProperties}>
      <CardHeader page={discussion.passage.page} preview={text} expanded={expanded}
        onToggle={() => setExpanded(value => !value)} onReveal={() => onGoToPage(discussion.passage.page)} />
      {expanded && <>
        <NoteImages images={images} onChange={next => onNoteImages(discussion.id, next)} />
        <NoteActions onDiscuss={() => onDiscuss(text, discussion.passage.page)}
          onAsk={() => onAsk(text, discussion.passage.page)}
          onDelete={() => onDelete(discussion.id)}
          labels={{ ask: "Ask AI about this discussion", delete: "Delete discussion" }} />
        <button className="link small" aria-label="Continue discussion" onClick={() => onContinue(discussion)}>Continue discussion</button>
      </>}
    </li>
  );
}
