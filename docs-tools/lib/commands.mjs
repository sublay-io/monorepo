// Install commands on a page, wherever they are written.

const COMMAND =
  /\b(?:npm (?:i|install|add)|(?:pnpm|yarn|bun) (?:add|install|i)|expo install)\b[^\n`;|&#]*/g;

/**
 * The commands as `{ start, text }`. One split over lines with backslashes is
 * one command; its text keeps the length, so positions in it stay right.
 * `codeOnly` leaves out commands written as plain prose, which have no clear end.
 */
export function installCommandsIn(page, { codeOnly = false } = {}) {
  const text = joinLines(page.body);
  const ranges = codeOnly
    ? [...page.fences, ...inlineCode(page)].map(({ start, end }) => ({ start, end }))
    : [{ start: 0, end: text.length }];
  return ranges.flatMap(({ start, end }) =>
    [...text.slice(start, end).matchAll(COMMAND)].map((m) => ({ start: start + m.index, text: m[0] })),
  );
}

/** Lines ending in a backslash joined with the next one, at the same length. */
export function joinLines(text) {
  return text.replace(/\\\n/g, "  ");
}

function inlineCode(page) {
  return [...page.noFences.matchAll(/(`+)(?!`)[^\n]*?[^`]\1(?!`)/g)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
  }));
}
