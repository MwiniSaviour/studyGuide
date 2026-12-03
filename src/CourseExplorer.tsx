import { useState } from "react";
import { Icon } from "./icons";
import type { CourseTreeNode, StudyDocument } from "./study";
import type { FolderNode, FolderSelection } from "./folderImport";

function folderIds(nodes: readonly (FolderNode | CourseTreeNode)[]): string[] {
  return nodes.flatMap(node => node.kind === "folder" ? [node.id, ...folderIds(node.children)] : []);
}

function FolderRow({ node, depth, open, onToggle, children }: {
  node: { id: string; name: string }; depth: number; open: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  return <>
    <button className="explorer-row explorer-folder" style={{ paddingLeft: 8 + depth * 14 }} aria-expanded={open} onClick={onToggle}>
      <Icon name={open ? "chevronDown" : "chevronRight"} size={12} />
      <Icon name="folder" size={14} />
      <span title={node.name}>{node.name}</span>
    </button>
    {open && children}
  </>;
}

export function FolderReview({ selection, selected, onToggle, skipped }: {
  selection: FolderSelection;
  selected: Set<string>;
  onToggle: (id: string) => void;
  skipped: string[];
}) {
  const [open, setOpen] = useState<Set<string>>(new Set(folderIds(selection.tree)));
  const toggle = (id: string) => setOpen(current => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const render = (nodes: FolderNode[], depth: number): React.ReactNode => nodes.map(node => node.kind === "folder" ? (
    <FolderRow key={node.id} node={node} depth={depth} open={open.has(node.id)} onToggle={() => toggle(node.id)}>
      {render(node.children, depth + 1)}
    </FolderRow>
  ) : (
    <label className="explorer-row explorer-file" key={node.id} style={{ paddingLeft: 8 + depth * 14 }}>
      <input type="checkbox" checked={selected.has(node.id)} onChange={() => onToggle(node.id)} />
      <Icon name="file" size={13} />
      <span title={node.name}>{node.name}</span>
    </label>
  ));
  return <div className="course-explorer">
    <div className="explorer-caption">{selection.name}</div>
    {render(selection.tree, 0)}
    {skipped.length > 0 && <p className="explorer-note">{skipped.length} file{skipped.length === 1 ? "" : "s"} skipped (PDFs only).</p>}
  </div>;
}

export function CourseTree({ nodes, documents, onOpenDocument }: {
  nodes: CourseTreeNode[];
  documents: Map<string, StudyDocument>;
  onOpenDocument: (document: StudyDocument) => void;
}) {
  const [open, setOpen] = useState<Set<string>>(new Set(folderIds(nodes)));
  const toggle = (id: string) => setOpen(current => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const render = (items: CourseTreeNode[], depth: number): React.ReactNode => items.map(node => node.kind === "folder" ? (
    <FolderRow key={node.id} node={node} depth={depth} open={open.has(node.id)} onToggle={() => toggle(node.id)}>
      {render(node.children, depth + 1)}
    </FolderRow>
  ) : (() => {
    const document = documents.get(node.documentId) ?? { id: node.documentId, name: node.name };
    return <button className="explorer-row explorer-file" key={node.id} style={{ paddingLeft: 8 + depth * 14 }}
      title={node.path} onClick={() => onOpenDocument(document)}>
      <Icon name="file" size={13} />
      <span>{node.name}</span>
    </button>;
  })());
  return <div className="course-explorer">{render(nodes, 0)}</div>;
}
