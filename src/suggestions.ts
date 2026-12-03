const STOPWORDS = new Set(["the", "and", "for", "with", "that", "this", "from", "into", "about", "when", "where", "which", "would", "could", "should", "have", "has", "are", "was", "were", "its", "their", "press", "studyguide", "document", "page", "text", "try", "use", "read", "make"]);

function topics(text: string): string[] {
  const lines = text.split(/\r?\n/).map(line => line.trim())
    .filter(line => line && !/^\[Page \d+\]$/.test(line) && line.length <= 60 && !/[.!?]$/.test(line));
  const headings = lines.filter(line => /^[A-Z]/.test(line) && line.split(/\s+/).length <= 8);
  const words = (text.toLowerCase().match(/\b[a-z][a-z'-]{4,}\b/g) ?? [])
    .filter(word => !STOPWORDS.has(word));
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  const frequent = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([word]) => word);
  const found = [...new Set(headings)];
  for (const word of frequent) {
    if (found.length >= 3) break;
    if (!found.some(heading => heading.toLowerCase().includes(word))) found.push(word);
  }
  return found.slice(0, 3);
}

export function suggestionsFor(text: string, context: { page: number; text: string } | null): string[] {
  if (context) return ["Explain this passage in plain words", "Define the key term in this passage", "Give an example from this passage"];
  const found = topics(text).slice(0, 3);
  const verbs = ["Explain", "Define", "Give an example of"];
  return found.map((topic, index) => `${verbs[index] ?? verbs[0]} "${topic}"`);
}
