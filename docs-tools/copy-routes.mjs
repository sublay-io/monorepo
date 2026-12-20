#!/usr/bin/env node
// Copies the server's generated list of public v8 routes into this repo, for
// the docs checks to compare endpoint pages against.
//
//   pnpm docs:routes <path to the server's docs/v8-routes.json>

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const source = process.argv[2];
if (!source) {
  console.error("Usage: pnpm docs:routes <path to the server's docs/v8-routes.json>");
  process.exit(1);
}
const text = readFileSync(source, "utf8");
const routes = JSON.parse(text);
if (!Array.isArray(routes) || routes.length === 0 || !routes.every((r) => r.method && r.path && r.params)) {
  console.error(`${source} is not a route list.`);
  process.exit(1);
}
writeFileSync(join(import.meta.dirname, "v8-routes.json"), text);
console.log(`Copied ${routes.length} routes to docs-tools/v8-routes.json`);
