// The generated lines on docs pages: the facts table on endpoint and hook pages,
// and the `**Endpoint:**` line of a Node or JS function. The checker compares
// pages with this text and the page script writes it, so both always agree.

/** The guide page that explains each provider. */
export const PROVIDER_PAGES = {
  ChatProvider: "v8/sdk/chat/setup",
  CommentSectionProvider: "v8/sdk/comments/comment-section",
  ConversationProvider: "v8/sdk/chat/conversations",
  EntityProvider: "v8/sdk/entities/provider-and-hook",
  EventProvider: "v8/sdk/events/provider-and-hook",
  MessageThreadProvider: "v8/sdk/chat/threads",
  SpaceProvider: "v8/sdk/spaces/provider-and-hook",
  SublayIntegrationProvider: "v8/sdk/redux-integration",
  SublayProvider: "v8/sdk/getting-started",
};

const SIGN_IN = {
  required: "Required: a user token or a service key",
  "user-token-only": "Required: a user token. Service keys are refused",
  "service-key-only": "Required: a service key",
  optional: "Optional: a user token, a service key, or neither",
  none: "None",
};

// Every row label the script writes.
const LABEL = /\*\*(Sign-in|Bundle|Rate limit|Also in|Provider|Endpoint)\*\*/;

/**
 * Every facts table on a page, as `{ start, end }`, wherever it is and even when
 * its header is written differently (`| **Request** |`). Another table that
 * happens to start with a Request column isn't one: ours names one request or
 * import in the header, or has our row labels.
 */
export function factsTables(page) {
  return [...page.noFences.matchAll(/^[ \t]*\|[ \t]*\**(?:Request|Import)\**[ \t]*\|(.*)(?:\n[ \t]*\|.*)*/gm)]
    .filter((m) => /^[ \t]*`?(?:(?:GET|POST|PUT|PATCH|DELETE) \/|import )[^|]*\|?[ \t]*$/.test(m[1]) || LABEL.test(m[0]))
    .map((m) => ({ start: m.index, end: m.index + m[0].length }));
}

// A list of links or names in code, such as "[`spaces`](/v8/bundles), `GET /x`".
const ITEM = "(?:\\[`?[^`\\]]+`?\\]\\(/[^)\\s]*\\)|`[^`]+`)";
const LIST = `${ITEM}(?:, ${ITEM})*`;
const LIMIT = "\\d+ requests per (?:minute|\\d+ minutes) per IP(?: (?:when|for any other) `\\w+`(?: is `\\w+`)?)?";
// What the script writes in each row. Keep these in step with the wording below.
const CELLS = {
  Request: /^`[A-Z]+ \/[^`]*`$/,
  Import: /^`import [^`]*`$/,
  Bundle: new RegExp(`^(?:None|${LIST})$`),
  "Rate limit": new RegExp(`^(?:None|${LIMIT}(?:; ${LIMIT})*)$`),
  "Also in": new RegExp(`^${LIST}$`),
  Provider: new RegExp(`^${LIST}$`),
  Endpoint: new RegExp(`^(?:None|${LIST})$`),
};

/** Whether the script wrote all of a facts table, so that nothing is lost by replacing it. */
export function isGeneratedTable(text, signInNote) {
  const signIn = Object.values(SIGN_IN).flatMap((s) => [s, withNote(s, signInNote)]);
  return text.split("\n").every((line) => {
    if (/^[ \t]*\|[ \t:|-]+\|[ \t]*$/.test(line)) return true;
    const [, label, cell] = /^[ \t]*\|[ \t]*\**([^|*]+?)\**[ \t]*\|[ \t]*([^|]*?)[ \t]*\|[ \t]*$/.exec(line) ?? [];
    return label === "Sign-in" ? signIn.includes(cell) : (CELLS[label]?.test(cell) ?? false);
  });
}

/** Whether an `**Endpoint:**` line holds nothing but links to endpoints. */
export function isGeneratedLine(line) {
  return new RegExp(`^\\*\\*Endpoint:\\*\\* ${LIST}[ \\t]*$`).test(line);
}

function withNote(signIn, note) {
  return note ? `${signIn}. ${note.replace(/\.$/, "")}` : signIn;
}

/** Where the body starts: after the frontmatter and any imports. */
export function bodyStart(page) {
  return /^(\s*import .*\n)*\s*/.exec(page.body)[0].length;
}

const PROJECT = "/v8/:projectId";

/** The address without param names, which SDKs and the server spell differently. */
export function routeKey(method, path) {
  return `${method} ${path.replace(/:\w+/g, ":x")}`;
}

/** `pages` (parsed docs pages) supplies the links to endpoint pages. */
export function createFacts({ routes, pages }) {
  const routeByKey = new Map(routes.map((r) => [routeKey(r.method, r.path), r]));
  // Reversed so the first of two pages for one route wins.
  const pageByApi = new Map(pages.filter((p) => p.front.api).map((p) => [p.front.api, p]).reverse());

  /** The parsed page of a route, if it has one. */
  function pageOf(route) {
    return pageByApi.get(`${route.method} ${route.path}`);
  }

  function routeOf(call) {
    return routeByKey.get(routeKey(call.method, call.path));
  }

  /** The public routes a function calls, each once. */
  function routesOf(entry) {
    return [...new Set((entry.endpoints?.calls ?? []).map(routeOf).filter(Boolean))];
  }

  function endpointLink(route) {
    const name = `\`${route.method} ${route.path.replace(PROJECT, "") || "/"}\``;
    const page = pageOf(route);
    return page ? `[${name}](/${page.path})` : name;
  }

  /** The lines of an endpoint page's facts table. */
  function endpointTable(route) {
    const signIn = SIGN_IN[route.signIn];
    if (!signIn) throw new Error(`${route.method} ${route.path}: no wording for sign-in "${route.signIn}"`);
    return [
      `| Request | \`${route.method} ${route.path}\` |`,
      "|---|---|",
      `| **Sign-in** | ${withNote(signIn, route.signInNote)} |`,
      `| **Bundle** | ${bundles(route.bundles)} |`,
      `| **Rate limit** | ${rateLimits(route.rateLimits)} |`,
    ];
  }

  /**
   * The bundles a hook needs: the hand-written ones, or the ones its endpoints
   * need when they all need the same. Null when that needs a decision in
   * hook-bundles.json.
   */
  function hookBundles(hook) {
    if (hook.bundles) return hook.bundles;
    const sets = routesOf(hook).map((r) => r.bundles);
    if (sets.length === 0 && hook.endpoints.calls.length === 0) return null;
    const same = new Set(sets.map((s) => [...s].sort().join()));
    return same.size > 1 ? null : (sets[0] ?? []);
  }

  /** The lines of a hook page's facts table. `packages` are the ones exporting it, main one first. */
  function hookTable(hook, packages) {
    const [main, ...others] = packages;
    const rows = [`| Import | \`import { ${hook.name} } from "${main}"\` |`, "|---|---|"];
    if (others.length > 0) rows.push(`| **Also in** | ${others.map((p) => `\`${p}\``).join(", ")} |`);
    rows.push(`| **Bundle** | ${bundles(hookBundles(hook) ?? [])} |`);
    const { viaProvider, calls } = hook.endpoints;
    if (viaProvider) {
      rows.push(`| **Provider** | ${viaProvider.map((p) => `[${p}](/${PROVIDER_PAGES[p]})`).join(", ")} |`);
    } else if (calls.length === 0) {
      rows.push("| **Endpoint** | None |");
    } else if (routesOf(hook).length > 0) {
      // A route that isn't public is left out.
      rows.push(`| **Endpoint** | ${routesOf(hook).map(endpointLink).join(", ")} |`);
    }
    return rows;
  }

  /** The `**Endpoint:**` line of a Node or JS function, or null when it calls nothing public. */
  function endpointLine(fn) {
    const found = routesOf(fn);
    return found.length > 0 ? `**Endpoint:** ${found.map(endpointLink).join(", ")}` : null;
  }

  return { endpointTable, hookTable, hookBundles, endpointLine, routesOf, pageOf };
}

function bundles(names) {
  return names.length > 0 ? names.map((n) => `[\`${n}\`](/v8/bundles)`).join(", ") : "None";
}

function rateLimits(limits) {
  if (limits.length === 0) return "None";
  return limits
    .map(({ requests, minutes, when }) => {
      const period = minutes === 1 ? "minute" : `${minutes} minutes`;
      return `${requests} requests per ${period} per IP${when ? ` when ${when}` : ""}`;
    })
    .join("; ")
    .replace(" when any other ", " for any other ");
}
