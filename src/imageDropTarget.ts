type ImageDropHandler = (files: File[]) => void | Promise<void>;

const handlers = new WeakMap<HTMLElement, ImageDropHandler>();

export function isImageFile(file: File) {
  return file.type.startsWith("image/");
}

export function imageFiles(list: FileList | null | undefined): File[] {
  return Array.from(list ?? []).filter(isImageFile);
}

export function registerImageDropTarget(element: HTMLElement | null, handler: ImageDropHandler) {
  if (!element) return () => {};
  element.dataset.imageDrop = "true";
  handlers.set(element, handler);
  return () => {
    handlers.delete(element);
    delete element.dataset.imageDrop;
  };
}

export function focusedImageDropHandler(): ImageDropHandler | null {
  const element = document.activeElement;
  if (!(element instanceof HTMLElement) || element.dataset.imageDrop !== "true") return null;
  return handlers.get(element) ?? null;
}
