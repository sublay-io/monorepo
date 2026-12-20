// Each test gives the script one small page and compares the whole result.

import assert from "node:assert/strict";
import { test } from "node:test";
import { tidyDocs } from "./tidy-docs.mjs";

const ENDPOINT = "v8/api-reference/notes/fetch-note";
const HOOK = "v8/hooks/notes/use-fetch-note";
const NODE = "v8/node-sdk/notes";
const GUIDE = "v8/guide";

const call = { method: "GET", path: "/v8/:projectId/notes/:id" };
const routes = [
  {
    method: "GET",
    path: "/v8/:projectId/notes/:noteId",
    signIn: "required",
    bundles: ["notes"],
    rateLimits: [{ requests: 10, minutes: 5 }],
    params: { path: ["noteId"], query: ["limit", "include"], body: [] },
  },
];
const platform = () => ({ notReexported: [], replaced: [], added: [] });
const client = () => ({
  client: [],
  exports: [],
  modules: {
    notes: [
      { name: "fetchNote", params: [], endpoints: { calls: [call] } },
      { name: "countNotes", params: [], endpoints: { calls: [] } },
    ],
  },
});
const surface = {
  packages: {
    "@sublay/core": { exports: [{ name: "useFetchNote", kind: "hook", params: [], endpoints: { calls: [call] } }] },
    "@sublay/react-js": platform(),
    "@sublay/react-native": platform(),
    "@sublay/expo": platform(),
    "@sublay/node": client(),
    "@sublay/js": client(),
  },
};

const docsJson = { navigation: { versions: [{ version: "8.0.0", tabs: [{ groups: [{ group: "Notes", pages: [ENDPOINT] }] }] }] } };

const ENDPOINT_TABLE = `| Request | \`GET /v8/:projectId/notes/:noteId\` |
|---|---|
| **Sign-in** | Required: a user token or a service key |
| **Bundle** | [\`notes\`](/v8/bundles) |
| **Rate limit** | 10 requests per 5 minutes per IP |
`;
const HOOK_TABLE = `| Import | \`import { useFetchNote } from "@sublay/react-js"\` |
|---|---|
| **Also in** | \`@sublay/react-native\`, \`@sublay/expo\` |
| **Bundle** | [\`notes\`](/v8/bundles) |
| **Endpoint** | [\`GET /notes/:noteId\`](/v8/api-reference/notes/fetch-note) |
`;

const front = (path) =>
  path === ENDPOINT
    ? '---\ntitle: "Fetch Note"\napi: "GET /v8/:projectId/notes/:noteId"\ndescription: "Get a note"\n---\n\n'
    : '---\ntitle: "Notes"\ndescription: "About notes"\n---\n\n';

/** Runs the script over the given bodies, checks that a second run changes nothing, and returns the new bodies. */
function tidy(bodies) {
  const texts = new Map([[ENDPOINT, "Text.\n"], ...Object.entries(bodies)].map(([p, body]) => [p, front(p) + body]));
  const first = tidyDocs({ texts, docsJson, routes, surface });
  assert.deepEqual(tidyDocs({ texts: first.texts, docsJson, routes, surface }).changes, [], "a second run changed something");
  const out = Object.fromEntries([...first.texts].map(([path, text]) => [path, text.slice(front(path).length)]));
  return { ...out, skipped: first.skipped.map((s) => s.reason) };
}

test("writes the facts table and corrects a wrong row", () => {
  assert.equal(tidy({ [ENDPOINT]: "Text.\n" })[ENDPOINT], `${ENDPOINT_TABLE}\nText.\n`);
  const wrong = ENDPOINT_TABLE.replace("10 requests", "20 requests");
  assert.equal(tidy({ [ENDPOINT]: `${wrong}\nText.\n` })[ENDPOINT], `${ENDPOINT_TABLE}\nText.\n`);
  assert.equal(tidy({ [HOOK]: "## Overview\n\nText.\n" })[HOOK], `${HOOK_TABLE}\n## Overview\n\nText.\n`);
});

test("lists every endpoint, grouped like the menu", () => {
  const list = tidy({})["v8/api-reference/all-endpoints"];
  assert.match(list, /\n## Notes\n\n\| Endpoint \| What it does \|\n\|---\|---\|\n\| \[`GET \/notes\/:noteId`\]\(\/v8\/api-reference\/notes\/fetch-note\) \| Get a note \|\n\n## See Also/);
});

test("leaves a page alone when its facts table isn't first, or there are two", () => {
  for (const body of [
    `<Note>Careful.</Note>\n\n${ENDPOINT_TABLE}\nText.\n`,
    `${ENDPOINT_TABLE}\nText.\n\n| **Request** | \`GET /x\` |\n|---|---|\n`,
  ]) {
    const out = tidy({ [ENDPOINT]: body });
    assert.equal(out[ENDPOINT], body);
    assert.match(out.skipped.join(), /facts table/);
  }
  // A header written differently is still the table.
  const bold = ENDPOINT_TABLE.replace("| Request |", "| **Request** |");
  assert.equal(tidy({ [ENDPOINT]: `${bold}\nText.\n` })[ENDPOINT], `${ENDPOINT_TABLE}\nText.\n`);
});

test("never edits or removes sentences", () => {
  const sentences = `# Notes

Returns a note. Requires authentication. Requires the \`notes\` bundle.

**Rate limit:** 10 requests per 5 minutes.

**Authentication required.** See also: [A](/v8/a) · [B](/v8/b).

[Get Followers](/v8/api-reference/users/follows/get-followers)

## Related

<Card title="A" href="/v8/a">About a</Card>
`;
  assert.equal(tidy({ [ENDPOINT]: sentences })[ENDPOINT], `${ENDPOINT_TABLE}\n${sentences}`);
  const title = "v8/api-reference/users/follows/get-followers";
  assert.equal(tidy({ [title]: "Text.\n" })[title], "Text.\n");
});

test("renames and orders the standard sections, and follows links to them", () => {
  const out = tidy({
    [HOOK]: "## Overview\n\nText.\n\n## Notes\n\nNote.\n\n## Return Values\n\nA note.\n\n## Props\n\nNone.\n",
    [GUIDE]: "See [returns](/v8/hooks/notes/use-fetch-note#return-values) and [props](/v8/hooks/notes/use-fetch-note#props).\n",
  });
  assert.equal(
    out[HOOK],
    `${HOOK_TABLE}\n## Overview\n\nText.\n\n## Parameters\n\nNone.\n\n## Returns\n\nA note.\n\n## Notes\n\nNote.\n`,
  );
  assert.equal(
    out[GUIDE],
    "See [returns](/v8/hooks/notes/use-fetch-note#returns) and [props](/v8/hooks/notes/use-fetch-note#parameters).\n",
  );
});

test("leaves sections alone when text points at one above or below", () => {
  const body = "## Response\n\nSee the rules below.\n\n## Rules\n\nText.\n";
  const out = tidy({ [ENDPOINT]: body });
  assert.equal(out[ENDPOINT], `${ENDPOINT_TABLE}\n${body}`);
  assert.match(out.skipped.join(), /rules below/);
});

test("fixes field attributes", () => {
  const body = `## Query Parameters

<ParamField name="limit" type="number" default="10" optional>
  Text.
</ParamField>

<ParamField query="include" type="string" default='"user"'>
  <ParamField name="inner" type="string">Text.</ParamField>
</ParamField>
`;
  const fixed = body
    .replace('name="limit" type="number" default="10" optional', 'query="limit" type="number" default={10}')
    .replace(`default='"user"'`, 'default="user"')
    .replace('name="inner"', 'query="inner"');
  assert.equal(tidy({ [ENDPOINT]: body })[ENDPOINT], `${ENDPOINT_TABLE}\n${fixed}`);
  assert.equal(tidy({ [GUIDE]: '<ParamField path="a" type="string" />\n' })[GUIDE], '<ParamField body="a" type="string" />\n');
});

const error = (title, text = "Text.") => `  <Accordion title="${title}">\n    ${text}\n  </Accordion>\n`;
const errors = (...entries) => `## Error Responses\n\n<AccordionGroup>\n${entries.join("")}</AccordionGroup>\n`;

test("sorts errors by status", () => {
  const out = tidy({
    [ENDPOINT]: errors(error("Gone — 404"), error("Bad B — 400"), error("Bad A — 400")),
  });
  assert.equal(out[ENDPOINT], `${ENDPOINT_TABLE}\n${errors(error("Bad B — 400"), error("Bad A — 400"), error("Gone — 404"))}`);
});

test("doesn't sort errors whose text depends on the order", () => {
  const body = errors(error("Gone — 404"), error("Bad — 400", "A key gets the `404` above."));
  assert.equal(tidy({ [ENDPOINT]: body })[ENDPOINT], `${ENDPOINT_TABLE}\n${body}`);
});

test("moves actingUserId to the end of its section", () => {
  const field = (name) => `<ParamField query="${name}" type="string">\n  Text.\n</ParamField>\n`;
  const page = (...names) => `## Query Parameters\n\n${names.map(field).join("\n")}\n## Response\n\nText.\n`;
  assert.equal(
    tidy({ [ENDPOINT]: page("actingUserId", "limit", "include") })[ENDPOINT],
    `${ENDPOINT_TABLE}\n${page("limit", "include", "actingUserId")}`,
  );
  // Fields that close themselves.
  const acting = '<ParamField query="actingUserId" type="string" />';
  const last = '<ParamField query="limit" type="number" />';
  const rest = "## Response\n\n<ParamField query=\"x\" type=\"string\">\n  Text.\n</ParamField>\n";
  assert.equal(
    tidy({ [ENDPOINT]: `## Query Parameters\n\n${acting}\n\n${last}\n\n${rest}` })[ENDPOINT],
    `${ENDPOINT_TABLE}\n## Query Parameters\n\n${last}\n\n${acting}\n\n${rest}`,
  );
});

test("completes the function blocks of a module page", () => {
  const fence = "```ts\ncall();\n```";
  const body = `Text.

### fetchNote

Fetches a note.

${fence}

**Returns:** \`Promise<Note>\`

### countNotes

Counts.

${fence}
`;
  const fixed = body
    .replace("Fetches a note.\n\n", "Fetches a note.\n\n**Endpoint:** [`GET /notes/:noteId`](/v8/api-reference/notes/fetch-note)\n\n")
    
    .replace("### countNotes", "---\n\n### countNotes");
  assert.equal(tidy({ [NODE]: body })[NODE], fixed);
});

test("touches code only to add @beta to install commands", () => {
  const body = `# Notes

Text.

Run \`npm install x\`; \`@sublay/expo\` doesn't install it. See @sublay/js after npm install.

## Using npx

Text.

---

\`\`\`bash
# comment
---
npm install @sublay/react-js @sublay/ui-core-react-js @sublay/cli @sublay/node@beta
npm add left-pad \\
  @sublay/core # not @sublay/expo
import "@sublay/js";
\`\`\`

### Writing notes for \`aNote\`
`;
  const fixed = body
    .replace("Text.\n\n---\n\n", "Text.\n\n")
    .replace("@sublay/react-js ", "@sublay/react-js@beta ")
    .replace("@sublay/core #", "@sublay/core@beta #")
    .replace("Writing notes for", "Writing Notes for");
  assert.equal(tidy({ [GUIDE]: body })[GUIDE], fixed);
});
