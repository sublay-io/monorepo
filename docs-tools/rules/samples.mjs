// Typechecks code samples against the SDK source.
//
// A sample that imports from an SDK is a complete file and is checked as it
// is. A fragment on a Node or JS page that only uses `sublay` is checked with
// a client declared for it. The rest need a reader: they are counted, and
// listed with `--fragments`.

import { existsSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { headingOf } from "../lib/pages.mjs";
import { ROOT, entryFile } from "../lib/program.mjs";

const TYPED = new Set(["ts", "tsx", "typescript"]);
const CODE = new Set([...TYPED, "js", "jsx", "javascript"]);
const CLIENT = /\bsublay\s*\./;

/** How each code sample can be checked: `complete`, `wrapped` or `fragment`. */
export function classify(page) {
  return page.fences
    .filter((f) => CODE.has(f.lang))
    .map((fence) => {
      if (!TYPED.has(fence.lang)) return { page, fence, kind: "fragment" };
      const sdk = /\bfrom\s+["'](@sublay\/(?!ui-core)[^"']+)["']/.exec(fence.code)?.[1];
      if (sdk) return { page, fence, kind: "complete", home: homeOf(fence.code, sdk) };
      const client = page.type === "module" && /^v8\/(node|js)-sdk/.exec(page.path)?.[1];
      if (client && CLIENT.test(fence.code) && !/\bimport\b[^(]/.test(fence.code)) {
        return { page, fence, kind: "wrapped", home: client };
      }
      return { page, fence, kind: "fragment" };
    });
}

/** The package whose installed dependencies the sample sees. */
function homeOf(code, sdk) {
  if (/["']expo[-"']|@sublay\/expo/.test(code)) return "expo";
  if (/["']react-native["'/]|@sublay\/react-native/.test(code)) return "react-native";
  return { "@sublay/node": "node", "@sublay/js": "js" }[sdk] ?? "react-js";
}

export function checkSamples(samples, report) {
  const files = new Map();
  samples.forEach((sample, i) => {
    if (sample.kind === "fragment") return;
    const before =
      sample.kind === "wrapped"
        ? `import { SublayClient } from "@sublay/${sample.home}"; declare const sublay: SublayClient;\n`
        : "";
    const path = join(ROOT, "packages", sample.home, `__docs-sample-${i}.tsx`);
    files.set(path, { sample, text: `${before}${sample.fence.code}\nexport {};\n`, offset: before ? 1 : 0 });
  });
  if (files.size === 0) return;
  // What a bundler such as Vite adds for every app.
  const globals = join(ROOT, "packages/react-js/__docs-globals.d.ts");
  files.set(globals, { text: "interface ImportMeta { env: Record<string, string> }\n" });

  const options = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ["lib.es2022.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
    jsx: ts.JsxEmit.ReactJSX,
    types: ["node"],
    strict: true,
    esModuleInterop: true,
    skipLibCheck: true,
    noEmit: true,
    paths: sdkPaths(),
  };
  const host = ts.createCompilerHost(options);
  const { getSourceFile, fileExists, readFile } = host;
  host.fileExists = (file) => files.has(file) || fileExists(file);
  host.readFile = (file) => files.get(file)?.text ?? readFile(file);
  host.getSourceFile = (file, target, ...rest) =>
    files.has(file) ? ts.createSourceFile(file, files.get(file).text, target, true) : getSourceFile(file, target, ...rest);

  const program = ts.createProgram({ rootNames: [...files.keys()], options, host });
  for (const [path, { sample, offset }] of files) {
    if (!sample) continue;
    const source = program.getSourceFile(path);
    const seen = new Set();
    for (const d of [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source)]) {
      if (isExpected(d)) continue;
      const line = source.getLineAndCharacterOfPosition(d.start).line - offset;
      const text = ts.flattenDiagnosticMessageText(d.messageText, " ").split("\n")[0];
      const short = text.length > 200 ? `${text.slice(0, 200)}...` : text;
      const message = `under "${headingOf(sample.page, sample.fence)}": ${short} (TS${d.code})`;
      if (seen.has(message)) continue;
      seen.add(message);
      report(sample.page.path, "sample", message, sample.fence.line + 1 + line);
    }
  }
}

/** A module that isn't ours may not be installed here: the app's own files, another library. */
function isExpected(diagnostic) {
  if (![2307, 2792, 7016].includes(diagnostic.code)) return false;
  return !/'@sublay\/(?!ui-core)/.test(ts.flattenDiagnosticMessageText(diagnostic.messageText, " "));
}

function sdkPaths() {
  const paths = Object.fromEntries(
    ["core", "react-js", "react-native", "expo", "node", "js"].map((dir) => [`@sublay/${dir}`, [entryFile(dir)]]),
  );
  for (const dir of ["react-native", "expo"]) {
    const push = entryFile(dir, "./push");
    if (existsSync(push)) paths[`@sublay/${dir}/push`] = [push];
  }
  return paths;
}
