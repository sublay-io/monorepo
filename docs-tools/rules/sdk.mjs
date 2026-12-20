// Hook, provider, Node and JS pages against the exports of the SDK packages.

import { PROVIDER_PAGES } from "../lib/facts.mjs";
import { fieldsIn, inputNames } from "../lib/pages.mjs";
import { checkTable } from "./endpoints.mjs";
import { functionBlocks } from "./format.mjs";

const CORE = "@sublay/core";
// The packages an app installs, in the order the facts table names them.
const APP_PACKAGES = ["@sublay/react-js", "@sublay/react-native", "@sublay/expo"];
// Longer lists of allowed values are given in a table or on a shared page.
const MAX_VALUES = 12;
// Hooks explained in a guide, where they only make sense, instead of on a page of their own.
const GUIDE_HOOKS = { useSublaySelector: "v8/sdk/authentication/multi-account" };

export function checkSdk(context, report) {
  checkReact(context, report);
  for (const dir of ["node", "js"]) checkClient(dir, context, report);
}

// -- hooks, providers and the rest of the React packages ------------------------------

/** Every export of the React packages, with the packages it can be imported from. */
export function reactExports(surface) {
  const found = new Map();
  for (const name of APP_PACKAGES) {
    const { notReexported, replaced, added, subpaths = {} } = surface.packages[name];
    const own = new Map([...replaced, ...added].map((e) => [e.name, e]));
    const inherited = surface.packages[CORE].exports.filter((e) => !notReexported.includes(e.name));
    for (const entry of [...inherited, ...added]) add(own.get(entry.name) ?? entry, name);
    for (const [path, { exports }] of Object.entries(subpaths)) for (const e of exports) add(e, path);
  }
  return found;

  function add(entry, from) {
    if (!found.has(entry.name)) found.set(entry.name, { entry, packages: [] });
    found.get(entry.name).packages.push(from);
  }
}

function checkReact({ pages, byPath, surface, facts, internal }, report) {
  const exports = reactExports(surface);
  const bare = (name) => name.replaceAll("-", "").toLowerCase();
  const hookPages = new Map(pages.filter((p) => p.type === "hook").map((p) => [bare(p.path.split("/").at(-1)), p]));
  const hooks = new Map();
  const allText = pages.map((p) => p.body).join("\n");

  for (const [name, { entry, packages }] of exports) {
    if (entry.kind === "hook") {
      hooks.set(bare(name), name);
      if (internal.has("exports", name)) continue;
      const page = hookPages.get(bare(name));
      const shared = [...hookPages.values()].find((p) => hookHeading(p, name));
      if (page) {
        checkTableRows(page, entry, packages, facts, report);
        checkHook(page, entry, fieldsAbout(page, name, exports), internal, report);
      } else if (shared) {
        checkHook(shared, entry, fieldsAbout(shared, name, exports), internal, report);
      } else if (!new RegExp(`\\b${name}\\b`).test(byPath.get(GUIDE_HOOKS[name])?.body)) {
        report("v8/hooks", "sdk-export", `${name} has no page \`hooks/<area>/use-<name>\`, nor a heading on another hook's page`);
      }
    } else if (entry.kind === "provider") {
      const page = byPath.get(PROVIDER_PAGES[name]);
      if (!page) report("v8/sdk", "sdk-export", `${name} has no guide page in lib/facts.mjs`);
      else checkInputs(page, page.fields, [inputsOf(entry)], { who: name, others: [], internal }, report);
    } else if (!internal.has("exports", name) && !new RegExp(`\\b${name}\\b`).test(allText)) {
      report("v8/sdk", "sdk-export", `${name} (${packages[0]}) isn't mentioned on any page`);
    }
  }
  for (const [slug, page] of hookPages) {
    if (!hooks.has(slug)) report(page.path, "sdk-export", "no package exports this hook", 1);
  }
}

/** The heading that introduces a hook on a page it shares with another one. */
function hookHeading(page, name) {
  return page.headings.find((h) => h.text.replaceAll("`", "") === name);
}

/** The fields about one hook: those under its own heading, or outside every other hook's. */
function fieldsAbout(page, name, exports) {
  const parts = page.headings
    .filter((h) => exports.get(h.text.replaceAll("`", ""))?.entry.kind === "hook")
    .map((h) => ({
      name: h.text.replaceAll("`", ""),
      start: h.start,
      end: page.headings.find((o) => o.start > h.start && o.level <= h.level)?.start ?? page.body.length,
    }));
  const partOf = (f) => parts.findLast((p) => p.start < f.start && f.start < p.end)?.name;
  const ownPage = page.path.split("/").at(-1).replaceAll("-", "") === name.toLowerCase();
  return page.fields.filter((f) => partOf(f) === name || (ownPage && !partOf(f)));
}

function checkTableRows(page, hook, packages, facts, report) {
  if (facts.hookBundles(hook) === null) {
    report(page.path, "facts-table", `which bundles ${hook.name} needs isn't clear from its endpoints: add it to docs-tools/hook-bundles.json`, 1);
  } else {
    checkTable(page, facts.hookTable(hook, packages), report);
  }
}

function checkHook(page, hook, about, internal, report) {
  // The inputs of the hook, and of the function it returns. Functions inside a
  // returned object may have theirs listed too, or explained in the field's text.
  const returned = hook.returns?.function;
  const inner = (hook.returns?.fields ?? []).flatMap((f) => (f.function ? [inputsOf(f.function)] : []));
  const own = [inputsOf(hook), ...(returned ? [inputsOf(returned)] : [])];
  checkInputs(page, about, own, { who: hook.name, others: inner, internal }, report);

  // The fields of a returned object. Other sections may explain the types in it.
  const fields = hook.returns?.fields;
  if (!fields) return;
  const section = page.sections.find((s) => s.standard === "Returns");
  const inReturns = section ? fieldsIn(page, section.start, section.end, "ResponseField") : [];
  const documented = new Set();
  for (const f of about) if (f.tag === "ResponseField") for (const name of inputNames(f)) documented.add(name);
  for (const { name } of fields) {
    if (!documented.has(name)) report(page.path, "returns", `${hook.name} returns \`${name}\`, which isn't documented`, 1);
  }
  for (const f of inReturns.filter((f) => about.includes(f))) {
    for (const name of inputNames(f)) {
      if (!fields.some((r) => r.name === name)) report(page.path, "returns", `${hook.name} doesn't return \`${name}\``, f.line);
    }
  }
}

// -- node and js -------------------------------------------------------------------------

// Module pages that aren't named after their one module.
export const PAGE_MODULES = {
  "spaces-members": ["spaces"],
  "spaces-moderation": ["spaces"],
  search: ["search", "ai"],
  tables: ["table()"],
  "tables-management": ["tables"],
  "push-notifications": ["push"],
};

/** The functions of each module of the Node or JS client, `table()` included. */
export function clientModules(surface, dir) {
  const { modules, client } = surface.packages[`@sublay/${dir}`];
  return { ...modules, ...Object.fromEntries(client.filter((m) => m.accessor).map((m) => [`${m.name}()`, m.accessor])) };
}

function checkClient(dir, { pages, byPath, surface, facts, internal }, report) {
  const sdk = surface.packages[`@sublay/${dir}`];
  const modules = clientModules(surface, dir);
  const methods = sdk.client.filter((method) => !method.accessor);
  const found = new Set();

  for (const page of pages.filter((p) => p.type === "module" && p.path.startsWith(`v8/${dir}-sdk/`))) {
    const name = page.path.split("/").at(-1);
    const own = PAGE_MODULES[name] ?? [name.replace(/-(\w)/g, (_, c) => c.toUpperCase())];
    for (const block of functionBlocks(page)) {
      const module = own.find((m) => modules[m]?.some((f) => f.name === block.name));
      if (!module) {
        report(page.path, "sdk-export", `${block.name}: no such function in ${own.map((m) => `\`${m}\``).join(" or ")}`, block.line);
        continue;
      }
      found.add(`${module}.${block.name}`);
      const entry = modules[module].find((f) => f.name === block.name);
      checkFunction(page, block, entry, { name: `${dir} ${module}.${block.name}`, facts, internal }, report);
    }
  }

  for (const [module, functions] of Object.entries(modules)) {
    for (const { name } of functions) {
      const id = `${module}.${name}`;
      if (!found.has(id) && !internal.has("functions", `${dir} ${id}`)) {
        report(`v8/${dir}-sdk`, "sdk-export", `client.${id} isn't documented`);
      }
    }
  }
  const text = pages.filter((p) => p.path.startsWith(`v8/${dir}-sdk/`)).map((p) => p.body).join("\n");
  const overview = byPath.get(`v8/${dir}-sdk/overview`);
  for (const method of methods) {
    for (const name of overview ? inputsOf(method).keys() : []) {
      if (!new RegExp(`\\b${name}\\b`).test(overview.body) && !internal.has("params", `${dir} ${method.name} ${name}`)) {
        report(overview.path, "params", `${method.name}: the input \`${name}\` isn't mentioned`, 1);
      }
    }
  }
  for (const { name } of [...methods, ...sdk.exports]) {
    if (!new RegExp(`\\b${name}\\b`).test(text) && !internal.has("functions", `${dir} ${name}`)) {
      report(`v8/${dir}-sdk`, "sdk-export", `${name} isn't mentioned on any page`);
    }
  }
}

function checkFunction(page, block, entry, { name, facts, internal }, report) {
  const line = facts.endpointLine(entry);
  if (line && !page.noFences.slice(block.start, block.end).split("\n").includes(line)) {
    report(page.path, "endpoint-line", `${block.name}: should have the line: ${line}`, block.line);
  }
  const fields = page.fields.filter((f) => f.start > block.start && f.start < block.end);
  checkInputs(page, fields, [inputsOf(entry)], { who: name, at: block, others: [], internal }, report);
  checkRequired(page, block, fields, entry, facts, report);
}

/**
 * An input is `required` here when it is on the endpoint's page. Two things
 * differ by design: the SDK's type can require what the server leaves optional
 * (Node's `refreshToken`), and `actingUserId` depends on who calls.
 */
function checkRequired(page, block, fields, entry, facts, report) {
  const [route, ...more] = facts.routesOf(entry);
  const endpoint = route && facts.pageOf(route);
  if (!endpoint || more.length > 0) return;
  const inputs = inputsOf(entry);
  for (const field of fields.filter((f) => f.tag === "ParamField" && f.depth === 0 && f.name !== "actingUserId")) {
    const other = endpoint.fields.find((f) => f.tag === "ParamField" && f.depth === 0 && f.name === field.name);
    if (!other) continue;
    const here = "required" in field.attrs;
    const there = "required" in other.attrs;
    if (here === there || (here && inputs.get(field.name)?.optional === false)) continue;
    report(
      page.path,
      "required",
      `${block.name}: \`${field.name}\` is ${here ? "required here but optional" : "optional here but required"} on ${endpoint.path}`,
      field.line,
    );
  }
}

// -- inputs -----------------------------------------------------------------------------

/** The names a developer passes: an options object's fields, or positional inputs. */
export function inputsOf(entry) {
  const inputs = new Map();
  for (const signature of entry.overloads ?? [entry]) {
    for (const param of signature.params ?? []) {
      // Next to positional inputs, the object can also be documented as one input.
      const object = param.fields && /^(props|params|data|options|config)$/.test(param.name);
      for (const input of object ? param.fields : [param]) {
        // Optional when the whole object is, or when another overload does without it.
        const optional = input.optional || (object && param.optional);
        const known = inputs.get(input.name);
        const whole = object && signature.params.length > 1 ? param.name : undefined;
        inputs.set(input.name, { ...input, optional: optional || Boolean(known?.optional), whole });
      }
    }
  }
  return inputs;
}

/**
 * `sets` are the inputs that must be documented; `others` may be. A field that
 * is in neither is an input that doesn't exist.
 */
function checkInputs(page, fields, sets, { who, at, others, internal }, report) {
  const name = at ? at.name : who;
  const say = (message, line) => report(page.path, "params", `${name}: ${message}`, line ?? at?.line ?? 1);
  const inputs = fields.filter((f) => f.tag === "ParamField" && f.depth === 0);
  const documented = new Map(inputs.flatMap((f) => inputNames(f).map((n) => [n, f])));
  // A positional object can be documented by its fields.
  const parts = [...sets, ...others].flatMap((set) =>
    [...set.values()].flatMap((i) => [i.whole, ...(i.fields ?? []).map((f) => f.name)]),
  );

  for (const [input, field] of documented) {
    if (![...sets, ...others].some((set) => set.has(input)) && !parts.includes(input)) say(`\`${input}\` isn't an input`, field.line);
  }
  for (const input of sets.flatMap((set) => [...set.values()])) {
    if (input.deprecated) continue;
    const field = documented.get(input.name);
    if (!field) {
      const known =
        internal.has("params", `${who} ${input.name}`) ||
        documented.has(input.whole) ||
        input.fields?.some((f) => documented.has(f.name));
      if (!known) say(`the input \`${input.name}\` isn't documented`);
      continue;
    }
    // Only this way round: the server can require what the type leaves optional.
    if (!input.optional && !("required" in field.attrs)) say(`\`${input.name}\` is required`, field.line);
    const missing = unnamedValues(input, field, inputs);
    if (missing.length > 0) {
      report(page.path, "param-values", `${name}: \`${input.name}\` also takes ${missing.map((v) => `"${v}"`).join(", ")}`, field.line);
    }
  }
}

/** The allowed values a field doesn't name. One of a named type can leave them to another field. */
function unnamedValues(input, field, all) {
  const values = (input.values ?? []).filter((v) => typeof v === "string");
  if (values.length > MAX_VALUES) return [];
  const typeOf = (f) => String(f.attrs.type?.code ?? f.attrs.type);
  const missingFrom = (fields) => {
    const text = fields.map((f) => `${typeOf(f)} ${f.content}`).join(" ");
    return values.filter((v) => !new RegExp(`["'\`]${escape(v)}["'\`]`).test(text));
  };
  const shared = /^[A-Z]\w*$/.test(typeOf(field)) ? all.filter((f) => typeOf(f) === typeOf(field)) : [];
  return shared.some((f) => missingFrom([f]).length === 0) ? [] : missingFrom([field]);
}

function escape(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
