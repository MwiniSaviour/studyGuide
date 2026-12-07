export interface VisionSuggestion {
  name: string;
  size: string;
  reason: string;
}

/** Picks a compact but capable local vision model for the current device. */
export function suggestedVisionModel(): VisionSuggestion {
  const device = typeof navigator === "undefined" ? null : navigator;
  const memory = (device as unknown as { deviceMemory?: number } | null)?.deviceMemory;
  const cores = device?.hardwareConcurrency ?? 4;
  const gb = typeof memory === "number" && memory > 0 ? memory : cores >= 8 ? 8 : cores >= 4 ? 4 : 2;
  if (gb < 4) {
    return { name: "SmolVLM2 500M", size: "~0.5 GB", reason: "fits low-memory devices" };
  }
  if (gb < 8) {
    return { name: "Qwen3-VL 2B", size: "~1.5 GB", reason: "the best balance of detail and memory here" };
  }
  return { name: "Qwen3-VL 4B", size: "~2.5 GB", reason: "the sharpest option this device can comfortably run" };
}

export function visionUnavailableMessage() {
  const model = suggestedVisionModel();
  return `No local vision model is available. For this device, download ${model.name} (${model.size}) in Ask AI settings — ${model.reason}. The answer uses the page text and won't claim to see the image.`;
}

export function visionFailedMessage() {
  const model = suggestedVisionModel();
  return `The local vision model couldn't describe the selected area. Try ${model.name} (${model.size}) in Ask AI settings; the answer uses the page text.`;
}

export function visionPromptNote() {
  const model = suggestedVisionModel();
  return `[What the selected image region shows]\nThe selected image region could not be visually interpreted because no vision-capable model is available. The recommended model for this device is ${model.name} (${model.size}). Use the page text below, and do not claim to have seen the image.`;
}
