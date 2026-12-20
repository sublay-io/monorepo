#!/usr/bin/env node
// Fails when docs-tools/baseline.json holds more known failures than another
// version of it, and lists every entry that is new. CI compares a pull request
// with the commit it merges into, so the list of known docs problems shrinks.
//
// The one expected failure is a pull request that adds or tightens a rule and
// records what it finds with `--accept-new`: its description says so.
//
//   node docs-tools/check-baseline-size.mjs <path to the other baseline.json>

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Every known failure in a baseline, as one line of text each. */
export function listFailures(baseline) {
  return Object.entries(baseline).flatMap(([page, rules]) =>
    Object.entries(rules).flatMap(([rule, messages]) => messages.map((m) => `${page}  [${rule}] ${m}`)),
  );
}

/** The failures in `now` that `before` doesn't have, repeats included. */
export function addedFailures(before, now) {
  const left = new Map();
  for (const line of listFailures(before)) left.set(line, (left.get(line) ?? 0) + 1);
  return listFailures(now).filter((line) => {
    const count = left.get(line) ?? 0;
    left.set(line, count - 1);
    return count <= 0;
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const read = (path) => JSON.parse(readFileSync(path, "utf8"));
  const before = read(process.argv[2]);
  const now = read(join(import.meta.dirname, "baseline.json"));
  const counts = [before, now].map((b) => listFailures(b).length);
  console.log(`Known docs failures: ${counts[0]} on the target branch, ${counts[1]} here.`);
  const added = addedFailures(before, now);
  if (added.length > 0) console.log(`New in the baseline:\n${added.join("\n")}`);
  if (counts[1] > counts[0]) {
    console.error(
      "The baseline grew. Fix the new docs problems instead of adding them to it. " +
        "If this pull request adds or tightens a rule, say so in its description: then this failure is expected.",
    );
    process.exit(1);
  }
}
