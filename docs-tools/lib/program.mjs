// Loads every SDK package's source as one TypeScript program.

import { existsSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const SDK_DIRS = ["core", "react-js", "react-native", "expo", "node", "js"];

/** The source file behind one entry point of a package (`"."` or `"./push"`). */
export function entryFile(dir, entry = ".") {
  const base = entry === "." ? "index" : entry.slice(2);
  for (const ext of [".ts", ".tsx"]) {
    const file = join(ROOT, "packages", dir, "src", base + ext);
    if (existsSync(file)) return file;
  }
  throw new Error(`packages/${dir}: no source file for entry point "${entry}"`);
}

/**
 * @param {string[]} rootNames absolute paths of the files to start from
 * @returns {{ program: ts.Program, checker: ts.TypeChecker }}
 */
export function loadProgram(rootNames) {
  const program = ts.createProgram({
    rootNames,
    options: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      lib: ["lib.es2020.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
      jsx: ts.JsxEmit.ReactJSX,
      types: ["node"],
      strict: true,
      esModuleInterop: true,
      skipLibCheck: true,
      noEmit: true,
      // Union members print in an order that doesn't depend on which file was
      // checked first, so an unrelated edit can't reorder the output.
      stableTypeOrdering: true,
      // Source, never a build: `dist` can be stale or missing.
      paths: Object.fromEntries(
        SDK_DIRS.map((dir) => [`@sublay/${dir}`, [entryFile(dir)]]),
      ),
    },
  });

  // A module that doesn't resolve turns its types into `any` without a word.
  const missing = [];
  for (const file of program.getSourceFiles()) {
    if (!isSdkSource(file)) continue;
    for (const diagnostic of program.getSemanticDiagnostics(file)) {
      if ([2307, 2792, 7016].includes(diagnostic.code)) {
        missing.push(
          `${sourcePath(file)}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, " ")}`,
        );
      }
    }
  }
  if (missing.length > 0) {
    throw new Error(
      `Some imports don't resolve, so types would be wrong. Run \`pnpm install\` first.\n${missing.join("\n")}`,
    );
  }
  return { program, checker: program.getTypeChecker() };
}

/** Repo-relative path with forward slashes. */
export function sourcePath(file) {
  return relative(ROOT, file.fileName).split(sep).join("/");
}

/** Whether a file is one of the SDKs' own source files (not a dependency). */
export function isSdkSource(file) {
  return /^packages\/[^/]+\/src\//.test(sourcePath(file));
}
