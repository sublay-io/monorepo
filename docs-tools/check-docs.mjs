#!/usr/bin/env node
// Checks the v8 docs against docs/STYLE.md, the public route list and the SDK
// packages' exports.
//
//   pnpm docs:check                    everything
//   pnpm docs:check <page or folder>…  only these, such as docs/v8/hooks/chat
//
//   --no-samples       skip typechecking code samples
//   --fragments        list the samples a script can't check, for a reader
//   --all              also print failures that are in the baseline
//   --update-baseline  take fixed failures out of the baseline
//
// baseline.json holds the known failures, by page and rule. It can only shrink:
// a failure that isn't in it fails the run, and so does an entry that no longer
// fails. `--update-baseline` removes entries and never adds any. To start over
// after a rule changes, delete the file and run it.
//
// Exit code 0 when the docs match the baseline exactly, 1 otherwise.

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { compareWithBaseline, group, withoutFixed } from "./lib/baseline.mjs";
import { createFacts } from "./lib/facts.mjs";
import { createInternal } from "./lib/internal.mjs";
import { headingOf, parsePage } from "./lib/pages.mjs";
import { checkEndpoints } from "./rules/endpoints.mjs";
import { checkFormat } from "./rules/format.mjs";
import { checkSamples, classify } from "./rules/samples.mjs";
import { checkSdk } from "./rules/sdk.mjs";

const TOOLS = import.meta.dirname;
const DOCS = resolve(TOOLS, "../docs");
const BASELINE = join(TOOLS, "baseline.json");

/**
 * Runs the rules and returns `{ failures, samples }`. `texts` maps page
 * addresses (`v8/quick-start`) to their source. `isChosen` limits which pages
 * are reported; the rest are still read, for links and "one page per route".
 */
export function checkDocs({ texts, docsJson, routes, surface, internal: lists, isChosen = () => true, typecheck = true }) {
  const pages = [...texts].map(([path, text]) => parsePage(path, text));
  const byPath = new Map(pages.map((p) => [p.path, p]));
  const internal = createInternal(lists);
  const byApi = new Map(routes.map((r) => [`${r.method} ${r.path}`, r]));
  const context = {
    pages,
    byPath,
    docsJson,
    routes,
    surface,
    internal,
    facts: createFacts({ routes, pages }),
    routeOfPage: (page) => byApi.get(page.front.api),
  };

  const failures = [];
  const report = (page, rule, message, line) => {
    if (isChosen(page)) failures.push({ page, rule, message, line });
  };
  checkFormat(context, report);
  checkEndpoints(context, report);
  checkSdk(context, report);
  for (const entry of internal.unused()) {
    report("internal.json", "internal-list", `"${entry}" isn't needed: it is documented or doesn't exist`);
  }
  const samples = pages.filter((p) => isChosen(p.path)).flatMap(classify);
  if (typecheck) checkSamples(samples, report);
  return { failures, samples };
}

function loadTexts() {
  return new Map(
    readdirSync(join(DOCS, "v8"), { recursive: true })
      .filter((file) => file.endsWith(".mdx"))
      .sort()
      .map((file) => {
        const path = join(DOCS, "v8", file);
        return [address(path), readFileSync(path, "utf8")];
      }),
  );
}

/** `docs/v8/quick-start.mdx` -> `v8/quick-start` */
function address(path) {
  return relative(DOCS, path).split("\\").join("/").replace(/\.mdx$/, "");
}

function main(args) {
  const flags = new Set(args.filter((a) => a.startsWith("--")));
  const known = ["--no-samples", "--fragments", "--all", "--update-baseline"];
  const unknown = [...flags].filter((f) => !known.includes(f));
  if (unknown.length > 0) return fail(`Unknown option ${unknown.join(", ")}. See the top of docs-tools/check-docs.mjs.`);

  const texts = loadTexts();
  const chosen = args.filter((a) => !a.startsWith("--")).map((a) => address(resolve(process.env.INIT_CWD ?? ".", a)));
  for (const path of chosen) {
    if (![...texts.keys()].some((p) => within(p, path))) return fail(`No v8 docs page at docs/${path}`);
  }
  const isChosen = (page) => chosen.length === 0 || chosen.some((path) => within(page, path));
  const typecheck = !flags.has("--no-samples");

  const read = (file) => JSON.parse(readFileSync(file, "utf8"));
  const { failures, samples } = checkDocs({
    texts,
    docsJson: read(join(DOCS, "docs.json")),
    routes: read(join(TOOLS, "v8-routes.json")),
    surface: read(join(TOOLS, "sdk-surface.json")),
    internal: read(join(TOOLS, "internal.json")),
    isChosen,
    typecheck,
  });

  if (flags.has("--fragments")) {
    for (const s of samples.filter((s) => s.kind === "fragment")) {
      console.log(`docs/${s.page.path}.mdx:${s.fence.line}  under "${headingOf(s.page, s.fence)}"`);
    }
  }
  const count = (kind) => samples.filter((s) => s.kind === kind).length;
  console.log(
    `${typecheck ? "Typechecked" : "Didn't typecheck"} ${count("complete")} complete samples and ${count("wrapped")} Node/JS calls. ` +
      `${count("fragment")} other samples need a reader (--fragments lists them).`,
  );

  // Only what this run looked at can be compared with the baseline.
  const inScope = (page, rule) => isChosen(page) && (typecheck || rule !== "sample");
  const creating = !existsSync(BASELINE);
  if (creating && flags.has("--update-baseline")) {
    if (chosen.length > 0 || !typecheck) return fail("Create the baseline from a full run.");
    writeFileSync(BASELINE, `${JSON.stringify(group(failures), null, 1)}\n`);
    console.log(`Created docs-tools/baseline.json with ${failures.length} failures.`);
    return 0;
  }
  const baseline = creating ? {} : read(BASELINE);
  const { added, fixed, accepted } = compareWithBaseline(failures, baseline, inScope);

  if (flags.has("--all")) print(accepted, "known");
  print(added, "new");
  if (flags.has("--update-baseline")) {
    writeFileSync(BASELINE, `${JSON.stringify(withoutFixed(baseline, fixed), null, 1)}\n`);
    console.log(`Took ${fixed.length} fixed failures out of the baseline.`);
  } else if (fixed.length > 0) {
    for (const f of fixed) console.log(`${f.page}  [${f.rule}] no longer fails: ${f.message}`);
    console.log(`${fixed.length} baseline entries no longer fail. Run \`pnpm docs:check --update-baseline\` and commit it.`);
  }
  console.log(`${added.length} new failures, ${accepted.length} known ones in the baseline.`);
  return added.length > 0 || (fixed.length > 0 && !flags.has("--update-baseline")) ? 1 : 0;
}

function within(page, path) {
  return page === path || page.startsWith(`${path}/`);
}

function print(failures, label) {
  for (const { page, rule, message, line } of failures) {
    const file = page.startsWith("v8/") && line ? `docs/${page}.mdx:${line}` : page;
    console.log(`${file}  [${rule}] ${message}${label === "known" ? " (known)" : ""}`);
  }
}

function fail(message) {
  console.error(message);
  return 1;
}

if (import.meta.filename === process.argv[1]) process.exitCode = main(process.argv.slice(2));
