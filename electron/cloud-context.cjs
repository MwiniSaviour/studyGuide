const { selectPassages } = require("./local-runtime.cjs");

const CLOUD_PASSAGE_CHARS = 60_000;

/**
 * Cloud models get the selected passage when one exists, or the most relevant
 * pages from a long document. A whole document is never rejected just because
 * studyGuide capped its extracted text.
 */
function cloudDocument(document, messages, maxChars = CLOUD_PASSAGE_CHARS) {
  const passage = messages.at(-1)?.context;
  if (passage) {
    return { ...document, text: `[Page ${passage.page}]\n${passage.text}`, truncated: true };
  }
  if (!document.truncated) return document;
  const question = String(messages.at(-1)?.content ?? "");
  const passages = selectPassages(document.text, question, maxChars);
  if (!passages.length) return document;
  return {
    ...document,
    text: passages.map(item => `[Page ${item.page}]\n${item.text}`).join("\n\n"),
    truncated: true,
  };
}

module.exports = { cloudDocument };