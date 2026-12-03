import { tx } from "./recent";

const SOUNDS = "sounds";
const MAX_SONG_BYTES = 10 * 1024 * 1024;
const AUDIO_EXTENSIONS = /\.(mp3|wav|ogg|oga|m4a|aac|flac|webm)$/i;

export interface SavedSong {
  id: string;
  name: string;
  size: number;
  blob: Blob;
}

export const BUILT_IN_SOUNDS = [
  { id: "chime", name: "Chime" },
  { id: "bell", name: "Bell" },
  { id: "beep", name: "Beep" },
  { id: "triple", name: "Triple beep" },
  { id: "none", name: "No sound" },
] as const;

let audioContext: AudioContext | null = null;

function context(): AudioContext | null {
  try {
    if (!audioContext) audioContext = new AudioContext();
    if (audioContext.state === "suspended") void audioContext.resume().catch(() => {});
    return audioContext;
  } catch {
    return null;
  }
}

/** Called from a click so browsers allow the alert to play later. */
export function primeAudio() {
  context();
}

function tone(ctx: AudioContext, at: number, frequency: number, duration: number, volume: number, type: OscillatorType) {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, at);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start(at);
  oscillator.stop(at + duration + 0.02);
}

export function playBuiltIn(id: string, volume: number) {
  const ctx = context();
  if (!ctx || id === "none") return;
  const level = Math.min(1, Math.max(0, volume)) * 0.22;
  if (level === 0) return;
  const now = ctx.currentTime + 0.01;
  if (id === "bell") {
    tone(ctx, now, 880, 1.1, level, "sine");
    tone(ctx, now + 0.02, 1320, 0.9, level * 0.5, "sine");
  } else if (id === "beep") {
    tone(ctx, now, 660, 0.25, level, "square");
  } else if (id === "triple") {
    tone(ctx, now, 740, 0.14, level, "triangle");
    tone(ctx, now + 0.22, 740, 0.14, level, "triangle");
    tone(ctx, now + 0.44, 740, 0.28, level, "triangle");
  } else {
    tone(ctx, now, 523.25, 0.35, level, "sine");
    tone(ctx, now + 0.16, 659.25, 0.35, level, "sine");
    tone(ctx, now + 0.32, 783.99, 0.55, level, "sine");
  }
}

export async function listSongs(): Promise<SavedSong[]> {
  try {
    const songs = await tx<SavedSong[]>("readonly", store => store.getAll(), SOUNDS);
    return songs.filter(song => song && typeof song.id === "string" && typeof song.name === "string" && song.blob instanceof Blob)
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export async function addSong(file: File): Promise<SavedSong> {
  if (!(file.type.startsWith("audio/") || AUDIO_EXTENSIONS.test(file.name))) {
    throw new Error("Choose an audio file such as MP3, WAV, OGG, or M4A.");
  }
  if (file.size > MAX_SONG_BYTES) throw new Error("Songs must be smaller than 10 MB.");
  const song: SavedSong = { id: crypto.randomUUID(), name: file.name.slice(0, 80), size: file.size, blob: file };
  await tx("readwrite", store => store.put(song), SOUNDS);
  return song;
}

export async function removeSong(id: string) {
  await tx("readwrite", store => store.delete(id), SOUNDS);
}

export async function playSong(id: string, volume: number): Promise<boolean> {
  const song = (await listSongs()).find(item => item.id === id);
  if (!song) return false;
  const url = URL.createObjectURL(song.blob);
  const audio = new Audio(url);
  audio.volume = Math.min(1, Math.max(0, volume));
  await new Promise<void>(resolve => {
    const done = () => { URL.revokeObjectURL(url); resolve(); };
    audio.onended = done;
    audio.onerror = done;
    audio.play().catch(done);
  });
  return true;
}

export async function playAlert(soundId: string, volume: number) {
  if (soundId === "none") return;
  if (BUILT_IN_SOUNDS.some(sound => sound.id === soundId && sound.id !== "none")) {
    playBuiltIn(soundId, volume);
    return;
  }
  try {
    if (!await playSong(soundId, volume)) playBuiltIn("chime", volume);
  } catch {
    playBuiltIn("chime", volume);
  }
}
