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

test("removes sentences that only repeat the table", () => {
  const body = `Returns a note. Requires authentication. It can be long.

<Note>
  **Requires the \`notes\` bundle.** A project without the notes bundle returns \`403 database/tables-not-available\`. See [Bundles](/v8/bundles).
</Note>

**Authentication required.** **Rate limit:** 10 requests per 5 minutes.

## Response

Text.
`;
  assert.equal(
    tidy({ [ENDPOINT]: body })[ENDPOINT],
    `${ENDPOINT_TABLE}\nReturns a note. It can be long.\n\n## Response\n\nText.\n`,
  );
});

test("keeps sentences that say something else, and fields", () => {
  const body = `Requires the \`reputation\` bundle.

**Rate limit**: 10 requests per 5 minutes. Exceeding it returns \`429\`.

**Rate limit**: 30 requests per 5 minutes.

## Query Parameters

<ParamField query="limit" type="number">
  Requires authentication.
</ParamField>
`;
  assert.equal(tidy({ [ENDPOINT]: body })[ENDPOINT], `${ENDPOINT_TABLE}\n${body}`);
});

test("puts plain text in place of the space-reputation snippet", () => {
  const page = (props) =>
    `import { SpaceReputationParams } from "/snippets/v8/space-reputation-params.mdx";\n\nText.\n\n<SpaceReputationParams ${props} />\n\nMore.\n`;
  const out = tidy({
    [ENDPOINT]: page('variant="user" field="query" rest'),
    [HOOK]: page('variant="context" field="path"'),
    [NODE]: page('variant="context" field="body"'),
  });
  assert.match(out[ENDPOINT], /<ParamField query="spaceReputationId" type="string">[\s\S]*`context` is refused[\s\S]*query="spaceReputationDescendants"[\s\S]*<\/ParamField>\n\nMore/);
  assert.match(out[HOOK], /<ParamField body="spaceReputation" type='[^']* \| null'>[\s\S]*`"context"` for/);
  assert.match(out[NODE], /<ParamField body="spaceReputation" type='\{ spaceId: string; includeDescendants\?: boolean \}'>/);
  for (const path of [ENDPOINT, HOOK, NODE]) assert.doesNotMatch(out[path], /SpaceReputationParams/);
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

test("turns closing links into one See Also list", () => {
  const see = "## See Also\n\n- [A](/v8/a)\n- [B](/v8/b)\n";
  assert.equal(tidy({ [GUIDE]: "Text.\n\n## Related\n\n- [A](/v8/a)\n- [B](/v8/b)\n" })[GUIDE], `Text.\n\n${see}`);
  assert.equal(tidy({ [GUIDE]: "Text.\n\nSee also: [A](/v8/a) · [B](/v8/b)\n" })[GUIDE], `Text.\n\n${see}`);
  assert.equal(
    tidy({
      [GUIDE]: `Text.

---

## Next Steps

<CardGroup cols={2}>
  <Card title="A" icon="x" href="/v8/a">
    About a
  </Card>
  <Card title="B" icon="x" href="/v8/b" />
</CardGroup>
`,
    })[GUIDE],
    "Text.\n\n## See Also\n\n- [A](/v8/a): About a\n- [B](/v8/b)\n",
  );
  const prose = "Text.\n\nSee also: [A](/v8/a) for the rest\n";
  assert.equal(tidy({ [GUIDE]: prose })[GUIDE], prose);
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

test("sorts errors by status and shortens their titles", () => {
  const out = tidy({
    [ENDPOINT]: errors(error("Gone — 404"), error("Bad B — 400 Bad Request"), error("Bad A — 400")),
    [GUIDE]: "[bad](/v8/api-reference/notes/fetch-note#bad-b--400-bad-request)\n",
  });
  assert.equal(out[ENDPOINT], `${ENDPOINT_TABLE}\n${errors(error("Bad B — 400"), error("Bad A — 400"), error("Gone — 404"))}`);
  assert.equal(out[GUIDE], "[bad](/v8/api-reference/notes/fetch-note#bad-b--400)\n");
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
});

test("completes the function blocks of a module page", () => {
  const fence = "```ts\ncall();\n```";
  const body = `Text.

### fetchNote

Fetches a note.

${fence}

**Returns** — \`Promise<Note>\`

### countNotes

Counts.

${fence}
`;
  const fixed = body
    .replace("Fetches a note.\n\n", "Fetches a note.\n\n**Endpoint:** [`GET /notes/:noteId`](/v8/api-reference/notes/fetch-note)\n\n")
    .replace("**Returns** — ", "**Returns:** ")
    .replace("### countNotes", "---\n\n### countNotes");
  assert.equal(tidy({ [NODE]: body })[NODE], fixed);
});

test("touches code only to add @beta to install commands", () => {
  const body = `# Notes

Text.

---

\`\`\`bash
# comment
---
npm install @sublay/react-js @sublay/ui-core-react-js @sublay/cli @sublay/node@beta
import "@sublay/js";
\`\`\`

### Writing notes for \`aNote\`
`;
  const fixed = body
    .replace("# Notes\n\n", "")
    .replace("Text.\n\n---\n\n", "Text.\n\n")
    .replace("@sublay/react-js ", "@sublay/react-js@beta ")
    .replace("Writing notes for", "Writing Notes for");
  assert.equal(tidy({ [GUIDE]: body })[GUIDE], fixed);
});
