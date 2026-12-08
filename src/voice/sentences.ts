const SENTENCE_END = /(?<=[.!?…])\s+|(?<=[。！？؟۔।])\s*/;

const OPEN_TAGS = ["<think>", "<thinking>", "<reasoning>"] as const;
const CLOSE_TAGS = ["</think>", "</thinking>", "</reasoning>"] as const;
const HOLD = Math.max(...[...OPEN_TAGS, ...CLOSE_TAGS].map(tag => tag.length)) - 1;

const UNSPEAKABLE =
  /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}\u{FE00}-\u{FE0F}\u{200D}\u{2122}\u{2139}\u{2049}\u{203C}]+/gu;

const CURRENCY = /(?<!\$)\$(\d[\d,]*(?:\.\d+)?)/g;
const DISPLAY_MATH = /\$\$([\s\S]*?)\$\$/g;
const BRACKET_MATH = /\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)/g;
const INLINE_MATH = /\$([\s\S]*?)\$/g;

const LATEX_WORDS: Record<string, string> = {
  times: " times ",
  cdot: " times ",
  div: " divided by ",
  pm: " plus or minus ",
  mp: " minus or plus ",
  approx: " approximately ",
  neq: " not equal to ",
  leq: " less than or equal to ",
  geq: " greater than or equal to ",
  le: " less than or equal to ",
  ge: " greater than or equal to ",
  infty: " infinity ",
  pi: " pi ",
  alpha: " alpha ",
  beta: " beta ",
  gamma: " gamma ",
  delta: " delta ",
  theta: " theta ",
  lambda: " lambda ",
  sigma: " sigma ",
  sum: " sum of ",
  int: " integral of ",
};

const SYMBOL_WORDS: Record<string, string> = {
  "&": " and ",
  "#": " number ",
  "@": " at ",
  "=": " equals ",
  "<": " less than ",
  ">": " greater than ",
  "|": " bar ",
  "^": " caret ",
  "~": " tilde ",
  "{": " left brace ",
  "}": " right brace ",
  "\\": " backslash ",
};

const SYMBOLS = /[&#@=<>|~^{}\\]/g;

interface TagMatch {
  index: number;
  tag: string;
}

function firstOf(text: string, tags: readonly string[]): TagMatch | null {
  let best = -1;
  let found = "";
  for (const tag of tags) {
    const index = text.indexOf(tag);
    if (index >= 0 && (best < 0 || index < best)) {
      best = index;
      found = tag;
    }
  }
  return best < 0 ? null : { index: best, tag: found };
}

class ReasoningFilter {
  private buffer = "";
  private inside = false;

  feed(chunk: string): string {
    this.buffer += chunk;
    const out: string[] = [];

    for (;;) {
      if (this.inside) {
        const close = firstOf(this.buffer, CLOSE_TAGS);
        if (!close) break;
        this.buffer = this.buffer.slice(close.index + close.tag.length);
        this.inside = false;
        continue;
      }
      const open = firstOf(this.buffer, OPEN_TAGS);
      if (!open) break;
      out.push(this.buffer.slice(0, open.index));
      this.buffer = this.buffer.slice(open.index + open.tag.length);
      this.inside = true;
    }

    if (this.buffer.length > HOLD) {
      if (this.inside) this.buffer = this.buffer.slice(-HOLD);
      else {
        out.push(this.buffer.slice(0, -HOLD));
        this.buffer = this.buffer.slice(-HOLD);
      }
    }
    return out.join("");
  }

  flush(): string {
    const tail = this.inside ? "" : this.buffer;
    this.buffer = "";
    this.inside = false;
    return tail;
  }
}

function exponent(value: string): string {
  const clean = value.trim();
  if (clean === "2") return " squared";
  if (clean === "3") return " cubed";
  return ` to the power of ${clean}`;
}

function speakMath(body: string): string {
  return body
    .trim()
    .replace(/\\(?:left|right|displaystyle|textstyle|boldsymbol)\b/g, "")
    .replace(/\\(?:d|t)?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, numerator: string, denominator: string) =>
      `${numerator.trim()} over ${denominator.trim()}`,
    )
    .replace(/\\sqrt\s*\{([^{}]*)\}/g, (_, value: string) => `square root of ${value.trim()}`)
    .replace(/\\(?:text|operatorname|mathrm|mathbf|mathit)\s*\{([^{}]*)\}/g, (_, value: string) => value)
    .replace(/\\\w+/g, command => LATEX_WORDS[command.slice(1)] ?? command.slice(1))
    .replace(/\^\{([^{}]*)\}|\^(\w)/g, (_, braced: string, bare: string) => exponent(braced ?? bare ?? ""))
    .replace(/_\{([^{}]*)\}|_(\w)/g, (_, braced: string, bare: string) =>
      ` subscript ${(braced ?? bare ?? "").trim()}`,
    )
    .replace(/[{}]/g, " ")
    .trim();
}

export function normalizeSpeechText(text: string): string {
  if (!text) return "";
  return text
    .replace(CURRENCY, (_, amount: string) => `${amount} dollars`)
    .replace(DISPLAY_MATH, (_, body: string) => ` ${speakMath(body)} `)
    .replace(BRACKET_MATH, (_, display: string, inline: string) => ` ${speakMath(display || inline)} `)
    .replace(INLINE_MATH, (_, body: string) => ` ${speakMath(body)} `)
    .replace(/\$/g, "");
}

export function speakableText(text: string): string {
  if (!text) return "";
  return normalizeSpeechText(text)
    .replace(SYMBOLS, character => SYMBOL_WORDS[character])
    .replace(UNSPEAKABLE, " ")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function takeSentences(buffer: string): { sentences: string[]; remainder: string } {
  const sentences: string[] = [];
  let rest = buffer;

  const add = (piece: string) => {
    const spoken = speakableText(piece);
    if (spoken) sentences.push(spoken);
  };

  for (;;) {
    const match = SENTENCE_END.exec(rest);
    if (!match) break;
    const end = match.index + match[0].length;
    const piece = rest.slice(0, end).trim();
    if (piece) add(piece);
    rest = rest.slice(end);
  }

  if (rest.length > 320) {
    const cut = rest.lastIndexOf(" ", 319);
    if (cut > 0) {
      add(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trimStart();
    }
  }
  return { sentences, remainder: rest };
}

export class SentenceSplitter {
  private readonly reasoning = new ReasoningFilter();
  private pending = "";

  feed(chunk: string): string[] {
    const visible = this.reasoning.feed(chunk);
    if (!visible) return [];
    this.pending += visible;
    const { sentences, remainder } = takeSentences(this.pending);
    this.pending = remainder;
    return sentences;
  }

  flush(): string[] {
    this.pending += this.reasoning.flush();
    const { sentences, remainder } = takeSentences(this.pending);
    this.pending = "";
    const tail = remainder.trim();
    if (tail) {
      const spoken = speakableText(tail);
      if (spoken) sentences.push(spoken);
    }
    return sentences;
  }
}
