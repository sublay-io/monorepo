#!/usr/bin/env node
// Writes the generated parts of the v8 docs pages (facts tables, Endpoint lines,
// the list of all endpoints), puts standard sections, error entries and
// `actingUserId` in order, and adds missing `@beta` tags and dividers.
//
// It is safe to run on finished pages: outside the generated parts it only moves
// whole blocks and adds text, which `apply` enforces. It replaces a facts table
// or an Endpoint line only when nothing in it was written by hand; the list of all
// endpoints is a page of its own that it always writes whole. Wording, headings and field
// attributes are the writer's; the checker names the ones to fix.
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
import { bodyStart, createFacts, factsTables, isGeneratedLine, isGeneratedTable } from "./lib/facts.mjs";
import { parsePage } from "./lib/pages.mjs";
import { RENAMES, SECTIONS, functionBlocks } from "./rules/format.mjs";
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
    skip: (page, reason) => skipped.push({ page: page.path, reason }),
  };

  for (const [kind, rule, step] of STEPS) {
    for (const [path, before] of out) {
      const page = parsePage(path, before);
      page.text = before;
      const after = apply(before, step(page, context) ?? [], rule, `${path}: ${kind}`);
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
 * The second entry says what a step may do: `add` text, `move` blocks, or
 * `replace` a part that is generated as a whole.
 */
const STEPS = [
  ["divider", "add", dividers],
  ["facts table", "replace", factsTable],
  ["Endpoint line", "replace", endpointLines],
  ["error order", "move", errorOrder],
  ["actingUserId last", "move", actingUserLast],
  ["section order", "move", sectionOrder],
  ["install command", "add", installCommands],
];

// On module pages every function block has a divider before it.
function dividers(page) {
  if (page.type !== "module") return [];
  const found = [...page.noFences.matchAll(/^[ \t]*-{3,}[ \t]*$/gm)];
  const blocks = functionBlocks(page);
  return blocks.slice(1).flatMap((block, i) => {
    if (found.some((m) => m.index > blocks[i].start && m.index < block.start)) return [];
    const group = page.sections.find((s) => s.start > blocks[i].start && s.start < block.start);
    return [insertBlock(page, (group ?? block).start, "---")];
  });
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
  if (tables.length === 0) return [insertBlock(page, bodyStart(page), text)];
  if (tables.length > 1 || tables[0].start !== bodyStart(page)) {
    context.skip(page, "there is a facts table that isn't the first thing in the body, or more than one");
    return [];
  }
  const old = page.text.slice(tables[0].start, tables[0].end);
  if (old === text) return [];
  if (!isGeneratedTable(old, context.routes.get(page.front.api)?.signInNote)) {
    context.skip(page, "the facts table is out of date, but isn't one the script would write: replace it with the rows `pnpm docs:check` prints");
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
      if (old[0].trimEnd() === line) return [];
      if (!isGeneratedLine(old[0])) {
        context.skip(page, `the Endpoint line of \`${block.name}\` has more on it than links to its endpoints`);
        return [];
      }
      return [{ start, end: start + old[0].length, text: line }];
    }
    // Before the call example, or the first field when there is none.
    const fence = page.fences.find((f) => f.start > block.start && f.start < block.end)?.start;
    const field = page.fields.find((f) => f.start > block.start && f.start < block.end)?.start;
    const returns = /^\*\*Returns/m.exec(text);
    const at = Math.min(...[fence, field, returns && block.start + returns.index, block.end].filter((n) => n != null));
    return [insertBlock(page, at, line)];
  });
}

// -- order ------------------------------------------------------------------------------------

// Words that can point at a neighbour, which moving would change ("the `403`
// above", "the next section"). Many uses are harmless, but a script can't tell.
const POINTER = /\b(in this order|above|below|previous(ly)?|next|following|earlier|later|preceding|former|latter|last)\b/i;

function pointerIn(page, start, end) {
  return POINTER.exec(page.noFences.slice(start, end))?.[0];
}

/** Sorts error entries by status, as whole blocks. Entries with the same status keep their order. */
function errorOrder(page, { skip }) {
  const section = page.sections.find((s) => s.text === "Error Responses");
  if (page.type !== "endpoint" || !section) return [];
  const pointer = pointerIn(page, section.start, section.end);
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
      skip(page, `error entries aren't sorted, because the text says "${pointer}"`);
      return [];
    }
    return entries.map((e, i) => ({ start: e.start, end: e.start + e.text.length, text: sorted[i].text }));
  });
}

/** Puts the standard sections in order, as whole blocks; the page's own ones keep theirs. */
function sectionOrder(page, { skip }) {
  const order = { endpoint: SECTIONS.endpoint, hook: SECTIONS.hook }[page.type]?.map((s) => s.replace("?", ""));
  if (!order || page.sections.length === 0) return [];
  const place = (s) => order.indexOf(order.includes(s.text) ? s.text : "*");
  const sorted = page.sections.toSorted((a, b) => place(a) - place(b));
  if (sorted.every((s, i) => s === page.sections[i])) return [];
  const renamed = page.sections.find((s) => RENAMES[page.type]?.[s.text]);
  if (renamed) return skip(page, `sections aren't reordered until \`## ${renamed.text}\` has its standard name`), [];
  const twice = order.find((name) => page.sections.filter((s) => s.text === name).length > 1);
  if (twice) return skip(page, `\`## ${twice}\` is there twice`), [];
  const pointer = pointerIn(page, 0, page.text.length);
  if (pointer) return skip(page, `sections aren't reordered, because the text says "${pointer}"`), [];
  const block = (s) => page.text.slice(s.start, s.end).trimEnd();
  return [{ start: page.sections[0].start, end: page.text.length, text: `${sorted.map(block).join("\n\n")}\n` }];
}

// `actingUserId` ends its section. It moves only past fields that follow it directly.
function actingUserLast(page, { skip }) {
  if (page.type !== "endpoint") return [];
  const fields = page.fields.filter((f) => f.tag === "ParamField" && f.depth === 0);
  const at = fields.findIndex((f) => f.name === "actingUserId");
  if (at === -1) return [];
  const { start, end } = fields[at];
  const section = page.sections.find((s) => s.start < start && start < s.end);
  const after = fields.slice(at + 1).filter((f) => f.start < (section?.end ?? Infinity));
  if (after.length === 0) return [];
  let last = fields[at];
  for (const f of after) {
    if (page.text.slice(last.end, f.start).trim()) return skip(page, "text between fields, so `actingUserId` isn't moved"), [];
    last = f;
  }
  const pointer = pointerIn(page, section?.start ?? start, section?.end ?? last.end);
  if (pointer) return skip(page, `\`actingUserId\` isn't moved, because the text says "${pointer}"`), [];
  return [{ start, end: after[0].start, text: "" }, insert(last.end, `\n\n${page.text.slice(start, end)}`)];
}

// -- commands ---------------------------------------------------------------------------------

function installCommands(page) {
  return installCommandsIn(page, { codeOnly: true }).flatMap(({ start, text }) =>
    [...text.matchAll(/@sublay\/(?:core|react-js|react-native|expo|node|js)(?![\w/@-])/g)].map((m) =>
      insert(start + m.index + m[0].length, "@beta"),
    ),
  );
}

// -- editing ------------------------------------------------------------------------------------------

function apply(text, edits, rule, what) {
  let out = text;
  for (const { start, end, text: replacement } of edits.toSorted((a, b) => b.start - a.start || b.end - a.end)) {
    out = out.slice(0, start) + replacement + out.slice(end);
  }
  const characters = (s) => [...s.replace(/\s+/g, "")].sort().join("");
  if (rule === "add" && edits.some((e) => e.start !== e.end)) throw new Error(`${what}: replaced text`);
  if (rule === "move" && characters(out) !== characters(text)) throw new Error(`${what}: changed text while moving it`);
  return out;
}

function insert(at, text) {
  return { start: at, end: at, text };
}

/** Inserts a block with a blank line on both sides; without one, `---` would make the line before it a heading. */
function insertBlock(page, at, text) {
  const before = page.text.slice(0, at);
  return insert(at, `${/(^|\n)[ \t]*\n$/.test(before) ? "" : before.endsWith("\n") ? "\n" : "\n\n"}${text}\n\n`);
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
