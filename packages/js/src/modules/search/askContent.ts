import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { ContentSearchResult } from "./searchContent";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";
import type { AskFinishReason } from "../../interfaces/AiUsage";

export interface AskContentProps extends SpaceReputationContextParams {
  query: string;
  /** `"files"` adds the file records to the response: each result's own `files` and its author's `avatarFile`. */
  include?: FilesIncludeParam;
  sourceTypes?: ("entity" | "comment" | "message")[];
  spaceId?: string;
  /**
   * With a `spaceId`, also search every space nested under it (children,
   * grandchildren — the whole subtree, any depth). Ignored without a `spaceId`.
   * Defaults to false (exact-space search).
   */
  includeChildSpaces?: boolean;
  conversationId?: string;
  limit?: number;
  /** Abort the in-flight stream (e.g. when the user navigates away). */
  signal?: AbortSignal;
}

/**
 * A single Server-Sent Event from the `askContent` stream.
 * - `token`   — an incremental chunk of the answer text.
 * - `sources` — the hydrated source records, emitted once after the answer.
 * - `done`    — the stream finished successfully. `finishReason` says why the
 *               answer stopped: `complete`, or a bound it reached
 *               (`userLimit`, `answerCap`, `modelLimit`) or `contentFilter`.
 * - `error`   — the request failed (the stream ends after this). `code` is
 *               the server's error code when it sent one; `status` is the
 *               HTTP status when the request failed before the stream opened
 *               (a missing or expired token gives a bare `401`/`403` with no
 *               code: refresh it and ask again). `details` is the error
 *               body's `details` when it has one (a `429`
 *               `ai/user-limit-reached` names the limit, usage and reset time).
 */
export type AskContentEvent =
  | { type: "token"; content: string }
  | { type: "sources"; sources: ContentSearchResult[] }
  | { type: "done"; finishReason: AskFinishReason }
  | {
      type: "error";
      error: string;
      code?: string;
      status?: number;
      details?: Record<string, unknown>;
    };

function parseSseBlock(block: string): AskContentEvent | null {
  let event = "message";
  let data = "";
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data += line.slice(5).trim();
  }
  if (!event) return null;

  let payload: any = undefined;
  if (data) {
    try {
      payload = JSON.parse(data);
    } catch {
      payload = undefined;
    }
  }

  switch (event) {
    case "token":
      return { type: "token", content: payload?.content ?? "" };
    case "sources":
      return {
        type: "sources",
        sources: Array.isArray(payload) ? payload : [],
      };
    case "done":
      // The server always sends a `finishReason`; "complete" if it ever doesn't.
      return {
        type: "done",
        finishReason:
          typeof payload?.finishReason === "string" ? payload.finishReason : "complete",
      };
    case "error":
      return {
        type: "error",
        error: payload?.error ?? "Unknown error",
        ...(payload?.code ? { code: payload.code } : {}),
      };
    default:
      return null;
  }
}

/**
 * Ask a question over your project's content (semantic RAG). The server answers
 * by streaming Server-Sent Events, so this is an **async generator**: iterate it
 * to consume the answer as it arrives.
 *
 * ```ts
 * let answer = "";
 * for await (const ev of client.search.askContent({ query: "How do refunds work?" })) {
 *   if (ev.type === "token") answer += ev.content;
 *   else if (ev.type === "sources") console.log("sources:", ev.sources);
 *   else if (ev.type === "error") throw new Error(ev.error);
 * }
 * ```
 *
 * Cancel by passing an `AbortSignal`, or by `break`ing out of the loop.
 *
 * Note: this request uses `fetch` (not the axios instance), so it does not get
 * the automatic refresh-and-retry on an expired token. The token is read fresh
 * at call time via the client's active auth mode.
 */
export async function* askContent(
  client: SublayHttpClient,
  data: AskContentProps
): AsyncGenerator<AskContentEvent, void, unknown> {
  // Every field goes in the JSON body on a POST, the space-reputation options
  // too. The helper flattens the `spaceReputation` object to the flat pair the
  // server reads.
  const {
    signal,
    spaceReputation,
    ...body
  } = data;

  const baseURL = client.projectInstance.defaults.baseURL ?? "";
  const authHeader = await client.getAuthHeader();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (authHeader) headers.Authorization = authHeader;

  const response = await fetch(`${baseURL}/search/ask`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      ...body,
      ...buildSpaceReputationParams({ spaceReputation }),
    }),
    signal,
  });

  if (!response.ok || !response.body) {
    let message = `Request failed with status ${response.status}`;
    let code: string | undefined;
    let details: Record<string, unknown> | undefined;
    try {
      const json = await response.json();
      message = json?.error ?? message;
      code = json?.code;
      if (json?.details && typeof json.details === "object") details = json.details;
    } catch {
      // non-JSON error body (a bare 401/403, a proxy error); keep the
      // status-based message
    }
    yield {
      type: "error",
      error: message,
      ...(code ? { code } : {}),
      status: response.status,
      ...(details ? { details } : {}),
    };
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // SSE messages are separated by a blank line ("\n\n").
      let boundary: number;
      while ((boundary = buffer.indexOf("\n\n")) !== -1) {
        const rawBlock = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const event = parseSseBlock(rawBlock);
        if (event) yield event;
      }
    }

    // Flush any trailing event not terminated by a blank line.
    const tail = buffer.trim();
    if (tail) {
      const event = parseSseBlock(tail);
      if (event) yield event;
    }
  } finally {
    reader.releaseLock();
  }
}
