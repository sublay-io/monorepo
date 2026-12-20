#!/usr/bin/env node
// Lists the public surface of every SDK package, read from source with the
// TypeScript compiler, for the docs checks to compare pages against.
//
//   pnpm docs:sdk-surface         write docs-tools/sdk-surface.json
//   pnpm docs:sdk-surface:check   fail if that file is out of date
//
// Format, per package:
//
// - core: `exports` (every run-time export) and `types` (names only).
// - react-js, react-native, expo: these re-export core, so only what differs is
//   listed: `added`, `replaced` (same name, own version, with
//   `inputsDifferFromCore`), `notReexported`, and `subpaths` for extra entry
//   points such as `@sublay/expo/push`. `counts` covers core's exports too.
// - node, js: `modules` (`client.comments.createComment` is
//   modules.comments -> createComment; the bound client parameter is left out)
//   and `client` (methods of SublayClient itself; `table()` lists the row
//   functions it returns under `accessor`).
//
// An input (`params`, and `fields` inside one) has `name`, `optional` and
// `type`, plus where they apply: `values` (the allowed literals), `fields` (the
// names inside an object, or inside an array's items) and `variants` (for a
// union of objects: which fields go together). `fields` is left out for a stored
// record such as an entity, which has a data model page. A destructured
// parameter is called `props`.
//
// `returns.function` is the function a hook returns. `returns.fields` is, for a
// hook, the returned object's fields with the inputs of any functions among
// them; for other functions, only the field names of the awaited result.
// `overloads` replaces `params` and `returns` where there are several.
//
// `endpoints.status` is `resolved`, `none` (makes no REST request; it may still
// read state or use the chat socket) or `unresolved`. `calls` covers what the
// hook requests on mount and through the functions it returns, not the token
// refresh any request can trigger. Path param names are the SDK's own variable
// names, so match them to the server's route list by position. `via` names an
// exported hook a call goes through. `viaProvider` marks a hook that only reads
// a context: the calls are the ones its provider makes.
//
// `bundles` is on the hooks whose endpoints don't answer which bundles they
// need: those that call none, and those whose endpoints need different ones.
// It comes from hook-bundles.json, written by hand.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { createEndpointFinder, functionNode } from "./lib/endpoints.mjs";
import { ROOT, entryFile, isSdkSource, loadProgram, sourcePath } from "./lib/program.mjs";
import { createShapes } from "./lib/shapes.mjs";
import { formatJson } from "./lib/format-json.mjs";

const OUTPUT = join(ROOT, "docs-tools/sdk-surface.json");

const HOOK_BUNDLES = join(ROOT, "docs-tools/hook-bundles.json");

const CORE = "core";
const PLATFORMS = ["react-js", "react-native", "expo"];
const CLIENTS = ["node", "js"];

export function extractSurface() {
  const entries = Object.fromEntries(
    [CORE, ...PLATFORMS, ...CLIENTS].map((dir) => [dir, entryPoints(dir)]),
  );
  const { program, checker } = loadProgram(
    Object.entries(entries).flatMap(([dir, list]) => list.map((entry) => entryFile(dir, entry))),
  );
  const shapes = createShapes(checker);
  const endpointsOf = createEndpointFinder(program, checker);

  const coreExports = exportsOf(CORE);
  // Exported functions by their node, so a hook that fetches through another
  // exported hook can say so.
  const exportedNames = new Map();
  for (const dir of [CORE, ...PLATFORMS]) {
    for (const [name, symbol] of exportsOf(dir)) {
      const fn = symbol.valueDeclaration && functionNode(symbol.valueDeclaration);
      if (fn && !exportedNames.has(fn)) exportedNames.set(fn, name);
    }
  }

  const packages = {};
  const core = describeExports(coreExports);
  packages["@sublay/core"] = { counts: count(core.exports), ...core };
  for (const dir of PLATFORMS) packages[`@sublay/${dir}`] = describePlatform(dir);
  for (const dir of CLIENTS) packages[`@sublay/${dir}`] = describeClient(dir);
  addBundles(packages, JSON.parse(readFileSync(HOOK_BUNDLES, "utf8")));
  return {
    note: "Generated from packages/*/src by `pnpm docs:sdk-surface`. Don't edit by hand.",
    packages,
  };

  // -- react family ------------------------------------------------------------

  function exportsOf(dir, entry = ".") {
    const module = checker.getSymbolAtLocation(program.getSourceFile(entryFile(dir, entry)));
    return new Map(
      checker
        .getExportsOfModule(module)
        .map((symbol) => [symbol.name, resolveAlias(symbol)])
        .sort(([a], [b]) => compare(a, b)),
    );
  }

  function describeExports(symbols) {
    const exports = [];
    const types = [];
    for (const [name, symbol] of symbols) {
      if (isValue(symbol)) exports.push(describeValue(name, symbol));
      else types.push(name);
    }
    return { exports, types };
  }

  function describeValue(name, symbol) {
    const declaration = symbol.valueDeclaration;
    const type = checker.getTypeOfSymbol(symbol);
    const calls = type.getCallSignatures();
    const kind = kindOf(name, type, calls);
    const entry = { name, kind, source: sourcePath(declaration.getSourceFile()) };
    if (kind === "constant" || kind === "class") return { ...entry, type: shapes.typeText(type) };
    Object.assign(entry, shapes.signatures(calls, { deep: kind === "hook" }));
    if (kind === "provider") delete entry.returns;
    if (kind !== "action") {
      // A value with no function of its own (`useSublaySelector`) is a typed
      // library function, which calls nothing of ours.
      const fn = functionNode(declaration);
      entry.endpoints = fn ? endpointsOf(fn, exportedNames) : { status: "none", calls: [] };
    }
    return entry;
  }

  function kindOf(name, type, calls) {
    if (type.getConstructSignatures().length > 0) return "class";
    if (calls.length === 0) return "constant";
    if (/^use[A-Z]/.test(name)) return "hook";
    if (/Provider$/.test(name)) return "provider";
    if (type.getProperty("typePrefix")) return "thunk";
    if (type.getProperty("type") && type.getProperty("match")) return "action";
    return "function";
  }

  /** A platform package: what it adds to core's exports, and what it replaces. */
  function describePlatform(dir) {
    const symbols = exportsOf(dir);
    const own = new Map();
    const replaced = [];
    for (const [name, symbol] of symbols) {
      const inCore = coreExports.get(name);
      if (inCore === symbol) continue;
      if (!inCore) {
        own.set(name, symbol);
        continue;
      }
      const entry = describeValue(name, symbol);
      replaced.push({ ...entry, inputsDifferFromCore: inputDifferences(name, entry) });
    }
    const added = describeExports(own);
    const subpaths = Object.fromEntries(
      entries[dir]
        .filter((entry) => entry !== ".")
        .map((entry) => [`@sublay/${dir}${entry.slice(1)}`, describeExports(exportsOf(dir, entry))]),
    );
    const all = describeExports(symbols).exports;
    return {
      counts: count(all),
      reexports: "@sublay/core",
      notReexported: [...coreExports.keys()].filter((name) => !symbols.has(name)),
      replaced,
      added: added.exports,
      addedTypes: added.types,
      ...(Object.keys(subpaths).length > 0 && { subpaths }),
    };
  }

  function inputDifferences(name, entry) {
    const inputs = (e) =>
      new Map((e.params ?? []).flatMap((p) => p.fields ?? [p]).map((f) => [f.name, JSON.stringify(f)]));
    const [theirs, ours] = [inputs(core.exports.find((e) => e.name === name)), inputs(entry)];
    const names = new Set([...theirs.keys(), ...ours.keys()]);
    return [...names].filter((n) => theirs.get(n) !== ours.get(n)).sort();
  }

  // -- node and js -------------------------------------------------------------

  function describeClient(dir) {
    const symbols = exportsOf(dir);
    const client = symbols.get("SublayClient").valueDeclaration;
    const modules = {};
    const methods = [];
    for (const member of client.members) {
      const flags = ts.getCombinedModifierFlags(member);
      if (flags & ts.ModifierFlags.Private || !member.name) continue;
      const name = member.name.getText();
      if (ts.isPropertyDeclaration(member)) {
        modules[name] = describeModule(member);
      } else if (ts.isMethodDeclaration(member)) {
        const type = checker.getTypeAtLocation(member);
        const entry = { name, ...shapes.signatures(type.getCallSignatures()) };
        if (flags & ts.ModifierFlags.Static) entry.static = true;
        entry.endpoints = endpointsOf(member);
        const accessor = describeAccessor(member);
        if (accessor) {
          // `client.table("Events").find(...)`: the calls are the accessor's.
          entry.endpoints = { status: "none", calls: [] };
          entry.accessor = accessor;
        }
        methods.push(entry);
      }
    }
    const sorted = Object.fromEntries(Object.entries(modules).sort(([a], [b]) => compare(a, b)));
    const rest = new Map([...symbols].filter(([name]) => name !== "SublayClient"));
    const other = describeExports(rest);
    const functions = Object.values(modules).reduce((sum, m) => sum + m.length, 0);
    return {
      counts: {
        modules: Object.keys(modules).length,
        functions,
        tableFunctions: methods.flatMap((m) => m.accessor ?? []).length,
        clientMethods: methods.length,
      },
      client: methods.sort((a, b) => compare(a.name, b.name)),
      modules: sorted,
      exports: other.exports,
      types: other.types,
    };
  }

  /** `public comments: BoundModule<typeof Comments>`: each function, without its client parameter. */
  function describeModule(property) {
    const query = property.type?.typeArguments?.[0];
    if (!query || !ts.isTypeQueryNode(query)) {
      throw new Error(`${property.getText()}: expected BoundModule<typeof Module>`);
    }
    const module = resolveAlias(checker.getSymbolAtLocation(query.exprName));
    return checker
      .getExportsOfModule(module)
      .filter((symbol) => isValue(resolveAlias(symbol)))
      .map((symbol) => describeModuleFunction(symbol.name, resolveAlias(symbol)))
      .sort((a, b) => compare(a.name, b.name));
  }

  function describeModuleFunction(name, symbol) {
    const declaration = symbol.valueDeclaration;
    const calls = checker.getTypeOfSymbol(symbol).getCallSignatures();
    if (calls.length === 0) throw new Error(`Module export ${name} is not a function`);
    return {
      name,
      source: sourcePath(declaration.getSourceFile()),
      ...shapes.signatures(calls, { skipParams: 1 }),
      endpoints: endpointsOf(functionNode(declaration)),
    };
  }

  /** The functions on the object a client method returns from a factory, or null. */
  function describeAccessor(method) {
    const signature = checker.getSignatureFromDeclaration(method);
    const type = checker.getReturnTypeOfSignature(signature);
    const members = checker.getPropertiesOfType(type).filter(shapes.isOwnSymbol);
    const result = method.body?.statements.find(ts.isReturnStatement)?.expression;
    if (members.length === 0 || !result || !ts.isCallExpression(result)) return null;
    const factory = functionNode(
      resolveAlias(checker.getSymbolAtLocation(result.expression)).valueDeclaration,
    );
    const object = factory.body.statements.find(ts.isReturnStatement).expression;
    return members
      .map((member) => {
        const value = object.properties.find((p) => p.name.getText() === member.name).initializer;
        return {
          name: member.name,
          source: sourcePath(value.getSourceFile()),
          ...shapes.signatures(checker.getTypeOfSymbol(member).getCallSignatures()),
          endpoints: endpointsOf(value),
        };
      })
      .sort((a, b) => compare(a.name, b.name));
  }

  function resolveAlias(symbol) {
    return symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  }

  /** Whether an export exists at run time. */
  function isValue(symbol) {
    if (symbol.flags & ts.SymbolFlags.ValueModule) {
      return checker.getExportsOfModule(symbol).some((s) => isValue(resolveAlias(s)));
    }
    return Boolean(symbol.flags & ts.SymbolFlags.Value);
  }
}

/** Puts the hand-written bundles on their hooks. An entry without a hook is an error. */
export function addBundles(packages, hookBundles) {
  const exports = Object.values(packages).flatMap((p) => [...(p.exports ?? []), ...(p.added ?? [])]);
  const hooks = new Map(exports.filter((e) => e.kind === "hook").map((e) => [e.name, e]));
  for (const [name, { bundles, reason }] of Object.entries(hookBundles)) {
    if (!hooks.has(name)) {
      throw new Error(`hook-bundles.json lists ${name}, which no package exports. Remove or rename the entry.`);
    }
    if (!Array.isArray(bundles) || !reason) {
      throw new Error(`hook-bundles.json: ${name} needs \`bundles\` (a list) and a \`reason\`.`);
    }
    hooks.get(name).bundles = bundles;
  }
}

/** The entry points a package publishes: `["."]`, or `[".", "./push"]`. */
function entryPoints(dir) {
  const { exports } = JSON.parse(readFileSync(join(ROOT, "packages", dir, "package.json"), "utf8"));
  return Object.keys(exports ?? { ".": null })
    .filter((key) => key !== "./package.json")
    .sort();
}

function count(exports) {
  const of = (kind) => exports.filter((e) => e.kind === kind).length;
  const endpoints = (status) =>
    exports.filter((e) => e.kind === "hook" && e.endpoints?.status === status).length;
  return {
    hooks: of("hook"),
    providers: of("provider"),
    functions: of("function"),
    otherValues: exports.length - of("hook") - of("provider") - of("function"),
    hookEndpoints: {
      resolved: endpoints("resolved"),
      none: endpoints("none"),
      unresolved: endpoints("unresolved"),
    },
  };
}

/** The entries that differ between two versions of the file, for the check's message. */
function changedEntries(before, after) {
  const entries = (text) => {
    const found = new Map();
    (function walk(value, path) {
      if (!value || typeof value !== "object") return;
      if (value.name && (value.endpoints || value.kind)) {
        found.set(`${path} ${value.name}`, JSON.stringify(value));
        return;
      }
      for (const [key, child] of Object.entries(value)) {
        walk(child, Array.isArray(value) ? path : [path, key].filter(Boolean).join(" "));
      }
    })(JSON.parse(text).packages, "");
    return found;
  };
  let old;
  try {
    old = entries(before);
  } catch {
    return [];
  }
  const now = entries(after);
  return [...new Set([...old.keys(), ...now.keys()])].filter((k) => old.get(k) !== now.get(k)).sort();
}

function compare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** What differs between a version of the file and the SDK's code, or null when nothing does. */
export function surfaceChanges(current = existsSync(OUTPUT) ? readFileSync(OUTPUT, "utf8") : "") {
  const text = formatJson(extractSurface());
  return current === text ? null : changedEntries(current, text);
}

if (import.meta.filename === process.argv[1]) {
  if (process.argv.includes("--check")) {
    const changes = surfaceChanges();
    if (changes) {
      console.error("docs-tools/sdk-surface.json is out of date. Run `pnpm docs:sdk-surface` and commit it.");
      for (const name of changes) console.error(`  ${name}`);
      process.exit(1);
    }
    console.log("docs-tools/sdk-surface.json is up to date.");
  } else {
    writeFileSync(OUTPUT, formatJson(extractSurface()));
    console.log("Wrote docs-tools/sdk-surface.json");
  }
}
