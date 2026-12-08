import { normalizeSpeechText, speakableText } from "./sentences";

export const MAX_SPEECH_CHARS = 4000;

const THINK_BLOCK = /<(think|thinking|reasoning)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const UNCLOSED_THINK = /<(?:think|thinking|reasoning)\b[^>]*>[\s\S]*$/gi;

export function speechText(text: string): string {
  if (!text) return "";
  const plain = normalizeSpeechText(text.replace(THINK_BLOCK, "").replace(UNCLOSED_THINK, ""))
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^[ \t]*#{1,6}[ \t]*/gm, "")
    .replace(/^[ \t]*>[ \t]*/gm, "")
    .replace(/^[ \t]*[-+*][ \t]+/gm, "")
    .replace(/^[ \t]*\d+[.)][ \t]+/gm, "")
    .replace(/^[ \t]*[-*_]{3,}[ \t]*$/gm, " ")
    .replace(/~~([^~\n]+)~~/g, "$1")
    .replace(/~([^~\n]+)~/g, "$1")
    .replace(/[*_]/g, "")
    .replace(/\s+/g, " ");
  return speakableText(plain).slice(0, MAX_SPEECH_CHARS);
}

export const cleanSpeechText = speechText;
