// The "All Endpoints" page: every public route with its page's description,
// grouped and ordered like the API Reference menu. `pnpm docs:tidy` writes it
// and the checker compares it, so it is never edited by hand.

import { parsePage } from "./pages.mjs";

export const ALL_ENDPOINTS = "v8/api-reference/all-endpoints";

// Public routes described on another route's page, listed after that route.
const WITHOUT_PAGE = {
  "v8/api-reference/auth/verify-email-link": {
    api: "POST /v8/:projectId/auth/verify-email-link",
    description: "What the confirm button on that page sends. Your app doesn't call it",
  },
};

const INTRO = `---
title: "All Endpoints"
description: "Every endpoint of the v8 API, with a link to its page"
---

Every endpoint of the v8 API, in the order of the menu. Each address comes after the base URL and your project's ID: \`https://api.sublay.io/v8/:projectId\`. Each endpoint's page gives its sign-in rule, bundle, rate limit, inputs, response and errors.
`;

const CLOSING = `## See Also

- [Getting Started](/v8/api-reference/getting-started): base URL, request format, pagination and shared errors
- [Authentication](/v8/api-reference/authentication): user tokens and service keys
`;

/** The page's whole source. `texts` maps page addresses to their source. */
export function allEndpointsPage({ texts, routes, docsJson }) {
  const isPublic = new Set(routes.map((r) => `${r.method} ${r.path}`));
  const row = (api, path, description) => {
    const text = description.replace(/[|{}<]/g, "\\$&");
    return `| [\`${api.replace("/v8/:projectId", "")}\`](/${path}) | ${text} |`;
  };
  const parts = apiGroups(docsJson).flatMap(({ group, pages }) => {
    const rows = pages.flatMap((path) => {
      const { front } = texts.has(path) ? parsePage(path, texts.get(path)) : { front: {} };
      if (!isPublic.has(front.api)) return [];
      const other = WITHOUT_PAGE[path];
      return [
        row(front.api, path, front.description ?? ""),
        ...(isPublic.has(other?.api) ? [row(other.api, path, other.description)] : []),
      ];
    });
    return rows.length > 0 ? [`## ${group}\n\n| Endpoint | What it does |\n|---|---|\n${rows.join("\n")}\n`] : [];
  });
  return [INTRO, ...parts, CLOSING].join("\n");
}

function apiGroups(docsJson) {
  const version = docsJson.navigation.versions.find((v) => v.version.startsWith("8."));
  return version.tabs.flatMap((t) => t.groups).filter((g) => g.pages.some((p) => p.startsWith?.("v8/api-reference/")));
}
