// Endpoint pages against the server's list of public routes.

import { ALL_ENDPOINTS, allEndpointsPage } from "../lib/all-endpoints.mjs";
import { bodyStart, factsTables } from "../lib/facts.mjs";
import { inputNames } from "../lib/pages.mjs";

export function checkEndpoints({ texts, pages, docsJson, routes, facts, internal, routeOfPage }, report) {
  const pagesOfRoute = new Map(routes.map((r) => [r, []]));

  for (const page of pages.filter((p) => p.type === "endpoint")) {
    const route = routeOfPage(page);
    if (!route) {
      report(page.path, "endpoint-page", `\`api: ${page.front.api}\` isn't a public v8 route`, 1);
      continue;
    }
    pagesOfRoute.get(route).push(page);
    checkTable(page, facts.endpointTable(route), report);
    checkParams(page, route, internal, report);
  }

  for (const [route, found] of pagesOfRoute) {
    const name = `${route.method} ${route.path}`;
    if (found.length === 0 && !internal.has("routes", name)) {
      report("v8/api-reference", "endpoint-page", `no page documents ${name}`);
    }
    for (const page of found.slice(1)) {
      report(page.path, "endpoint-page", `${name} already has a page: ${found[0].path}`, 1);
    }
  }

  if (texts.get(ALL_ENDPOINTS) !== allEndpointsPage({ texts, routes, docsJson })) {
    report(ALL_ENDPOINTS, "all-endpoints", "doesn't match the endpoint pages and the menu: run `pnpm docs:tidy`", 1);
  }
  // Counted on the page itself, so a route the generator leaves out is noticed.
  const listed = [...(texts.get(ALL_ENDPOINTS) ?? "").matchAll(/^\| \[`(\w+ [^`]+)`\]/gm)].map((m) => m[1]);
  for (const { method, path } of routes) {
    const name = `${method} ${path.replace("/v8/:projectId", "")}`;
    const times = listed.filter((l) => l === name).length;
    if (times !== 1) report(ALL_ENDPOINTS, "all-endpoints", `${name} is listed ${times} times, not once`, 1);
  }
}

/** The facts table: first thing in the body, with exactly the generated rows, and only once. */
export function checkTable(page, expected, report) {
  const say = (message, at) => report(page.path, "facts-table", message, page.lineAt(at));
  const label = (row) => row.split("|")[1].replaceAll("*", "").trim();
  const start = bodyStart(page);
  const tables = factsTables(page);
  const first = tables.find((t) => t.start === start);
  for (const table of tables) if (table !== first) say("a second facts table, or one that isn't first in the body", table.start);
  if (!first) return say(`needs the facts table first in the body, starting \`${expected[0]}\``, start);

  const rows = page.body.slice(first.start, first.end).split("\n");
  const wrong = expected.filter((row) => !rows.includes(row));
  for (const row of wrong) say(`${row.startsWith("|---") ? "table" : label(row)} row should be: ${row}`, start);
  // What's left is a row the table shouldn't have, or has twice.
  const allowed = [...expected];
  const replaced = wrong.map(label);
  for (const row of rows) {
    if (allowed.includes(row)) allowed.splice(allowed.indexOf(row), 1);
    else if (replaced.includes(label(row))) replaced.splice(replaced.indexOf(label(row)), 1);
    else say(`unexpected row: ${row}`, start);
  }
  if (wrong.length === 0 && rows.length === expected.length && rows.join() !== expected.join()) {
    say(`rows in the wrong order; the order is ${expected.map(label).filter((l) => !/^-+$/.test(l)).join(", ")}`, start);
  }
}

/** Every input is documented under the place it is sent in, and nothing else is. */
function checkParams(page, route, internal, report) {
  const accepted = new Map();
  for (const name of route.params.path) accepted.set(name, "path");
  for (const name of route.params.query) accepted.set(name, "query");
  for (const name of [...route.params.body, ...(route.params.files ?? [])]) accepted.set(name, "body");

  const documented = new Map();
  for (const f of page.fields) {
    if (f.tag !== "ParamField" || f.depth > 0 || f.place === "header") continue;
    for (const name of inputNames(f)) {
      const place = accepted.get(name);
      if (!place) report(page.path, "params", `\`${name}\` isn't an input of this endpoint`, f.line);
      else if (f.place !== place) report(page.path, "params", `\`${name}\` is sent in the ${place}, not the ${f.place}`, f.line);
      if (place) documented.set(name, f);
    }
  }
  for (const [name, place] of accepted) {
    if (!documented.has(name) && !internal.has("params", `${route.method} ${route.path} ${name}`)) {
      report(page.path, "params", `the ${place} input \`${name}\` isn't documented`, 1);
    }
  }
}
