import { useState } from "react";
import { Icon } from "./icons";
import type { RecentFile } from "./recent";
import type { CourseTreeNode, StudyCourse, StudyDocument } from "./study";
import { addFolder, deleteFolder, fileDocumentIds, folderPaths, moveFile, renameFolder } from "./courseTree";

interface Props {
  course: StudyCourse;
  recent: RecentFile[];
  onOpenDocument: (document: StudyDocument) => void;
  onRemoveDocument: (id: string) => void;
  onAddRecent: (file: RecentFile) => void;
  onUpdate: (update: (course: StudyCourse) => StudyCourse) => void;
}

const treeOf = (course: StudyCourse) => course.folder?.tree ?? [];

function NewFolder({ onAdd }: { onAdd: (name: string) => void }) {
  const [name, setName] = useState("");
  return <form className="library-new-folder" onSubmit={event => { event.preventDefault(); onAdd(name); setName(""); }}>
    <input aria-label="Folder name" autoFocus maxLength={80} placeholder="Folder name" value={name} onChange={event => setName(event.target.value)} />
    <button className="library-icon-button" type="submit" title="Create folder" aria-label="Create folder"><Icon name="check" size={14} /></button>
  </form>;
}

export function CourseOrganizer({ course, recent, onOpenDocument, onRemoveDocument, onAddRecent, onUpdate }: Props) {
  const tree = treeOf(course);
  const paths = folderPaths(tree);
  const grouped = fileDocumentIds(tree);
  const [addingTo, setAddingTo] = useState<string | null | undefined>(undefined);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [open, setOpen] = useState<Set<string>>(() => new Set(folderPaths(tree).map(folder => folder.id)));
  const documents = new Map(course.documents.map(document => [document.id, document]));

  const updateTree = (next: CourseTreeNode[]) => onUpdate(current => ({ ...current, folder: { name: current.folder?.name ?? current.name, tree: next } }));
  const toggle = (id: string) => setOpen(current => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const renderFolder = (node: Extract<CourseTreeNode, { kind: "folder" }>, depth: number) => {
    const isOpen = open.has(node.id);
    return <div key={node.id}>
      <div className="library-folder-row" style={{ paddingLeft: 8 + depth * 14 }}
        onDragOver={event => event.preventDefault()}
        onDrop={event => {
          event.preventDefault();
          const id = event.dataTransfer.getData("text/course-document");
          if (id) updateTree(moveFile(tree, id, node.id));
        }}>
        <button className="library-folder-name" aria-expanded={isOpen} onClick={() => toggle(node.id)}>
          <Icon name={isOpen ? "chevronDown" : "chevronRight"} size={12} />
          <Icon name="folder" size={14} />
          <span title={node.path}>{renaming === node.id ? draftName : node.name}</span>
        </button>
        {renaming === node.id ? (
          <form className="library-new-folder" onSubmit={event => {
            event.preventDefault();
            updateTree(renameFolder(tree, node.id, draftName));
            setRenaming(null);
          }}>
            <input aria-label="Folder name" autoFocus maxLength={80} value={draftName} onChange={event => setDraftName(event.target.value)} />
            <button className="library-icon-button" type="submit" title="Save folder name" aria-label="Save folder name"><Icon name="check" size={14} /></button>
          </form>
        ) : (
          <span className="library-folder-actions">
            <button className="library-icon-button" title="New subfolder" aria-label={`New subfolder in ${node.name}`}
              onClick={() => setAddingTo(node.id)}><Icon name="plus" size={13} /></button>
            <button className="library-icon-button" title="Rename folder" aria-label={`Rename ${node.name}`}
              onClick={() => { setRenaming(node.id); setDraftName(node.name); }}><Icon name="edit" size={13} /></button>
            <button className="library-icon-button danger" title="Delete folder" aria-label={`Delete ${node.name}`}
              onClick={() => updateTree(deleteFolder(tree, node.id))}><Icon name="close" size={13} /></button>
          </span>
        )}
      </div>
      {addingTo === node.id && <div style={{ paddingLeft: 22 + depth * 14 }}>
        <NewFolder onAdd={name => { updateTree(addFolder(tree, node.id, name)); setAddingTo(null); }} />
      </div>}
      {isOpen && node.children.map(child => child.kind === "folder" ? renderFolder(child, depth + 1) : renderFile(child.documentId, child.name, child.path, depth + 1))}
    </div>;
  };

  const renderFile = (id: string, name: string, path: string, depth: number) => (
    <div className="library-document-item library-tree-file" key={`${id}-${path}`} draggable
      onDragStart={event => event.dataTransfer.setData("text/course-document", id)}
      style={{ paddingLeft: 8 + depth * 14 }}>
      <button className="library-document-row" title={path} onClick={() => {
        const document = documents.get(id);
        if (document) onOpenDocument(document);
      }}>
        <Icon name="file" size={14} />
        <span title={name}>{name}</span>
        <select aria-label={`Move ${name} into a folder`} value="" onClick={event => event.stopPropagation()}
          onChange={event => { if (event.target.value) updateTree(moveFile(tree, id, event.target.value)); }}>
          <option value="">Move…</option>
          {paths.map(folder => <option key={folder.id} value={folder.id}>{folder.path}</option>)}
        </select>
      </button>
      <button className="library-icon-button" title={`Remove ${name}`} aria-label={`Remove ${name}`}
        onClick={() => onRemoveDocument(id)}><Icon name="close" size={13} /></button>
    </div>
  );

  const availableRecent = recent.filter(file => !course.documents.some(document => document.id === file.id));
  return <div className="library-organizer">
    <div className="library-organizer-head">
      <button className="library-import-url" onClick={() => setAddingTo(null)}><Icon name="folder" size={14} /> New folder</button>
      {availableRecent.length > 0 && <select aria-label={`Add a recent document to ${course.name}`} value="" onChange={event => {
        const file = availableRecent.find(item => item.id === event.target.value);
        if (file) onAddRecent(file);
      }}>
        <option value="">Add from Recent…</option>
        {availableRecent.map(file => <option key={file.id} value={file.id}>{file.name}</option>)}
      </select>}
    </div>
    {addingTo === null && <NewFolder onAdd={name => { updateTree(addFolder(tree, null, name)); setAddingTo(undefined); }} />}
    {tree.map(node => node.kind === "folder" ? renderFolder(node, 0) : renderFile(node.documentId, node.name, node.path, 0))}
    {course.documents.filter(document => !grouped.has(document.id)).map(document => renderFile(document.id, document.name, document.name, 0))}
    {!course.documents.length && !tree.length && <p className="library-course-empty">Import a file or folder to start studying.</p>}
  </div>;
}
