// Endpoint pages against the server's list of public routes.

import { ALL_ENDPOINTS, allEndpointsPage } from "../lib/all-endpoints.mjs";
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
}

/** The facts table: first thing in the body, with exactly the generated rows. */
export function checkTable(page, expected, report) {
  const lines = page.body.split("\n");
  const first = lines.findIndex((line) => line.trim() && !line.startsWith("import "));
  const label = (row) => row.split("|")[1].replaceAll("*", "").trim();
  if (!lines[first]?.startsWith(`| ${label(expected[0])} |`)) {
    report(page.path, "facts-table", `needs the facts table first in the body, starting \`${expected[0]}\``, first + 1);
    return;
  }
  const end = lines.findIndex((line, i) => i > first && !line.startsWith("|"));
  const rows = lines.slice(first, end);
  for (const row of expected) {
    if (!rows.includes(row)) {
      report(page.path, "facts-table", `${row.startsWith("|---") ? "table" : label(row)} row should be: ${row}`, first + 1);
    }
  }
  for (const [i, row] of rows.entries()) {
    if (!expected.some((e) => label(e) === label(row))) {
      report(page.path, "facts-table", `unexpected row: ${row}`, first + 1 + i);
    }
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
