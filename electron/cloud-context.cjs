const { selectPassages } = require("./local-runtime.cjs");

const CLOUD_PASSAGE_CHARS = 60_000;
const HIGHLIGHT_CHARS = 12_000;

/**
 * Cloud models get the selected passage when one exists, or the most relevant
 * pages from a long document. A whole document is never rejected just because
 * studyGuide capped its extracted text.
 */
function cloudDocument(document, messages, maxChars = CLOUD_PASSAGE_CHARS) {
  const passage = messages.at(-1)?.context;
  if (passage) {
    const text = String(passage.text ?? "").slice(0, HIGHLIGHT_CHARS);
    return { ...document, text: `[Page ${passage.page}]\n${text}`, truncated: true, passageIncluded: true };
  }
  const question = String(messages.at(-1)?.content ?? "");
  const passages = selectPassages(document.text, question, maxChars);
  if (!passages.length) {
    if (String(document.text ?? "").length <= maxChars) return document;
    return { ...document, text: String(document.text).slice(0, maxChars), truncated: true };
  }
  return {
    ...document,
    text: passages.map(item => `[Page ${item.page}]\n${item.text}`).join("\n\n"),
    truncated: true,
  };
}

module.exports = { cloudDocument, CLOUD_PASSAGE_CHARS, HIGHLIGHT_CHARS };
