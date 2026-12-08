export const MAX_NOTE_IMAGE_BYTES = 8_000_000;
export const MAX_NOTE_IMAGES = 4;

export function fileToDataUrl(file: Blob): Promise<string | null> {
  if (!file.type.startsWith("image/") || file.size > MAX_NOTE_IMAGE_BYTES) return Promise.resolve(null);
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

export async function imagesFromFiles(files: ArrayLike<File> | null | undefined): Promise<string[]> {
  if (!files) return [];
  const images: string[] = [];
  for (const file of Array.from(files)) {
    if (images.length >= MAX_NOTE_IMAGES) break;
    const dataUrl = await fileToDataUrl(file);
    if (dataUrl) images.push(dataUrl);
  }
  return images;
}

export function clipboardImages(clipboardData: DataTransfer | null): File[] {
  return Array.from(clipboardData?.items ?? [])
    .filter(item => item.kind === "file" && item.type.startsWith("image/"))
    .map(item => item.getAsFile())
    .filter((file): file is File => !!file);
}

export function droppedImages(dataTransfer: DataTransfer | null): File[] {
  return Array.from(dataTransfer?.files ?? []).filter(file => file.type.startsWith("image/"));
}
