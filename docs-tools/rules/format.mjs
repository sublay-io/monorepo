// Format rules: what docs/STYLE.md says about every page and each page type,
// as far as a script can tell.

import { installCommandsIn, joinLines } from "../lib/commands.mjs";
import { anchors, fieldsIn, headingOf } from "../lib/pages.mjs";

// -- titles and headings --------------------------------------------------------

// Written lowercase in a title unless first or last.
const SMALL_WORDS = new Set(
  "a an and as at but by for from in into is it its of off on or over per so than the to up via vs when with without".split(" "),
);
// Words with capitals of their own, allowed in a sentence-case title.
const PROPER_WORDS =
  /^(Sublay\w*|React|Native|Expo|Redux|Node|JS|TypeScript|OAuth|Google|GitHub|Apple|ID|IDs|URL|URLs|AI|JWT|RSVP|RSVPs|GIF|GIFs|NSFW|API|SDK|[A-Z]\w*Provider)$/;
// Names that start lowercase wherever they are.
const LOWERCASE_NAMES = /^(iOS|npm|pnpm|iPhone|macOS|npx|yarn|v\d+)$/;

function words(text) {
  return text
    .replace(/`[^`]*`/g, "0")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .split(/[\s/—–]+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}@]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter(Boolean);
}

export function titleCaseErrors(text) {
  const all = words(text);
  return all.filter((word, i) => {
    if (!/^\p{Ll}/u.test(word) || LOWERCASE_NAMES.test(word)) return false;
    if (/[a-z][A-Z]|[._@]/.test(word)) return false; // a name from code
    return i === 0 || i === all.length - 1 || !SMALL_WORDS.has(word);
  });
}

function titles(page, report) {
  const { title = "", description = "", api } = page.front;
  if (!title) report("frontmatter", "needs a `title`", 1);
  if (!description) report("frontmatter", "needs a `description`", 1);
  else if (/\.$/.test(description)) report("frontmatter", "`description` ends with a period", 1);
  if (page.type === "hook" && !page.front.icon) report("frontmatter", "a hook page needs an `icon`", 1);

  if (page.type === "endpoint") {
    if (/^Get\b/.test(title)) report("title", `"${title}": use "Fetch", not "Get"`, 1);
    const wrong = titleCaseErrors(title);
    if (wrong.length > 0) report("title", `"${title}": capitalise ${quote(wrong)}`, 1);
  }
  if (page.type === "hook") {
    const wrong = words(title).slice(1).filter((w) => /^\p{Lu}/u.test(w) && !PROPER_WORDS.test(w));
    if (wrong.length > 0) report("title", `"${title}": hook titles are in sentence case, so lowercase ${quote(wrong)}`, 1);
  }

  for (const heading of page.headings) {
    if (heading.level === 1) {
      report("heading", `"${heading.text}": no \`#\` heading, the title is already shown`, heading.line);
      continue;
    }
    // On module pages a `###` heading is a function's name.
    const wrong = isFunctionBlock(page, heading) ? [] : titleCaseErrors(heading.text);
    if (wrong.length > 0) report("heading", `"${heading.text}": title case, so capitalise ${quote(wrong)}`, heading.line);
  }
  const first = page.headings[0];
  if (first && first.level > 1 && first.text.toLowerCase() === title.toLowerCase()) {
    report("heading", `"${first.text}" repeats the page's title`, first.line);
  }
}

export function isFunctionBlock(page, heading) {
  return page.type === "module" && heading.level === 3 && /^[a-z]\w*$/.test(heading.text);
}

// -- sections -------------------------------------------------------------------

// Sections in order; `?` marks an optional one, `*` any other sections.
const COMPONENT = {
  overview: ["Key Features", "Platform Support", "Styling Variants", "Required Dependencies", "See Also"],
  installation: [
    "Prerequisites",
    "Installation Command",
    "What Gets Installed",
    "Using the Component",
    "Switching Styling Variants",
    "Troubleshooting?",
    "See Also",
  ],
  "props-api": ["Component Import", "Props Interface", "Required Props", "Optional Props", "Usage Examples", "See Also"],
};
export const SECTIONS = {
  endpoint: [
    "Headers?",
    "Path Parameters?",
    "Query Parameters?",
    "Body Parameters?",
    "File Uploads?",
    "*",
    "Response",
    "Error Responses",
    "See Also",
  ],
  hook: ["Overview", "Usage Example", "Parameters?", "Returns", "Error Codes?", "*", "See Also"],
  "data-model": ["*", "See Also"],
  guide: ["*", "See Also"],
};

function template(page) {
  if (page.type !== "component") return SECTIONS[page.type];
  return COMPONENT[page.path.split("/").at(-1)] ?? ["*", "See Also"];
}

// Other names the standard sections go by.
export const RENAMES = {
  endpoint: {
    "Path Params": "Path Parameters",
    "Query Params": "Query Parameters",
    Body: "Body Parameters",
    "Request Body": "Body Parameters",
    "Error Codes": "Error Responses",
    "Error codes": "Error Responses",
    Errors: "Error Responses",
  },
  hook: {
    Props: "Parameters",
    "Return Values": "Returns",
    "Return Value": "Returns",
    "Error codes": "Error Codes",
    Errors: "Error Codes",
  },
  component: { "Basic Usage": "Using the Component", "Complete Examples": "Usage Examples", "Complete Example": "Usage Examples" },
};
const CLOSING = /^(related( \w+)?|next steps?|see also|learn more|further reading)$/i;

function sections(page, report) {
  const wanted = template(page);
  for (const s of page.sections) {
    const right = RENAMES[page.type]?.[s.text];
    if (right && wanted.some((w) => w.replace("?", "") === right)) {
      report("section-name", `\`## ${s.text}\` should be \`## ${right}\``, s.line);
      s.standard = right;
    } else {
      // A closing list with another name is reported once, below.
      s.standard = CLOSING.test(s.text) ? "See Also" : s.text;
    }
  }
  const found = page.sections.map((s) => s.standard);
  if (wanted) {
    const free = wanted.includes("*");
    const order = wanted.map((w) => w.replace("?", ""));
    for (const name of wanted) {
      if (name !== "*" && !name.endsWith("?") && !found.includes(name)) {
        report("section-missing", `needs a \`## ${name}\` section`, 1);
      }
    }
    // An unknown section counts as one of the free ones.
    const known = page.sections.filter((s) => free || order.includes(s.standard));
    for (const s of page.sections) {
      if (!known.includes(s)) {
        report("section-unknown", `\`## ${s.text}\`: this page has only ${order.map((o) => `\`${o}\``).join(", ")}`, s.line);
      }
    }
    const place = (s) => order.indexOf(order.includes(s.standard) ? s.standard : "*");
    known.slice(1).forEach((s, i) => {
      if (place(s) < place(known[i])) {
        report("section-order", `\`## ${s.text}\` comes before \`## ${known[i].text}\``, s.line);
      }
    });
    for (const name of new Set(found.filter((n, i) => order.includes(n) && found.indexOf(n) !== i))) {
      report("section-order", `\`## ${name}\` is there twice`, 1);
    }
  }
  if (page.type === "data-model" && !page.headings.some((h) => /\bProperties$/.test(h.text))) {
    report("section-missing", "needs a `## Properties` table", 1);
  }
  if (["data-model", "guide"].includes(page.type) || /^v8\/components\/.*\/overview$/.test(page.path)) {
    const start = /^(?!import )\S.*$/m.exec(page.noFences);
    if (!start || /^(#|<(Param|Response)Field|\|)/.test(start[0])) {
      report("section-missing", "needs an opening paragraph before the first section", 1);
    }
  }

  for (const s of page.headings) {
    if (CLOSING.test(s.text) && !(s.level === 2 && s.text === "See Also")) {
      report("see-also", `"${s.text}": closing links are always a \`## See Also\` list`, s.line);
    }
  }
  for (const m of page.noFences.matchAll(/(^|\s)(\*\*)?See also:?(\*\*)?:/gi)) {
    report("see-also", "inline \"See also:\": use a `## See Also` list", page.lineAt(m.index + m[1].length));
  }
  const closing = page.sections.find((s) => s.text === "See Also");
  if (closing) {
    const content = page.noFences.slice(closing.start, closing.end).split("\n").slice(1).filter((l) => l.trim());
    if (content.length === 0 || content.some((l) => !/^(- |\s+\S)/.test(l))) {
      report("see-also", "`## See Also` is a bullet list of links and nothing else", closing.line);
    }
  }

  // Dividers belong only between the function blocks of a module page.
  if (page.type !== "module") {
    for (const m of page.noFences.matchAll(/^[ \t]*-{3,}[ \t]*$/gm)) {
      report("divider", "no `---` dividers on this kind of page", page.lineAt(m.index));
    }
  }
}

// -- words ------------------------------------------------------------------------

const BANNED = [
  {
    pattern: /\bcommunit(y|ies)\b/gi,
    expected: 'say "space"',
  },
  {
    // The noun only: to post a comment is fine, and so is a POST request.
    pattern: /\b([Aa]n?|[Tt]he|[Tt]his|[Tt]hat|[Ee]ach|[Ee]very|[Yy]our|[Tt]heir|[Bb]log|[Ff]orum|[Nn]ew) post\b(?!-)|(—|\b(are|[Bb]log|[Ff]orum|long|their|your|these|those|many|all|new|of)) posts\b/g,
    expected: 'say "entity"',
  },
  {
    pattern: /\bReplyke\b/gi,
    expected: 'the product is "Sublay"',
  },
  {
    // "now" and "no longer" alone are usually fine ("can no longer read it"),
    // so only wording that compares versions is caught here.
    pattern:
      /\b(new in|as of v?\d|since v\d|formerly|previously,|(earlier|older|previous|prior) releases?|in (an )?(earlier|older|previous|prior) versions?|used to (be|return|accept|require|work)|(was|were|been) (renamed|deprecated)|now (supports?|returns?|accepts?|requires?|includes?|uses?|takes?|allows?|available)|changelog|breaking change)\b/gi,
    expected: "describe how it works, not what changed",
  },
];
// Exact phrases where a banned word is right, each with a reason.
export const ALLOWED_PHRASES = [
  // Tells developers what Sublay calls the things they know by another name.
  "Your app may call entities posts, notes, listings or questions",
];

function bannedWords(page, report) {
  let prose = page.noCode
    .replace(/\]\([^)\n]*\)/g, blankOut)
    .replace(/<\/?[A-Za-z][^>\n]*>/g, (tag) => tag.replace(/\b(?!title)\w+=("[^"]*"|'[^']*'|\{[^}]*\})/g, blankOut));
  for (const phrase of ALLOWED_PHRASES) prose = prose.replaceAll(phrase, blankOut);
  const views = [
    [prose, (i) => page.lineAt(i)],
    [page.front.title ?? "", () => 1],
    [page.front.description ?? "", () => 1],
  ];
  for (const [text, line] of views) {
    for (const { pattern, expected } of BANNED) {
      for (const m of text.matchAll(pattern)) report("word", `"${m[0].trim()}": ${expected}`, line(m.index));
    }
  }
  // These are wrong in code and addresses too.
  views[0][0] = page.body;
  for (const [text, line] of views) {
    const say = (m, message) => report("word", `"${m[0].replace(/\s+/g, " ")}": ${message}`, line(m.index));
    for (const m of text.matchAll(OTHER_KEY)) say(m, "not part of the API");
    for (const m of text.matchAll(/\/v7\//g)) say(m, "v8 pages use v8 addresses");
    for (const m of text.matchAll(/\/v7\b(?!\/)/g)) {
      // The bare name of a docs folder is fine; an address isn't.
      const before = lineBefore(text, m.index);
      if (OUR_ADDRESS.test(before) || /(\.\w+|:\d+|\})$/.test(before)) say(m, "v8 pages use v8 addresses");
    }
    for (const m of text.matchAll(/\/(dashboard|internal)\//g)) {
      // A reader's app has paths like these too: `@/internal/x`, `router.push("/dashboard/x")`.
      const before = lineBefore(text, m.index);
      const inFence = text === page.body && page.fences.some((f) => f.start <= m.index && m.index < f.end);
      if (OUR_ADDRESS.test(before) || (!inFence && /(^|[\s`(|>])$/.test(before))) say(m, "not part of the API");
    }
  }
}

// The key's name in any spelling, also with markup or a line break inside.
const GAP = String.raw`(?:[^\S\n]|[_*\`~\[-]|&nbsp;|<[^>\n]*>)*`;
const OTHER_KEY = new RegExp(`master${GAP}(?:\\n[ \\t>]*)?${GAP}(?:(?:api|service|secret)${GAP}(?:\\n[ \\t>]*)?${GAP})?keys?`, "gi");
// What stands before a path of our API: its host, a variable holding that, a method, or the version.
const OUR_ADDRESS =
  /(sublay\.io|\$\{[^}]*(api|sublay)[^}]*\}|(api|sublay)\w*\s*\+\s*["'`]|\b(GET|POST|PUT|PATCH|DELETE)\s+["'`]?|\/v\d+(\/:?[\w-]+)?)$/i;

function lineBefore(text, index) {
  return text.slice(text.lastIndexOf("\n", index - 1) + 1, index);
}

function blankOut(text) {
  return " ".repeat(text.length);
}

// -- fields -----------------------------------------------------------------------

function fields(page, report) {
  const seen = new Set();
  for (const field of page.fields) {
    const { tag, name, place, attrs, line } = field;
    const say = (message) => report("field", `\`${name}\`: ${message}`, line);
    if (!name) {
      report("field", `a ${tag} without a name`, line);
      continue;
    }
    if (name.includes(",")) say("one field per input");
    if (!attrs.type) say("needs a `type`");
    if ("optional" in attrs) say("drop `optional`; only required inputs are marked");
    if (tag === "ResponseField") {
      if (place !== "name") say("a ResponseField is named with `name`");
      if (/\bDate\b/.test(attrs.type)) say(`type ${code(attrs.type)}: dates in responses are \`string\``);
      continue;
    }
    // Once per page on an endpoint page, elsewhere once under a heading, as one
    // page can cover several functions. Fields inside another are on their own.
    const under = field.parent ?? (page.type === "endpoint" ? place : page.headings.findLast((h) => h.start < field.start)?.start);
    const key = `${under} ${name}`;
    if (seen.has(key)) say("documented twice");
    seen.add(key);
    if (page.type === "endpoint") {
      if (!["path", "query", "body", "header"].includes(place)) say("name it with `path`, `query` or `body`");
    } else if (place !== "body") {
      say(`name it with \`body\`, not \`${place}\``);
    }
    const value = attrs.default;
    if (typeof value === "string" && /^(true|false|-?\d+(\.\d+)?)$/.test(value)) {
      say(`write the default as \`default={${value}}\``);
    } else if (/^(["']).*\1$/.test(value)) {
      say("write a text default without inner quotes");
    }
  }
}

// -- links ------------------------------------------------------------------------

const ASSET = /^\/(images|assets|logo)\//;

function links(page, report, { byPath, anchorsOf, redirects }) {
  const found = [
    ...page.noFences.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g),
    ...page.noFences.matchAll(/^[ \t]*\[[^\]\n]+\]:[ \t]*<?([^\s>]+)/gm),
    ...page.noFences.matchAll(/\bhref=\{?\s*["'`]([^"'`]+)["'`]/g),
  ];
  for (const m of found) {
    const link = m[1];
    const say = (message) => report("link", `${link}: ${message}`, page.lineAt(m.index));
    if (/^https?:\/\/docs\.sublay\.io\b/.test(link)) say("link to our own pages by path, such as `/v8/quick-start`");
    if (/^(https?:|mailto:)/.test(link) || ASSET.test(link)) continue;
    const [path, anchor] = link.split("#");
    if (path && !path.startsWith("/v8/")) {
      say("links start with `/v8/`");
      continue;
    }
    const target = path ? byPath.get(path.slice(1).replace(/\/$/, "")) : page;
    if (!target) say(redirects.has(path) ? "this page moved; link to its new address" : "no such page");
    else if (anchor && !anchorsOf(target).has(anchor)) say("the page has no such heading or field");
  }
}

// -- menu -------------------------------------------------------------------------

function menuPages(docsJson) {
  const version = docsJson.navigation.versions.find((v) => v.version.startsWith("8."));
  const found = [];
  (function walk(node) {
    if (typeof node === "string") found.push(node);
    else if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === "object") {
      for (const key of ["tabs", "groups", "pages"]) walk(node[key]);
      if (node.root) found.push(node.root);
    }
  })(version);
  return found;
}

export function checkMenu({ pages, byPath, docsJson }, report) {
  const menu = menuPages(docsJson);
  for (const page of pages) {
    const times = menu.filter((p) => p === page.path).length;
    if (times !== 1) {
      report(page.path, "menu", times === 0 ? "isn't in the v8 menu in docs.json" : `is in the menu ${times} times`, 1);
    }
  }
  for (const path of new Set(menu)) {
    if (!byPath.has(path)) report("docs.json", "menu", `the v8 menu lists ${path}, which doesn't exist`);
  }
}

// -- commands and snippets ----------------------------------------------------------

const BETA = /@sublay\/(core|react-js|react-native|expo|node|js)(?![\w/-])(@[\w.]+)?/g;
// As in a package.json.
const VERSION = /"(@sublay\/(?:core|react-js|react-native|expo|node|js))"\s*:\s*"([^"]*)"/g;
const NO_BETA = /@sublay\/(cli|ui-core[\w-]*)@beta/g;

function commands(page, report) {
  for (const { start, text } of installCommandsIn(page)) {
    for (const m of text.matchAll(BETA)) {
      if (m[2] !== "@beta") report("install", `\`${m[0]}\`: install it with \`@beta\``, page.lineAt(start + m.index));
    }
  }
  const body = joinLines(page.body);
  for (const m of body.matchAll(NO_BETA)) report("install", `\`${m[0]}\`: this package has no beta tag`, page.lineAt(m.index));
  for (const m of body.matchAll(VERSION)) {
    if (!/^([~^]|>=)?8\.|^beta$/.test(m[2])) report("install", `\`${m[0]}\`: v8 pages need version 8`, page.lineAt(m.index));
  }
  for (const m of body.matchAll(/(?:@sublay\/cli(?:@\w+)?|\bsublay) add +[\w<-][^`\n"]*/g)) {
    if (!m[0].includes("--ref v8")) {
      report("install", `\`${m[0].trim()}\`: v8 components install with \`--ref v8\``, page.lineAt(m.index));
    }
  }
  for (const fence of page.fences.filter((f) => f.lang === "json")) {
    try {
      JSON.parse(fence.code);
    } catch {
      report("json", `under "${headingOf(page, fence)}": not valid JSON`, fence.line);
    }
  }
  for (const m of page.noFences.matchAll(/^import .* from ["'](\/snippets\/[^"']+\.mdx)["']/gm)) {
    report("snippet", `${m[1]}: write the text on the page instead`, page.lineAt(m.index));
  }
}

// -- endpoint pages -----------------------------------------------------------------

function errorResponses(page, report) {
  const section = page.sections.find((s) => s.text === "Error Responses");
  if (!section) return;
  const text = page.noFences.slice(section.start, section.end);
  if (!text.includes("<AccordionGroup>")) {
    report("error-format", "`## Error Responses` is an `<AccordionGroup>` of `<Accordion>`s", section.line);
    return;
  }
  let last = 0;
  let sorted = true;
  for (const m of text.matchAll(/<Accordion title="([^"]*)"[^>]*>/g)) {
    const line = page.lineAt(section.start + m.index);
    const status = / — (\d{3})$/.exec(m[1])?.[1];
    if (!status) {
      report("error-format", `"${m[1]}": title it like "Entity Not Found — 404", one error each`, line);
      continue;
    }
    if (sorted && Number(status) < last) {
      report("error-order", `"${m[1]}" comes after a ${last}; sort them by status`, line);
      sorted = false;
    }
    last = Math.max(last, Number(status));
    const end = page.body.indexOf("</Accordion>", section.start + m.index);
    if (!page.body.slice(section.start + m.index, end).includes("```json")) {
      report("error-format", `"${m[1]}": show the JSON`, line);
    }
  }
}

const ACTING_USER_START =
  /^(Service key only, and required with one: the user this request acts as\b|Service key only: the user this request acts as\. Without it, )/;
const ACTING_USER_TOKEN = "A user token always acts as its own user and must not send it";

function actingUser(page, report, route) {
  const field = page.fields.find((f) => f.name === "actingUserId" && f.depth === 0 && f.tag === "ParamField");
  if (!field) return;
  const say = (message) => report("acting-user", message, field.line);
  if (!ACTING_USER_START.test(field.content.trim())) {
    say('start with "Service key only, and required with one: the user this request acts as" or "Service key only: the user this request acts as. Without it, …"');
  }
  // A route only keys can call has no user token to talk about.
  if (route?.signIn !== "service-key-only" && !field.content.includes(ACTING_USER_TOKEN)) {
    say(`needs "${ACTING_USER_TOKEN}"`);
  }
  const section = page.sections.find((s) => s.start < field.start && field.start < s.end);
  if (section && fieldsIn(page, section.start, section.end, "ParamField").at(-1) !== field) {
    say("`actingUserId` is the last field of its section");
  }
}

// -- node and js pages ----------------------------------------------------------------

/** The `### functionName` blocks of a module page. */
export function functionBlocks(page) {
  return page.headings
    .filter((h) => isFunctionBlock(page, h))
    .map((h) => {
      const next = page.headings.find((other) => other.start > h.start && other.level <= 3);
      return { name: h.text, line: h.line, start: h.start, end: next?.start ?? page.body.length };
    });
}

function modulePage(page, report) {
  const blocks = functionBlocks(page);
  blocks.forEach((block, i) => {
    const text = page.noFences.slice(block.start, block.end);
    const say = (message) => report("function-block", `${block.name}: ${message}`, block.line);
    if (!page.fences.some((f) => f.start > block.start && f.start < block.end)) say("needs a call example");
    if (!/^\*\*Returns:\*\* /m.test(text)) say("needs a `**Returns:**` line");
    if (/^\*\*Errors\b(?!:\*\* )/m.test(text)) say("write errors as an `**Errors:**` line");
    if (i > 0 && !/^---[ \t]*$/m.test(page.noFences.slice(blocks[i - 1].start, block.start))) {
      say("needs a `---` divider before it");
    }
  });
  if (page.path.startsWith("v8/js-sdk/")) {
    const m = /\bactingUserId\b/.exec(page.body);
    if (m) report("function-block", "JS pages don't mention `actingUserId`", page.lineAt(m.index));
  }
}

// -----------------------------------------------------------------------------------

export function checkFormat(context, report) {
  const { pages, byPath, docsJson, routeOfPage } = context;
  const cache = new Map();
  const anchorsOf = (page) => {
    if (!cache.has(page)) cache.set(page, anchors(page));
    return cache.get(page);
  };
  const redirects = new Set((docsJson.redirects ?? []).map((r) => r.source));
  for (const page of pages) {
    const say = (rule, message, line) => report(page.path, rule, message, line);
    titles(page, say);
    sections(page, say);
    bannedWords(page, say);
    fields(page, say);
    links(page, say, { byPath, anchorsOf, redirects });
    commands(page, say);
    if (page.type === "endpoint") {
      errorResponses(page, say);
      actingUser(page, say, routeOfPage(page));
    }
    if (page.type === "module") modulePage(page, say);
  }
  checkMenu(context, report);
}

function quote(list) {
  return list.map((w) => `"${w}"`).join(", ");
}

function code(type) {
  return `\`${type?.code ?? type}\``;
}
