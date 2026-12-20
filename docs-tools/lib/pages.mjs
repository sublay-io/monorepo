// Reads a docs page into the parts the rules look at.

/** The kinds of page STYLE.md has templates for, by path. */
export function pageType(path, front) {
  if (path.startsWith("v8/api-reference/") && front.api) return "endpoint";
  if (/^v8\/hooks\/.*\/use-[^/]+$/.test(path)) return "hook";
  if (/^v8\/(node|js)-sdk\/(?!overview$)/.test(path)) return "module";
  if (/^v8\/components\/components\/[^/]+\//.test(path)) return "component";
  if (path.startsWith("v8/data-models/")) return "data-model";
  return "guide";
}

/** `path` is the page's address without the leading slash: `v8/quick-start`. */
export function parsePage(path, text) {
  const { front, length } = frontmatter(text);
  // Same length as the text, so an offset means the same place in every view.
  const body = text.slice(0, length).replace(/[^\n]/g, " ") + text.slice(length);
  const fences = findFences(body);
  const noFences = blank(body, fences);
  const noCode = noFences.replace(/(`+)(?!`)[^\n]*?[^`]\1(?!`)/g, (m) => " ".repeat(m.length));
  const lineAt = (offset) => text.slice(0, offset).split("\n").length;

  const headings = [...noFences.matchAll(/^(#{1,6})[ \t]+(.+?)[ \t]*$/gm)].map((m) => ({
    level: m[1].length,
    text: m[2],
    start: m.index,
    line: lineAt(m.index),
  }));
  const sections = headings
    .filter((h) => h.level === 2)
    .map((h, i, all) => ({ ...h, end: all[i + 1]?.start ?? body.length }));

  return {
    path,
    front,
    type: pageType(path, front),
    body,
    noFences,
    noCode,
    headings,
    sections,
    fences: fences.map((f) => ({ ...f, line: lineAt(f.start) })),
    fields: findFields(noFences, lineAt),
    lineAt,
  };
}

function frontmatter(text) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!match) return { front: {}, length: 0 };
  const front = {};
  for (const line of match[1].split("\n")) {
    const entry = /^(\w+):\s*(.*)$/.exec(line);
    if (entry) front[entry[1]] = entry[2].trim().replace(/^(["'])([\s\S]*)\1$/, "$2");
  }
  return { front, length: match[0].length };
}

function findFences(body) {
  const fences = [];
  const open = /^([ \t]*)(`{3,})([^\n`]*)\n/gm;
  for (let m; (m = open.exec(body)); ) {
    const start = m.index + m[0].length;
    const close = new RegExp(`^[ \\t]*${m[2]}[ \\t]*$`, "gm");
    close.lastIndex = start;
    const end = close.exec(body);
    const stop = end ? end.index + end[0].length : body.length;
    const indent = new RegExp(`^${m[1]}`, "gm");
    const [lang, ...label] = m[3].trim().split(/\s+/);
    fences.push({
      lang,
      label: label.join(" "),
      start: m.index,
      end: stop,
      code: body.slice(start, end?.index ?? body.length).replace(indent, ""),
    });
    open.lastIndex = stop;
  }
  return fences;
}

function blank(text, ranges) {
  let out = text;
  for (const { start, end } of ranges) {
    out = out.slice(0, start) + text.slice(start, end).replace(/[^\n]/g, " ") + out.slice(end);
  }
  return out;
}

/** Every ParamField and ResponseField, with its attributes, text and nesting depth. */
function findFields(text, lineAt) {
  const fields = [];
  const open = [];
  const tag = /<(\/?)(ParamField|ResponseField)\b/g;
  for (let m; (m = tag.exec(text)); ) {
    if (m[1]) {
      const field = open.pop();
      if (field) {
        field.content = text.slice(field.contentStart, m.index);
        field.end = text.indexOf(">", m.index) + 1;
      }
      continue;
    }
    const { attrs, end, selfClosing } = attributes(text, tag.lastIndex);
    const name = ["path", "query", "body", "header", "name"].find((a) => a in attrs);
    const field = {
      tag: m[2],
      place: name,
      name: String(attrs[name] ?? ""),
      attrs,
      depth: open.length,
      parent: open.at(-1)?.start,
      start: m.index,
      line: lineAt(m.index),
      contentStart: end,
      content: "",
      end,
    };
    fields.push(field);
    if (!selfClosing) open.push(field);
    tag.lastIndex = end;
  }
  return fields;
}

/** Reads `name="x" type='y' default={10} required>`; a `>` in a value doesn't end the tag. */
function attributes(text, from) {
  const attrs = {};
  const part = /\s+|\/>|>|([\w-]+)(?:=("[^"]*"|'[^']*'|\{))?/y;
  part.lastIndex = from;
  for (let m; (m = part.exec(text)); ) {
    if (m[0] === ">" || m[0] === "/>") {
      return { attrs, end: part.lastIndex, selfClosing: m[0] === "/>" };
    }
    if (!m[1]) continue;
    if (m[2] === "{") {
      let depth = 1;
      const start = part.lastIndex;
      let i = start;
      for (; i < text.length && depth > 0; i++) depth += { "{": 1, "}": -1 }[text[i]] ?? 0;
      attrs[m[1]] = { code: text.slice(start, i - 1) };
      part.lastIndex = i;
    } else {
      attrs[m[1]] = m[2] ? m[2].slice(1, -1) : true;
    }
  }
  return { attrs, end: from, selfClosing: true };
}

/** The address Mintlify gives a heading. Dashes, slashes and the like stay in it. */
export function slug(text) {
  return text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .toLowerCase()
    .replace(/(?<=\w)'/g, "’")
    .replace(/"([^"]*)"/g, "“$1”")
    .replace(/(\w)\.(?=\w)/g, "$1-")
    .replace(/[^\p{L}\p{N}\s_—–/=@&’“”-]/gu, "")
    .trim()
    .replace(/\s/g, "-");
}

/** The address of an accordion, a step, a tab or a field's name: words joined by single dashes. */
function titleSlug(title) {
  return title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
}

/** `scoring.halfLifeHours` -> `scoring-half-life-hours`, as in a field's `#param-scoring-half-life-hours`. */
function kebab(name) {
  return titleSlug(name.replace(/([a-z0-9])([A-Z])/g, "$1-$2"));
}

/** Every anchor a link to this page can use. */
export function anchors(page) {
  const found = new Set();
  const add = (base) => {
    let name = base;
    for (let n = 2; found.has(name); n++) name = `${base}-${n}`;
    found.add(name);
  };
  page.headings.forEach((h) => add(slug(h.text)));
  for (const field of page.fields) found.add(`param-${kebab(field.name)}`);
  for (const m of page.noFences.matchAll(/\btitle="([^"]+)"/g)) add(titleSlug(m[1]));
  for (const m of page.noFences.matchAll(/\bid="([^"]+)"/g)) found.add(m[1]);
  return found;
}

/** The fields inside one part of a page, leaving out fields nested in others. */
export function fieldsIn(page, start, end, tag) {
  return page.fields.filter((f) => f.tag === tag && f.depth === 0 && f.start >= start && f.start < end);
}

/** The inputs a field documents: `images.files` and `filters[status]` are parts of one. */
export function inputNames(field) {
  return field.name.split(/\s*,\s*/).map((name) => name.split(/[.[(]/)[0]);
}

/** The heading a code sample is under, to name it in a message. */
export function headingOf(page, fence) {
  return page.headings.filter((h) => h.start < fence.start).at(-1)?.text ?? "the introduction";
}
