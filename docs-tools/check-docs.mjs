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
//   --accept-new       with --update-baseline: also put new ones in
//
// baseline.json holds the known failures, by page and rule. It can only shrink:
// a failure that isn't in it fails the run, and so does an entry that no longer
// fails. `--accept-new` is for a new or stricter rule, not for a new mistake. CI reports
// any growth, so the pull request that adds the rule has to say why.
//
// A run over some pages also prints the failures that belong to no page, such as
// an endpoint nobody documented. It stops when sdk-surface.json doesn't match the
// SDK's code (`--no-samples` skips this too).
//
// Exit code 0 when the docs match the baseline exactly, 1 otherwise.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { surfaceChanges } from "./extract-sdk-surface.mjs";
import { compareWithBaseline, updateBaseline } from "./lib/baseline.mjs";
import { createFacts } from "./lib/facts.mjs";
import { TOOLS, address, loadTexts, readDocsJson, readJson } from "./lib/files.mjs";
import { createInternal } from "./lib/internal.mjs";
import { headingOf, parsePage } from "./lib/pages.mjs";
import { checkEndpoints } from "./rules/endpoints.mjs";
import { checkFormat } from "./rules/format.mjs";
import { checkSamples, classify } from "./rules/samples.mjs";
import { checkSdk } from "./rules/sdk.mjs";

// The variable is for the tests.
const BASELINE = process.env.DOCS_BASELINE ?? join(TOOLS, "baseline.json");

/**
 * Runs the rules and returns `{ failures, samples }`. `texts` maps page
 * addresses (`v8/quick-start`) to their source. `isChosen` limits which pages
 * are reported; the rest are still read, for links and "one page per route".
 * Failures that belong to no page are always reported.
 */
export function checkDocs({ texts, docsJson, routes, surface, internal: lists, isChosen = () => true, typecheck = true }) {
  const pages = [...texts].map(([path, text]) => parsePage(path, text));
  const byPath = new Map(pages.map((p) => [p.path, p]));
  const internal = createInternal(lists);
  const byApi = new Map(routes.map((r) => [`${r.method} ${r.path}`, r]));
  const context = {
    texts,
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
    if (isChosen(page) || !texts.has(page)) failures.push({ page, rule, message, line });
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

function main(args) {
  const flags = new Set(args.filter((a) => a.startsWith("--")));
  const known = ["--no-samples", "--fragments", "--all", "--update-baseline", "--accept-new"];
  const unknown = [...flags].filter((f) => !known.includes(f));
  if (unknown.length > 0) return fail(`Unknown option ${unknown.join(", ")}. See the top of docs-tools/check-docs.mjs.`);

  if (flags.has("--accept-new") && !flags.has("--update-baseline")) return fail("`--accept-new` goes with `--update-baseline`.");
  if (!flags.has("--no-samples")) {
    const stale = surfaceChanges();
    if (stale) return fail([`docs-tools/sdk-surface.json is out of date. Run \`pnpm docs:sdk-surface\` and commit it.`, ...stale].join("\n  "));
  }
  const texts = loadTexts();
  const chosen = args.filter((a) => !a.startsWith("--")).map((a) => address(resolve(process.env.INIT_CWD ?? ".", a)));
  for (const path of chosen) {
    if (![...texts.keys()].some((p) => within(p, path))) return fail(`No v8 docs page at docs/${path}`);
  }
  const isChosen = (page) => chosen.length === 0 || chosen.some((path) => within(page, path));
  const typecheck = !flags.has("--no-samples");

  const { failures, samples } = checkDocs({
    texts,
    docsJson: readDocsJson(),
    routes: readJson("v8-routes.json"),
    surface: readJson("sdk-surface.json"),
    internal: readJson("internal.json"),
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
  const inScope = (page, rule) => (isChosen(page) || !texts.has(page)) && (typecheck || rule !== "sample");
  const acceptNew = flags.has("--accept-new");
  if (!existsSync(BASELINE) && !acceptNew) return fail("docs-tools/baseline.json is missing. Get it back from git.");
  const baseline = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, "utf8")) : {};
  const { added, fixed, accepted } = compareWithBaseline(failures, baseline, inScope);
  const isPage = (page) => texts.has(page);

  if (flags.has("--all")) print(accepted, "known", isPage);
  if (!acceptNew) print(added, "new", isPage);
  if (flags.has("--update-baseline")) {
    const everything = chosen.length === 0 && typecheck;
    const { next, message, error } = updateBaseline({ failures, baseline, inScope, acceptNew, everything });
    if (error) return fail(error);
    writeFileSync(BASELINE, `${JSON.stringify(next, null, 1)}\n`);
    console.log(message);
    return 0;
  }
  for (const f of fixed) console.log(`${f.page}  [${f.rule}] no longer fails: ${f.message}`);
  if (fixed.length > 0) {
    console.log(`${fixed.length} baseline entries no longer fail. Run \`pnpm docs:check --update-baseline\` and commit it.`);
  }
  console.log(`${added.length} new failures, ${accepted.length} known ones in the baseline.`);
  return added.length > 0 || fixed.length > 0 ? 1 : 0;
}

function within(page, path) {
  return page === path || page.startsWith(`${path}/`);
}

function print(failures, label, isPage) {
  for (const { page, rule, message, line } of failures) {
    const file = isPage(page) ? `docs/${page}.mdx:${line ?? 1}` : `(no page: ${page})`;
    console.log(`${file}  [${rule}] ${message}${label === "known" ? " (known)" : ""}`);
  }
}

function fail(message) {
  console.error(message);
  return 1;
}

if (import.meta.filename === process.argv[1]) process.exitCode = main(process.argv.slice(2));
