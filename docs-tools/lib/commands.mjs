// Install commands on a page, wherever they are written.

// Between the manager and the verb: `--filter web`, `-w`, `workspace web`, `global`.
const OPTIONS = String.raw`(?:[ \t]+(?:global|workspace[ \t]+[^\s\`;|&#]+|-[^\s\`;|&#]+(?:[ \t]+(?!(?:i|install|add)\b)[^\s\`;|&#-][^\s\`;|&#]*)?))*`;
const COMMAND = new RegExp(String.raw`\b(?:(?:npm|pnpm|yarn|bun)${OPTIONS}[ \t]+(?:i|install|add)|expo[ \t]+install)\b[^\n\`;|&#]*`, "g");
// In a sentence only options and scoped packages surely belong to the command:
// "Run npm install first, then import from @sublay/node".
const IN_PROSE = /^(?:.*?[ \t])??(?:i|install|add)\b(?:[ \t]+[@-][\w@/.^~=-]*)*/;

/**
 * The commands as `{ start, text }`. One split over lines with backslashes is
 * one command; its text keeps the length, so positions in it stay right.
 * `codeOnly` leaves out commands written as plain prose.
 */
export function installCommandsIn(page, { codeOnly = false } = {}) {
  const text = joinLines(page.body);
  const inline = inlineCode(page);
  return [...text.matchAll(COMMAND)].flatMap((m) => {
    const within = (c) => c.start <= m.index && m.index < c.end;
    const inFence = page.fences.some(within);
    if (codeOnly && !inFence && !inline.some(within)) return [];
    // A comment in a code block is a sentence too. Outside one, `*` and `#` are Markdown.
    const line = text.slice(text.lastIndexOf("\n", m.index) + 1, m.index);
    const sentence = inFence ? /(^|\s)(#|\/\/|\/?\*)/.test(line) : !inline.some(within);
    return [{ start: m.index, text: sentence ? IN_PROSE.exec(m[0])[0] : m[0] }];
  });
}

/** Lines ending in a backslash joined with the next one, at the same length. */
export function joinLines(text) {
  return text.replace(/\\[ \t]*\n/g, (m) => " ".repeat(m.length));
}

function inlineCode(page) {
  return [...page.noFences.matchAll(/(`+)(?!`)[^\n]*?[^`]\1(?!`)/g)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
  }));
}
