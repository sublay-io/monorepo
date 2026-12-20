#!/usr/bin/env node
// Writes the generated parts of the v8 docs pages (facts tables, Endpoint lines,
// the list of all endpoints) and puts their structure in the form docs/STYLE.md
// asks for: names and order of sections, field attributes, install commands.
// It never edits or removes sentences, so it is safe to run on finished pages.
//
//   pnpm docs:tidy            rewrite the pages
//   pnpm docs:tidy --report   also list, per kind of change, the pages it changed
//
// What it can't change safely it leaves alone and names at the end.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ALL_ENDPOINTS, allEndpointsPage } from "./lib/all-endpoints.mjs";
import { installCommandsIn } from "./lib/commands.mjs";
import { DOCS, loadTexts, readDocsJson, readJson } from "./lib/files.mjs";
import { bodyStart, createFacts, factsTables } from "./lib/facts.mjs";
import { parsePage, slug } from "./lib/pages.mjs";
import { RENAMES, SECTIONS, functionBlocks, isFunctionBlock, titleCaseErrors } from "./rules/format.mjs";
import { PAGE_MODULES, clientModules, reactExports } from "./rules/sdk.mjs";

/**
 * `texts` maps page addresses to their source. Returns the new `texts`, the
 * `changes` (one per page and kind, with the text before and after) and what
 * was `skipped`, with the reason.
 */
export function tidyDocs({ texts, docsJson, routes, surface }) {
  const out = new Map(texts);
  const changes = [];
  const skipped = [];
  const facts = createFacts({ routes, pages: [...texts].map(([path, text]) => parsePage(path, text)) });
  const context = {
    facts,
    routes: new Map(routes.map((r) => [`${r.method} ${r.path}`, r])),
    hooks: new Map([...reactExports(surface)].map(([name, hook]) => [name.toLowerCase(), hook])),
    modules: { node: clientModules(surface, "node"), js: clientModules(surface, "js") },
    // page address -> old anchor -> new one
    moved: new Map(),
    skip: (page, reason) => skipped.push({ page: page.path, reason }),
  };

  for (const [kind, step] of STEPS) {
    for (const [path, before] of out) {
      const page = parsePage(path, before);
      page.text = before;
      const after = apply(before, step(page, context) ?? []);
      if (after !== before) changes.push({ kind, page: path, before, after });
      out.set(path, after);
    }
  }
  const before = out.get(ALL_ENDPOINTS);
  const after = allEndpointsPage({ texts: out, routes, docsJson });
  if (after !== before) changes.push({ kind: "list of all endpoints", page: ALL_ENDPOINTS, before, after });
  out.set(ALL_ENDPOINTS, after);
  return { texts: out, changes, skipped };
}

/**
 * Each step returns edits: `{ start, end, text }` replaces that part of the
 * page. The steps run in this order, each on the result of the one before.
 */
const STEPS = [
  ["description period", descriptionPeriod],
  ["divider", dividers],
  ["section name", sectionNames],
  ["heading capitals", headingCapitals],
  ["field attributes", fieldAttributes],
  ["facts table", factsTable],
  ["Endpoint line", endpointLines],
  ["error order", errorOrder],
  ["actingUserId last", actingUserLast],
  ["section order", sectionOrder],
  ["install command", installCommands],
  ["link to a changed heading", links],
];

// -- titles and headings ------------------------------------------------------------

function descriptionPeriod(page) {
  const line = /^description: .*$/m.exec(page.text);
  return line && page.front.description?.endsWith(".") ? [swapLine(page.text, /^description: .*$/m, line[0].replace(/\.(["']?)$/, "$1"))] : [];
}

function dividers(page) {
  const found = [...page.noFences.matchAll(/^[ \t]*-{3,}[ \t]*$/gm)];
  if (page.type !== "module") return found.map((m) => removeBlock(page.text, m.index, m.index + m[0].length));
  // On module pages every function block has one before it.
  const blocks = functionBlocks(page);
  return blocks.slice(1).flatMap((block, i) => {
    if (found.some((m) => m.index > blocks[i].start && m.index < block.start)) return [];
    const group = page.sections.find((s) => s.start > blocks[i].start && s.start < block.start);
    return [insert((group ?? block).start, "---\n\n")];
  });
}

function sectionNames(page, { moved, skip }) {
  if (page.type === "component") return [];
  const edits = [];
  const present = new Set(page.sections.map((s) => s.text));
  for (const s of page.headings) {
    let name = s.level === 2 ? RENAMES[page.type]?.[s.text] : undefined;
    if (name && page.sections.filter((o) => RENAMES[page.type][o.text] === name).length > 1) name = undefined;
    if (!name) continue;
    if (present.has(name)) {
      skip(page, `\`## ${s.text}\` and \`## ${name}\` are both there`);
      continue;
    }
    edits.push(heading(page, s, name, moved));
  }
  return edits;
}

function headingCapitals(page) {
  return page.headings.flatMap((h) => {
    // A MIME type keeps its spelling.
    if (h.level === 1 || isFunctionBlock(page, h) || /\w\/[\w-]+data\b/.test(h.text)) return [];
    let text = h.text;
    for (const word of new Set(titleCaseErrors(h.text))) {
      // Whole words outside code; the first and last always, others where wrong.
      text = text.replace(/`[^`]*`|\]\([^)]*\)|[\p{L}\p{N}'’-]+/gu, (m) =>
        m !== word ? m : /^ids?$/.test(m) ? m.replace("id", "ID") : m[0].toUpperCase() + m.slice(1),
      );
    }
    const start = h.start + page.text.slice(h.start).indexOf(h.text);
    return text === h.text ? [] : [{ start, end: start + h.text.length, text }];
  });
}

// -- fields -----------------------------------------------------------------------------

function fieldAttributes(page, { routes }) {
  const route = routes.get(page.front.api);
  const edits = [];
  const ancestors = [];
  for (const field of page.fields) {
    ancestors.length = field.depth;
    const parent = ancestors.at(-1);
    const tag = page.text.slice(field.start, field.contentStart);
    let next = tag.replace(/\s+optional(?=[\s>/])/, "");
    if (field.tag === "ParamField" && field.place) {
      const place = fieldPlace(page, field, parent, route);
      if (place) next = next.replace(new RegExp(`(\\s)${field.place}=`), `$1${place}=`);
      field.newPlace = place ?? field.place;
    }
    const type = String(field.attrs.type?.code ?? field.attrs.type);
    if (/\b(number|boolean|integer)\b/.test(type)) next = next.replace(/\sdefault="(true|false|-?\d+(?:\.\d+)?)"/, " default={$1}");
    next = next.replace(/\sdefault='"([^"']*)"'/, ' default="$1"');
    if (next !== tag) edits.push({ start: field.start, end: field.contentStart, text: next });
    ancestors.push(field);
  }
  return edits;
}

/** Where a field goes, or undefined to leave it as it is. */
function fieldPlace(page, field, parent, route) {
  if (page.type !== "endpoint") return "body";
  if (["path", "query", "body", "header"].includes(field.place)) return undefined;
  if (parent) return parent.newPlace;
  return ["path", "query", "body"].find((place) => route?.params[place]?.includes(field.name));
}

// `actingUserId` ends its section. It moves only past fields that follow it directly.
function actingUserLast(page) {
  if (page.type !== "endpoint") return [];
  const fields = page.fields.filter((f) => f.tag === "ParamField" && f.depth === 0);
  const at = fields.findIndex((f) => f.name === "actingUserId");
  if (at === -1) return [];
  const section = page.sections.find((s) => s.start < fields[at].start && fields[at].start < s.end);
  const after = fields.slice(at + 1).filter((f) => f.start < (section?.end ?? Infinity));
  if (after.length === 0) return [];
  let last = fields[at];
  for (const f of after) {
    if (page.text.slice(last.end, f.start).trim()) return [];
    last = f;
  }
  const block = page.text.slice(fields[at].start, fields[at].end);
  return [
    { start: fields[at].start, end: after[0].start, text: "" },
    insert(last.end, `\n\n${block}`),
  ];
}

// -- generated facts ----------------------------------------------------------------------

/** The rows of the page's facts table, or null when it has none. */
function factsRows(page, { facts, routes, hooks, skip }) {
  if (page.type === "endpoint") {
    const route = routes.get(page.front.api);
    if (!route) return skip(page, "no public route for its `api`"), null;
    return facts.endpointTable(route);
  }
  if (page.type !== "hook") return null;
  const hook = hooks.get(page.path.split("/").at(-1).replaceAll("-", ""));
  if (!hook) return skip(page, "no exported hook has its name"), null;
  if (!facts.hookBundles(hook.entry)) return skip(page, "which bundles the hook needs isn't clear"), null;
  return facts.hookTable(hook.entry, hook.packages);
}

function factsTable(page, context) {
  const rows = factsRows(page, context);
  if (!rows) return [];
  const text = rows.join("\n");
  const tables = factsTables(page);
  if (tables.length === 0) return [insert(bodyStart(page), `${text}\n\n`)];
  if (tables.length > 1 || tables[0].start !== bodyStart(page)) {
    context.skip(page, "there is a facts table that isn't the first thing in the body, or more than one");
    return [];
  }
  return [{ ...tables[0], text }];
}

/** The entry for each function block on a Node or JS page. */
function blockEntries(page, { modules }) {
  const dir = /^v8\/(node|js)-sdk\//.exec(page.path)?.[1];
  if (page.type !== "module" || !dir) return [];
  const own = PAGE_MODULES[page.path.split("/").at(-1)] ?? [page.path.split("/").at(-1).replace(/-(\w)/g, (_, c) => c.toUpperCase())];
  return functionBlocks(page).flatMap((block) => {
    const entry = own.flatMap((m) => modules[dir][m] ?? []).find((f) => f.name === block.name);
    return entry ? [{ block, entry }] : [];
  });
}

function endpointLines(page, context) {
  return blockEntries(page, context).flatMap(({ block, entry }) => {
    const line = context.facts.endpointLine(entry);
    if (!line) return [];
    const text = page.noFences.slice(block.start, block.end);
    const old = /^\*\*Endpoint:\*\* .*$/m.exec(text);
    if (old) {
      const start = block.start + old.index;
      return old[0] === line ? [] : [{ start, end: start + old[0].length, text: line }];
    }
    // Before the call example, or the first field when there is none.
    const fence = page.fences.find((f) => f.start > block.start && f.start < block.end)?.start;
    const field = page.fields.find((f) => f.start > block.start && f.start < block.end)?.start;
    const returns = /^\*\*Returns/m.exec(text);
    const at = Math.min(...[fence, field, returns && block.start + returns.index, block.end].filter((n) => n != null));
    return [insert(at, `${line}\n\n`)];
  });
}

// -- errors -----------------------------------------------------------------------------------

// Wording that depends on the order of the entries: "in this order", "the `403` above".
const ERROR_POINTER =
  /\bin this order\b|`\d{3}`s? (above|below)\b|\b(checks?|errors?|answers?|cases?|entry|entries) (above|below)\b|, (above|below)\)/i;

/** Sorts error entries by status, as whole blocks. Entries with the same status keep their order. */
function errorOrder(page, { skip }) {
  const section = page.sections.find((s) => s.text === "Error Responses");
  if (page.type !== "endpoint" || !section) return [];
  const prose = page.noFences.slice(section.start, section.end);
  const pointer = ERROR_POINTER.exec(prose);
  return [...page.noFences.slice(section.start, section.end).matchAll(/<AccordionGroup>([\s\S]*?)<\/AccordionGroup>/g)].flatMap((g) => {
    const start = section.start + g.index + "<AccordionGroup>".length;
    const end = start + g[1].length;
    const entries = [...g[1].matchAll(/<Accordion [\s\S]*?<\/Accordion>/g)].map((m) => ({
      text: page.text.slice(start + m.index, start + m.index + m[0].length),
      status: Number(/ — (\d{3})/.exec(m[0])?.[1] ?? 999),
      start: start + m.index,
    }));
    const sorted = entries.toSorted((a, b) => a.status - b.status);
    if (sorted.every((e, i) => e === entries[i])) return [];
    if (g[1].replace(/<Accordion [\s\S]*?<\/Accordion>/g, "").trim()) {
      skip(page, "text between error entries, so they aren't sorted");
      return [];
    }
    if (pointer) {
      skip(page, `error entries aren't sorted, because the text says "${pointer[0]}"`);
      return [];
    }
    return entries.map((e, i) => ({ start: e.start, end: e.start + e.text.length, text: sorted[i].text }));
  });
}

// -- section order ------------------------------------------------------------------------------

/** Puts the standard sections in order, as whole blocks; the page's own ones keep theirs. */
function sectionOrder(page, { skip }) {
  const order = { endpoint: SECTIONS.endpoint, hook: SECTIONS.hook }[page.type]?.map((s) => s.replace("?", ""));
  if (!order || page.sections.length === 0) return [];
  const place = (s) => order.indexOf(order.includes(s.text) ? s.text : "*");
  const sorted = page.sections.toSorted((a, b) => place(a) - place(b));
  if (sorted.every((s, i) => s === page.sections[i])) return [];
  if (page.sections.some((s) => RENAMES[page.type]?.[s.text])) return []; // reported by sectionNames
  const twice = order.find((name) => page.sections.filter((s) => s.text === name).length > 1);
  if (twice) return skip(page, `\`## ${twice}\` is there twice`), [];
  // A section that points at its neighbour would point at the wrong one.
  const prose = page.noFences.replace(/\b(spaces?|one|any|from) (above|below)\b/g, "");
  const pointer = /\b(see|the|listed|described|shown|table|section|event|fields?|rules?) (above|below)\b/i.exec(prose);
  if (pointer) return skip(page, `sections aren't reordered, because the text says "${pointer[0].trim()}"`), [];
  const block = (s) => page.text.slice(s.start, s.end).trimEnd();
  return [{ start: page.sections[0].start, end: page.text.length, text: `${sorted.map(block).join("\n\n")}\n` }];
}

// -- commands and links -----------------------------------------------------------------------------

function installCommands(page) {
  return installCommandsIn(page, { codeOnly: true }).flatMap(({ start, text }) =>
    [...text.matchAll(/@sublay\/(?:core|react-js|react-native|expo|node|js)(?![\w/@-])/g)].map((m) =>
      insert(start + m.index + m[0].length, "@beta"),
    ),
  );
}

function links(page, { moved }) {
  const edits = [];
  for (const m of page.noFences.matchAll(/\[([^\]\n]*)\]\((\/v8\/[^)\s#]*)?(?:#([^)\s]*))?\)/g)) {
    const target = m[2]?.slice(1) ?? page.path;
    const anchor = moved.get(target)?.get(m[3]) ?? m[3];
    const next = `[${m[1]}](${m[2] ?? ""}${anchor ? `#${anchor}` : ""})`;
    if (next !== m[0]) edits.push({ start: m.index, end: m.index + m[0].length, text: next });
  }
  return edits;
}

// -- editing ------------------------------------------------------------------------------------------

function apply(text, edits) {
  let out = text;
  for (const { start, end, text: replacement } of edits.toSorted((a, b) => b.start - a.start || b.end - a.end)) {
    out = out.slice(0, start) + replacement + out.slice(end);
  }
  return out;
}

function insert(at, text) {
  return { start: at, end: at, text };
}

/** Removes whole lines, leaving one blank line where they stood. */
function removeBlock(text, start, end) {
  const before = /\n*$/.exec(text.slice(0, start))[0].length;
  const after = /^[ \t]*\n*/.exec(text.slice(end))[0].length;
  const last = end + after === text.length;
  return { start: start - before, end: end + after, text: last ? "\n" : "\n".repeat(Math.min(2, Math.max(before, 1))) };
}

function swapLine(text, pattern, line) {
  const m = pattern.exec(text);
  return { start: m.index, end: m.index + m[0].length, text: line };
}

function lineEnd(text, from) {
  const end = text.indexOf("\n", from);
  return end === -1 ? text.length : end;
}

function heading(page, h, name, moved) {
  move(moved, page, slug(h.text), slug(name));
  return { start: h.start, end: lineEnd(page.text, h.start), text: `${"#".repeat(h.level)} ${name}` };
}

function move(moved, page, from, to) {
  if (from === to) return;
  if (!moved.has(page.path)) moved.set(page.path, new Map());
  moved.get(page.path).set(from, to);
}

// ----------------------------------------------------------------------------------------------------

function main(args) {
  const texts = loadTexts();
  const result = tidyDocs({
    texts,
    docsJson: readDocsJson(),
    routes: readJson("v8-routes.json"),
    surface: readJson("sdk-surface.json"),
  });
  for (const [path, text] of result.texts) {
    if (text !== texts.get(path)) writeFileSync(join(DOCS, `${path}.mdx`), text);
  }
  const kinds = new Map();
  for (const { kind, page } of result.changes) kinds.set(kind, [...(kinds.get(kind) ?? []), page]);
  for (const [kind, pages] of kinds) {
    console.log(`${kind}: ${pages.length} pages`);
    if (args.includes("--report")) for (const page of pages) console.log(`  ${page}`);
  }
  if (kinds.size === 0) console.log("Nothing to change.");
  for (const { page, reason } of result.skipped) console.log(`Left alone: ${page}: ${reason}`);
}

if (import.meta.filename === process.argv[1]) main(process.argv.slice(2));
