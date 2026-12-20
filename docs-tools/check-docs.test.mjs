// Each test starts from the fixture pages, which pass every rule, and breaks
// one thing. Run with `pnpm docs:test`.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { checkDocs } from "./check-docs.mjs";
import { addBundles, surfaceChanges } from "./extract-sdk-surface.mjs";
import { ALL_ENDPOINTS, allEndpointsPage } from "./lib/all-endpoints.mjs";
import { compareWithBaseline, group, updateBaseline, withoutFixed } from "./lib/baseline.mjs";

const FIXTURES = join(import.meta.dirname, "fixtures");

const ENDPOINT = "v8/api-reference/notes/create-note";
const HOOK = "v8/hooks/notes/use-create-note";
const STATE_HOOK = "v8/hooks/notes/use-note";
const NODE = "v8/node-sdk/notes";
const JS = "v8/js-sdk/notes";
const MODEL = "v8/data-models/note";
const GUIDE = "v8/sdk/spaces/provider-and-hook";
const COMPONENT = "v8/components/components/notes/props-api";

/** A small version of everything the checker reads. */
function project() {
  const texts = new Map(
    readdirSync(FIXTURES, { recursive: true })
      .filter((f) => f.endsWith(".mdx"))
      .map((f) => [f.replace(/\.mdx$/, ""), readFileSync(join(FIXTURES, f), "utf8")]),
  );
  const call = { method: "POST", path: "/v8/:projectId/spaces/:id/notes" };
  const create = { status: "resolved", calls: [call] };
  const none = { status: "none", calls: [] };
  const spaceId = { name: "spaceId", optional: false, type: "string" };
  const props = (...fields) => [{ name: "props", optional: false, type: "Props", fields }];
  const platform = () => ({ notReexported: [], replaced: [], added: [] });
  const client = (...params) => ({
    client: [{ name: "init", params: [{ name: "config", optional: false, type: "Config", fields: params }] }],
    modules: {
      notes: [
        { name: "createNote", params: props(spaceId), endpoints: create },
        { name: "deleteNote", params: [], endpoints: none },
      ],
    },
    exports: [],
  });
  return {
    texts,
    docsJson: {
      navigation: { versions: [{ version: "8.0.0", tabs: [{ groups: [{ group: "Pages", pages: [...texts.keys(), ALL_ENDPOINTS] }] }] }] },
      redirects: [{ source: "/v8/old-page", destination: "/v8/bundles" }],
    },
    routes: [
      {
        method: "POST",
        path: "/v8/:projectId/spaces/:spaceId/notes",
        signIn: "required",
        bundles: ["spaces"],
        rateLimits: [{ requests: 10, minutes: 1 }],
        params: { path: ["spaceId"], query: [], body: ["text", "actingUserId"] },
      },
    ],
    surface: {
      packages: {
        "@sublay/core": {
          exports: [
            {
              name: "useCreateNote",
              kind: "hook",
              params: [],
              returns: {
                function: {
                  params: props(spaceId, { name: "color", optional: true, type: "Color", values: ["blue", "red"] }),
                },
              },
              endpoints: create,
            },
            {
              name: "useNote",
              kind: "hook",
              params: [],
              returns: { fields: [{ name: "note" }] },
              bundles: ["spaces"],
              endpoints: { ...create, viaProvider: ["SpaceProvider"] },
            },
            { name: "SpaceProvider", kind: "provider", params: props(spaceId), endpoints: create },
          ],
        },
        "@sublay/react-js": platform(),
        "@sublay/react-native": platform(),
        "@sublay/expo": platform(),
        "@sublay/node": client({ name: "projectId" }),
        "@sublay/js": client({ name: "projectId" }),
      },
    },
    internal: {},
  };
}

function run(input, options) {
  // Written last, like the script does, so it follows whatever a test changed.
  input.texts.set(ALL_ENDPOINTS, allEndpointsPage(input));
  return checkDocs({ ...input, typecheck: false, ...options }).failures;
}

/** Leaves out the list of endpoints, where a route without exactly one page always fails. */
function withoutList(failures) {
  return failures.filter((f) => f.rule !== "all-endpoints");
}

/** Replaces text on one page, then expects only the given rule to fail, saying `message`. */
function breaks(page, from, to, rule, message, options) {
  const input = project();
  const text = input.texts.get(page);
  assert.ok(from instanceof RegExp ? from.test(text) : text.includes(from), `fixture ${page} has no "${from}"`);
  input.texts.set(page, text.replace(from, to));
  expect(run(input, options), page, rule, message);
}

function expect(failures, page, rule, message) {
  const shown = failures.map((f) => `${f.page} [${f.rule}] ${f.message}`).join("\n");
  assert.ok(failures.length > 0, "nothing failed");
  assert.deepEqual([...new Set(failures.map((f) => f.rule))], [rule], shown);
  assert.ok(failures.some((f) => f.page === page && f.message.includes(message)), shown);
}

test("the fixture pages pass, samples included", () => {
  const input = project();
  input.texts.set(ALL_ENDPOINTS, allEndpointsPage(input));
  const { failures, samples } = checkDocs(input);
  assert.deepEqual(failures, []);
  assert.deepEqual(samples.map((s) => s.kind).sort(), ["complete", "wrapped", "wrapped", "wrapped", "wrapped"]);
});

// [what breaks, page, text, replacement, rule, part of the message]
const CASES = [
  // format
  ["no description", MODEL, 'description: "A note in a space"', "", "frontmatter", "needs a `description`"],
  ["a period after the description", MODEL, "in a space", "in a space.", "frontmatter", "ends with a period"],
  ["no hook icon", HOOK, 'icon: "plug"', "", "frontmatter", "icon"],
  ["a Get title", ENDPOINT, '"Create Note"', '"Get Note"', "title", 'use "Fetch"'],
  ["an endpoint title in sentence case", ENDPOINT, '"Create Note"', '"Create note"', "title", 'capitalise "note"'],
  ["a hook title in title case", HOOK, '"Create note"', '"Create Note"', "title", 'lowercase "Note"'],
  ["a lowercase heading", GUIDE, "## Provider Props", "## Provider props", "heading", 'capitalise "props"'],
  ["a top-level heading", GUIDE, "## Provider Props", "# Provider Props", "heading", "no `#` heading"],
  ["a repeated title", GUIDE, "## Provider Props", "## Space Provider", "heading", "repeats"],
  ["a missing section", HOOK, "## Overview\n", "", "section-missing", "`## Overview`"],
  ["no properties table", MODEL, "## Properties", "## Details", "section-missing", "`## Properties`", { only: MODEL }],
  ["no opening paragraph", "v8/bundles", "Bundles add features.\n", "", "section-missing", "opening paragraph"],
  ["a section out of order", ENDPOINT, "## Path Parameters", "## Response Notes\n\nText.\n\n## Path Parameters", "section-order", "comes before"],
  ["a section twice", HOOK, "## Returns", "## Overview\n\nAgain.\n\n## Returns", "section-order", "twice"],
  ["a section with another name", ENDPOINT, "## Body Parameters", "## Body", "section-name", "should be `## Body Parameters`"],
  ["a section the page type doesn't have", COMPONENT, "## Required Props", "## Use Cases\n\nMany.\n\n## Required Props", "section-unknown", "Use Cases"],
  ["a Related list", MODEL, "## See Also", "## Related", "see-also", "Related"],
  ["an inline see also", MODEL, "A note. Needs", "See also: notes. Needs", "see-also", "inline"],
  ["prose under See Also", MODEL, "- [Create", "[Create", "see-also", "bullet list"],
  ["a divider", GUIDE, "## Provider Props", "---\n\n## Provider Props", "divider", "---"],
  ["community", GUIDE, "loads a space.", "loads a community.", "word", 'say "space"'],
  ["post as a noun", GUIDE, "loads a space.", "loads a post.", "word", 'say "entity"'],
  ["a key that isn't public", GUIDE, "loads a space.", "needs a master key.", "word", "not part of the API"],
  ["a dashboard route", MODEL, "`id`", "`/v8/dashboard/notes`", "word", "not part of the API"],
  ["changelog wording", GUIDE, "loads a space.", "now supports spaces.", "word", "not what changed"],
  ["an `optional` attribute", GUIDE, 'type="string" required', 'type="string" optional required', "field", "drop `optional`"],
  ["a field without a type", GUIDE, ' type="string" required', " required", "field", "needs a `type`"],
  ["two inputs in one field", HOOK, 'body="spaceId"', 'body="spaceId, color"', "field", "one field per input"],
  ["`path` outside an endpoint page", HOOK, 'body="spaceId"', 'path="spaceId"', "field", "name it with `body`"],
  ["a quoted number default", HOOK, 'default="red"', 'default="10"', "field", "default={10}"],
  ["inner quotes in a default", HOOK, 'default="red"', "default='\"red\"'", "field", "without inner quotes"],
  ["a Date in a response", STATE_HOOK, 'type="Note | null"', 'type="Date"', "field", "`string`"],
  ["a link to another version", MODEL, "/v8/api-reference/notes/create-note", "/v6/notes", "link", "start with `/v8/`"],
  ["a link to no page", MODEL, "/v8/api-reference/notes/create-note", "/v8/nothing", "link", "no such page"],
  ["a link to a moved page", MODEL, "/v8/api-reference/notes/create-note", "/v8/old-page", "link", "moved"],
  ["a link to no heading", ENDPOINT, "note#properties", "note#nothing", "link", "no such heading"],
  ["a single-quoted link title", MODEL, "/v8/api-reference/notes/create-note)", "/v6/notes 'Notes')", "link", "/v6/notes: links start"],
  ["a reference link", MODEL, "A note.", "A note.\n\n[old]: /v6/notes\n", "link", "/v6/notes: links start"],
  ["a link in a JSX expression", MODEL, "A note.", 'A <a href={"/v6/notes"}>note</a>.', "link", "/v6/notes: links start"],
  ["a key that isn't public, in code", NODE, "const ready", "const MASTER_KEYS = 1;\nconst ready", "word", '"MASTER_KEY'],
  ["a v7 address in code", ENDPOINT, '{ "id": "1" }', '{ "id": "https://api.sublay.io/v7/x" }', "word", "v8 addresses"],
  ["a key that isn't public, over two lines", GUIDE, "loads a space.", "needs a master\nkey.", "word", '"master key"'],
  ["a key that isn't public, with markup", GUIDE, "loads a space.", "needs a **master** <b>key</b>.", "word", "not part of the API"],
  ["a key that isn't public, by a longer name", GUIDE, "loads a space.", "needs a master API key.", "word", '"master API key"'],
  ["a v7 base address", ENDPOINT, '{ "id": "1" }', '{ "id": "https://api.sublay.io/v7" }', "word", "v8 addresses"],
  ["a dashboard address in code", NODE, "const ready", 'fetch("https://api.sublay.io/dashboard/projects");\nconst ready', "word", "not part of the API"],
  ["an internal request in code", ENDPOINT, "```json", "```http\nPOST /internal/notes\n```\n\n```json", "word", "not part of the API"],
  ["an internal address after a variable", NODE, "const ready", "const API = 1;\nfetch(`${API}/internal/notes`);\nconst ready", "word", "not part of the API"],
  ["an internal address", GUIDE, "loads a space.", "calls `/v8/internal/x`.", "word", "not part of the API"],
  ["an input documented twice", ENDPOINT, '<ParamField body="actingUserId"', '<ParamField body="text" type="string" required>\n  Again.\n</ParamField>\n\n<ParamField body="actingUserId"', "field", "`text`: documented twice"],
  ["an install over two lines", "v8/node-sdk/overview", "@sublay/node@beta", "\\\n  @sublay/node", "install", "`@beta`"],
  ["an install with a space after the backslash", "v8/node-sdk/overview", "@sublay/node@beta", "\\ \n  @sublay/node", "install", "`@beta`"],
  ["an install into a pnpm workspace", "v8/node-sdk/overview", "npm install @sublay/node@beta", "pnpm --filter web add @sublay/node", "install", "`@beta`"],
  ["an install into a yarn workspace", "v8/node-sdk/overview", "npm install @sublay/node@beta", "yarn workspace web add @sublay/node", "install", "`@beta`"],
  ["an install in a sentence", GUIDE, "loads a space.", "needs npm install --save @sublay/node first.", "install", "`@beta`"],
  ["an install in a bullet", GUIDE, "loads a space.", "loads a space.\n\n* Run `npm install axios @sublay/node`.", "install", "`@beta`"],
  ["an install after bold text", GUIDE, "loads a space.", "loads a space.\n\n1. **Install** it: `npm install react @sublay/react-js`", "install", "`@beta`"],
  ["npm add", "v8/node-sdk/overview", "npm install @sublay/node@beta", "npm add @sublay/node", "install", "`@beta`"],
  ["a version 7 SDK in a package.json", ENDPOINT, '{ "id": "1" }', '{ "@sublay/react-js": "^7.0.0" }', "install", "version 8"],
  ["an SDK without a tag", "v8/node-sdk/overview", "@sublay/node@beta", "@sublay/node", "install", "`@beta`"],
  ["a beta tag on the CLI", COMPONENT, "@sublay/cli add", "@sublay/cli@beta add", "install", "no beta tag"],
  ["a component without its ref", COMPONENT, " --ref v8", "", "install", "--ref v8"],
  ["a text snippet", GUIDE, "\n`SpaceProvider`", '\nimport { P } from "/snippets/v8/p.mdx";\n\n`SpaceProvider`', "snippet", "/snippets/v8/p.mdx"],
  ["broken JSON", ENDPOINT, '{ "id": "1" }', '{ id: "1" }', "json", "not valid JSON"],
  ["an error title without a status", ENDPOINT, "Not Found — 404", "Not Found", "error-format", "Entity Not Found — 404"],
  ["an error without its JSON", ENDPOINT, '```json\n    { "code": "space/not-found" }\n    ```', "", "error-format", "show the JSON"],
  ["errors out of order", ENDPOINT, "Text — 400", "Text — 409", "error-order", "comes after a 409"],
  ["acting user wording", ENDPOINT, "Service key only, and required with one", "Needed with a service key", "acting-user", "start with"],
  ["no word on user tokens", ENDPOINT, " A user token always acts as its own user and must not send it.", "", "acting-user", "needs"],
  ["no Returns line", NODE, "**Returns:** `Promise<Note>`", "", "function-block", "createNote: needs a `**Returns:**`"],
  ["no call example", JS, '```typescript\nconst ready = typeof sublay.comments.deleteComment === "function";\n```', "", "function-block", "deleteNote: needs a call example"],
  ["no divider between functions", NODE, "---\n\n### deleteNote", "### deleteNote", "function-block", "divider"],
  ["actingUserId on a JS page", JS, "Deletes a note.", "Deletes a note as `actingUserId`.", "function-block", "JS pages"],
  // endpoints
  ["an endpoint that doesn't exist", ENDPOINT, 'api: "POST', 'api: "PUT', "endpoint-page", "isn't a public v8 route", { only: ENDPOINT }],
  ["no facts table", ENDPOINT, "| Request |", "Text first.\n\n| Request |", "facts-table", "first in the body"],
  ["a wrong sign-in row", ENDPOINT, "Required: a user token or a service key |", "None |", "facts-table", "Sign-in row should be"],
  ["a wrong rate limit", ENDPOINT, "10 requests", "20 requests", "facts-table", "10 requests per minute per IP"],
  ["an extra row", ENDPOINT, "| **Rate limit**", "| **Cost** | 1 |\n| **Rate limit**", "facts-table", "unexpected row"],
  ["an undocumented input", ENDPOINT, 'body="text"', 'header="text"', "params", "the body input `text` isn't documented"],
  ["an input that doesn't exist", ENDPOINT, 'body="text"', 'body="txt"', "params", "`txt` isn't an input"],
  ["an input in the wrong place", ENDPOINT, 'body="text"', 'query="text"', "params", "sent in the body"],
  ["a second facts table", ENDPOINT, "Creates a note.", "| **Request** | `GET /v8/:projectId/old` |\n|---|---|\n| **Sign-in** | None |\n\nCreates a note.", "facts-table", "a second facts table"],
  ["a bolded facts table header", ENDPOINT, "| Request |", "| **Request** |", "facts-table", "Request row should be"],
  ["a row that contradicts another", ENDPOINT, "| **Bundle**", "| **Sign-in** | None |\n| **Bundle**", "facts-table", "unexpected row: | **Sign-in** | None |"],
  ["facts rows in another order", ENDPOINT, /(\| \*\*Sign-in.*\n)(\| \*\*Bundle.*\n)/, "$2$1", "facts-table", "wrong order"],
  // sdk
  ["a wrong hook import", HOOK, 'useCreateNote } from "@sublay/react-js"', 'useCreateNote } from "@sublay/core"', "facts-table", "Import row"],
  ["a wrong provider row", STATE_HOOK, "| **Provider** | [SpaceProvider]", "| **Provider** | [Space]", "facts-table", "Provider row"],
  ["a required input not marked", HOOK, 'type="string" required', 'type="string"', "params", "`spaceId` is required"],
  ["a missing hook input", HOOK, '<ParamField body="color" type=\'"red" | "blue"\' default="red">\n  The color.\n</ParamField>', "", "params", "`color` isn't documented"],
  ["an unnamed value", HOOK, ' | "blue"', "", "param-values", '"blue"'],
  ["a provider prop that doesn't exist", GUIDE, "## See Also", '<ParamField body="slug" type="string">\n  A slug.\n</ParamField>\n\n## See Also', "params", "`slug` isn't an input"],
  ["a returned field that doesn't exist", STATE_HOOK, 'name="note"', 'name="notes"', "returns", "doesn't return `notes`"],
  ["no Endpoint line", NODE, "**Endpoint:**", "Endpoint:", "endpoint-line", "createNote: should have the line"],
  ["an undocumented client option", "v8/js-sdk/overview", "`projectId`", "project", "params", "init: the input `projectId`"],
];
for (const [name, page, from, to, rule, message, options] of CASES) {
  test(`fails on ${name}`, () => {
    breaks(page, from, to, rule, message, options && { isChosen: (p) => p === options.only });
  });
}

test("typechecks complete samples and calls on Node and JS pages", () => {
  breaks(HOOK, "user?.username", "user?.nickname", "sample", "'nickname' does not exist", { typecheck: true });
  breaks(NODE, "comments.deleteComment", "comments.dropComment", "sample", "dropComment", { typecheck: true });
});

test("a POST request and to post something aren't the noun", () => {
  const input = project();
  input.texts.set(GUIDE, input.texts.get(GUIDE).replace("loads a space.", "sends a POST. Members post a note; nobody posts `community`."));
  assert.deepEqual(run(input), []);
});

test("a reader's own paths, folder names and sentences pass", () => {
  for (const text of [
    "Pages are in `/v6`, `/v7` and `/v8`.",
    "Run npm install first, then import from @sublay/node.",
    "Import it from `@/internal/notes`, then call `router.push(\"/dashboard/notes\")`.",
    "```ts title=\"fragment\"\nimport { x } from \"@/internal/x\";\nrouter.push(\"/dashboard/notes\");\n```",
    "A webmaster keeps it. Master it. Key points:",
    "| Request | What it does |\n|---|---|\n| `GET /notes` | Reads notes |",
    "| Request | Import |\n|---|---|\n| One | Two |",
  ]) {
    const input = project();
    for (const page of [GUIDE, ENDPOINT]) input.texts.set(page, input.texts.get(page).replace("## See Also", `${text}\n\n## See Also`));
    assert.deepEqual(run(input), [], text);
  }
});

test("every page is in the menu once, and every menu entry exists", () => {
  const input = project();
  const pages = input.docsJson.navigation.versions[0].tabs[0].groups[0].pages;
  pages.splice(pages.indexOf(GUIDE), 1, "v8/gone");
  const failures = run(input);
  expect(failures, GUIDE, "menu", "isn't in the v8 menu");
  expect(failures, "docs.json", "menu", "v8/gone, which doesn't exist");
});

test("every route has one page", () => {
  const input = project();
  input.routes.push({ ...input.routes[0], method: "DELETE" });
  expect(withoutList(run(input)), "v8/api-reference", "endpoint-page", "no page documents DELETE");
  input.internal = { routes: [{ names: ["DELETE /v8/:projectId/spaces/:spaceId/notes"], reason: "On another page." }] };
  assert.deepEqual(withoutList(run(input)), []);

  const copied = project();
  const copy = `${ENDPOINT}-again`;
  copied.texts.set(copy, copied.texts.get(ENDPOINT));
  copied.docsJson.navigation.versions[0].tabs[0].groups[0].pages.push(copy);
  expect(withoutList(run(copied)), copy, "endpoint-page", "already has a page");
});

test("every export is documented or internal with a reason", () => {
  const input = project();
  const core = input.surface.packages["@sublay/core"].exports;
  core.push({ ...core[0], name: "useDropNote" }, { name: "noteReducer", kind: "function", endpoints: { calls: [] } });
  input.surface.packages["@sublay/node"].modules.notes.push({ name: "dropNote", params: [], endpoints: { calls: [] } });
  const failures = run(input);
  expect(failures, "v8/hooks", "sdk-export", "useDropNote has no page");
  expect(failures, "v8/sdk", "sdk-export", "noteReducer");
  expect(failures, "v8/node-sdk", "sdk-export", "client.notes.dropNote");

  input.internal = {
    exports: [{ names: ["useDropNote", "noteReducer"], reason: "Parts of others." }],
    functions: [{ names: ["node notes.dropNote"], reason: "Ours." }],
  };
  assert.deepEqual(run(input), []);
  input.internal.exports[0].names.push("useGone");
  expect(run(input), "internal.json", "internal-list", "useGone");
  input.internal.exports[0].reason = "";
  assert.throws(() => run(input), /needs names and a reason/);
});

test("an input is required on Node and JS pages when it is on the endpoint's page", () => {
  const optional = (input, dir) => (input.surface.packages[`@sublay/${dir}`].modules.notes[0].params[0].fields[0].optional = true);
  // Required by the server, though not by the type.
  const input = project();
  optional(input, "node");
  input.texts.set(NODE, input.texts.get(NODE).replace('type="string" required', 'type="string"'));
  expect(run(input), NODE, "required", "createNote: `spaceId` is optional here but required on v8/api-reference");

  // Optional on both sides, but marked.
  const other = project();
  optional(other, "node");
  optional(other, "js");
  other.texts.set(ENDPOINT, other.texts.get(ENDPOINT).replace('path="spaceId" type="string" required', 'path="spaceId" type="string"'));
  expect(run(other), NODE, "required", "createNote: `spaceId` is required here but optional");

  // The type can require more than the server does.
  const strict = project();
  strict.texts.set(ENDPOINT, strict.texts.get(ENDPOINT).replace('path="spaceId" type="string" required', 'path="spaceId" type="string"'));
  assert.deepEqual(run(strict), []);
});

test("npx and package managers stay lowercase in headings", () => {
  const input = project();
  input.texts.set(GUIDE, input.texts.get(GUIDE).replace("## See Also", "## Using npx\n\nText.\n\n## npm, pnpm or yarn\n\nText.\n\n## See Also"));
  assert.deepEqual(run(input), []);
});

test("anchors are the ones Mintlify gives", () => {
  const input = project();
  const headings = ["Server — Sending", 'Saying "No"', "What's Left", "Q & A", "The app.json File"];
  const found = ["server-—-sending", "saying-“no”", "what’s-left", "q-&-a", "the-app-json-file"];
  const page = (links) =>
    project()
      .texts.get(GUIDE)
      .replace("## See Also", `${headings.map((h) => `## ${h}\n\nText.`).join("\n\n")}\n\n${links}\n\n## See Also`);
  input.texts.set(GUIDE, page(found.map((a) => `[x](#${a})`).join(" ")));
  assert.deepEqual(run(input), []);
  const field = '<ParamField body="scoring.halfLifeHours" type="number">\n  Hours.\n</ParamField>';
  input.texts.set(MODEL, input.texts.get(MODEL).replace("## See Also", `${field}\n\n[x](#param-scoring-half-life-hours)\n\n## See Also`));
  assert.deepEqual(run(input), []);
  input.texts.set(GUIDE, page("[x](#server--sending)"));
  expect(run(input), GUIDE, "link", "#server--sending");
  input.texts.set(GUIDE, page("[x](/v8/api-reference/notes/create-note#missing-text-400)"));
  assert.deepEqual(run(input), []);
});

test("the list of endpoints follows nested menu groups, and each route is counted on it", () => {
  const input = project();
  const [group] = input.docsJson.navigation.versions[0].tabs[0].groups;
  group.pages = [...group.pages.filter((p) => p !== ENDPOINT), { group: "Inner", pages: [ENDPOINT] }];
  assert.match(allEndpointsPage(input), /\n## Inner\n[^#]*`POST \/spaces\/:spaceId\/notes`/);
  assert.deepEqual(run(input), []);

  // Out of the menu the generator skips it, and its own output matches.
  group.pages.pop();
  const failures = run(input).filter((f) => f.rule === "all-endpoints");
  expect(failures, ALL_ENDPOINTS, "all-endpoints", "POST /spaces/:spaceId/notes is listed 0 times");
});

test("a run over some pages still reports what belongs to no page", () => {
  const input = project();
  input.routes.push({ ...input.routes[0], method: "DELETE" });
  const failures = withoutList(run(input, { isChosen: (page) => page === GUIDE }));
  expect(failures, "v8/api-reference", "endpoint-page", "no page documents DELETE");
});

test("updating the baseline adds failures only when told to", () => {
  const a = { page: "v8/a", rule: "word", message: "x" };
  const b = { page: "v8/b", rule: "link", message: "y" };
  const update = (failures, options) => updateBaseline({ failures, baseline: group([a]), everything: true, ...options });
  assert.deepEqual(update([]).next, {});
  assert.match(update([a, b]).error, /1 failures aren't in the baseline/);
  assert.deepEqual(update([a, b], { acceptNew: true }).next, group([a, b]));
  assert.match(update([a, b], { acceptNew: true, everything: false }).error, /all pages/);
});

test("a missing baseline is an error", () => {
  const missing = join(FIXTURES, "no-such-file.json");
  const { status, stderr } = spawnSync(process.execPath, [join(FIXTURES, "../check-docs.mjs"), "--no-samples", "--update-baseline"], {
    env: { ...process.env, DOCS_BASELINE: missing },
    encoding: "utf8",
  });
  assert.equal(status, 1);
  assert.match(stderr, /is missing/);
  assert.equal(existsSync(missing), false);
});

test("an out-of-date sdk-surface.json is noticed", () => {
  const current = readFileSync(join(FIXTURES, "../sdk-surface.json"), "utf8");
  const changes = surfaceChanges(current.replace('"name": "useUser"', '"name": "useUserOld"'));
  assert.ok(changes?.some((name) => name.includes("useUser")), String(changes));
});

test("an out-of-date list of endpoints fails", () => {
  const input = project();
  input.texts.set(ALL_ENDPOINTS, allEndpointsPage(input).replace("Create a note", "Make a note"));
  expect(checkDocs({ ...input, typecheck: false }).failures, ALL_ENDPOINTS, "all-endpoints", "docs:tidy");
});

test("a page for a hook or function that isn't exported fails", () => {
  const input = project();
  input.surface.packages["@sublay/core"].exports.shift();
  input.surface.packages["@sublay/node"].modules.notes.pop();
  const failures = run(input);
  expect(failures, HOOK, "sdk-export", "no package exports this hook");
  expect(failures, NODE, "sdk-export", "deleteNote: no such function");
});

test("a hook whose endpoints need different bundles needs an entry by hand", () => {
  const input = project();
  input.routes.push({ ...input.routes[0], method: "DELETE", bundles: ["events"] });
  input.internal = { routes: [{ names: ["DELETE /v8/:projectId/spaces/:spaceId/notes"], reason: "Test." }] };
  const [hook] = input.surface.packages["@sublay/core"].exports;
  hook.endpoints = { calls: [...hook.endpoints.calls, { method: "DELETE", path: "/v8/:projectId/spaces/:id/notes" }] };
  expect(withoutList(run(input)), HOOK, "facts-table", "hook-bundles.json");
});

test("hook-bundles.json entries must match a hook and have a reason", () => {
  const packages = () => ({ "@sublay/core": { exports: [{ name: "useNote", kind: "hook" }] } });
  const found = packages();
  addBundles(found, { useNote: { bundles: ["spaces"], reason: "Reads a space." } });
  assert.deepEqual(found["@sublay/core"].exports[0].bundles, ["spaces"]);
  assert.throws(() => addBundles(packages(), { useGone: { bundles: [], reason: "x" } }), /useGone/);
  assert.throws(() => addBundles(packages(), { useNote: { bundles: [] } }), /reason/);
});

test("the baseline accepts known failures, catches new ones and only shrinks", () => {
  const a = { page: "v8/a", rule: "word", message: "x", line: 3 };
  const b = { page: "v8/b", rule: "link", message: "y", line: 9 };
  const baseline = group([a, a, b]);
  assert.deepEqual(baseline, { "v8/a": { word: ["x", "x"] }, "v8/b": { link: ["y"] } });

  // The line may move; the same failure a third time is new.
  const moved = compareWithBaseline([{ ...a, line: 40 }, a, a, b], baseline);
  assert.deepEqual([moved.added.length, moved.accepted.length, moved.fixed.length], [1, 3, 0]);

  const { added, fixed } = compareWithBaseline([a], baseline);
  assert.deepEqual([added.length, fixed.length], [0, 2]);
  assert.deepEqual(withoutFixed(baseline, fixed), { "v8/a": { word: ["x"] } });

  // A run over some pages leaves the others' entries alone.
  assert.deepEqual(compareWithBaseline([], baseline, (page) => page === "v8/b").fixed.map((f) => f.page), ["v8/b"]);
});
