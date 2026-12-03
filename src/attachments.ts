export interface AttachmentReference {
  name: string;
  size: number;
  type: string;
}

export function attachmentReference(file: { name: string; size: number; type: string }): AttachmentReference {
  return { name: file.name.slice(0, 200), size: file.size, type: file.type.slice(0, 100) };
}

export function referencesFor(question: string, references: AttachmentReference[]): string {
  const text = question.toLowerCase();
  const askedAboutFile = /attach|file|upload|this image|this chart|this document/.test(text);
  const wanted = references.filter(reference => askedAboutFile || text.includes(reference.name.toLowerCase()));
  if (!wanted.length) return "";
  return wanted.map(reference => `[Attachment: ${reference.name}, ${reference.size} bytes, ${reference.type}]`).join("\n");
}
