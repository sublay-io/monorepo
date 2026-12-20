#!/usr/bin/env node
// Fails when docs-tools/baseline.json holds more known failures than another
// version of it. CI compares a pull request with its target branch, so the
// list of known docs problems can only shrink.
//
//   node docs-tools/check-baseline-size.mjs <path to the other baseline.json>

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** How many known failures a baseline holds. */
export function countFailures(baseline) {
  return Object.values(baseline)
    .flatMap((rules) => Object.values(rules))
    .reduce((total, messages) => total + messages.length, 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const read = (path) => countFailures(JSON.parse(readFileSync(path, "utf8")));
  const before = read(process.argv[2]);
  const now = read(join(import.meta.dirname, "baseline.json"));
  console.log(`Known docs failures: ${before} on the target branch, ${now} here.`);
  if (now > before) {
    console.error("The baseline grew. Fix the new docs problems instead of adding them to it.");
    process.exit(1);
  }
}
