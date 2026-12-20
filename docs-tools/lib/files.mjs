// Where the docs pages and this folder's data files are.

import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";

export const TOOLS = resolve(import.meta.dirname, "..");
export const DOCS = resolve(TOOLS, "../docs");

/** Every v8 page's source, by its address (`v8/quick-start`). */
export function loadTexts() {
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
export function address(path) {
  return relative(DOCS, path).split("\\").join("/").replace(/\.mdx$/, "");
}

/** A data file in docs-tools. */
export function readJson(name) {
  return JSON.parse(readFileSync(join(TOOLS, name), "utf8"));
}

export function readDocsJson() {
  return JSON.parse(readFileSync(join(DOCS, "docs.json"), "utf8"));
}
