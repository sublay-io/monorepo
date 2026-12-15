import { useCallback, useEffect, useRef, useState } from "react";
import useProject from "../projects/useProject";
import useAuth from "../auth/useAuth";
import { BASE_URL } from "../../config/axios";
import { refreshAccessToken } from "../../config/refreshAccessToken";
import { getAuthorizedToken } from "../../config/authGate";
import { ContentSearchResult } from "./useSearchContent";
import type { AskFinishReason } from "../../interfaces/AiUsage";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../utils/spaceReputationParams";
import {
  SublayError,
  toSublayError,
  isPlainObject,
  sublayErrorFromResponse,
} from "../../errors/SublayError";

function safeParseJson(
  text: string
): { error?: unknown; code?: unknown; param?: unknown } | null {
  try {
    const parsed = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null ? parsed : null;
  } catch {
    return null;
  }
}

const textField = (value: unknown): string | undefined =>
  typeof value === "string" && value ? value : undefined;

/** A failed response as a `SublayError`: the body's `error`, `code` and `param`, and the status. */
function responseError(status: number, text: string): SublayError {
  return sublayErrorFromResponse({
    status,
    body: safeParseJson(text),
    fallbackMessage: `Request failed (${status})`,
  });
}

export interface UseAskContentProps extends SpaceReputationContextParams {
  query: string;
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
  /**
   * `"files"` adds each source's own `files` and its author's `avatarFile`
   * (`[]` / `null` without the files-images bundle).
   */
  include?: FilesIncludeParam;
}

export interface UseAskContentValues {
  /** Answer text — grows as token events arrive */
  answer: string;
  /** Hydrated source records — set once after streaming completes */
  sources: ContentSearchResult[];
  /** True while the SSE stream is open and tokens are arriving */
  streaming: boolean;
  /** True from the ask() call until the first token arrives (or an error occurs) */
  loading: boolean;
  /**
   * Why the answer stopped, from the stream's `done` event: `complete`, or a
   * bound it reached (`userLimit`, `answerCap`, `modelLimit`) or
   * `contentFilter`. `null` until the answer finishes.
   */
  finishReason: AskFinishReason | null;
  error: SublayError | null;
  ask: (props: UseAskContentProps) => void;
  /** Aborts any in-flight stream and resets all state */
  reset: () => void;
}

interface SseEvent {
  event: string;
  data: string;
}

/**
 * Parses raw SSE text from a ReadableStream chunk. Because TCP packets don't
 * align with SSE event boundaries, we maintain a buffer of incomplete text
 * across calls and return the leftover for the next iteration.
 */
function parseSseChunk(buffer: string): { events: SseEvent[]; remainder: string } {
  const events: SseEvent[] = [];
  // Events are delimited by a blank line (\n\n)
  const blocks = buffer.split("\n\n");
  // The last element is either empty (buffer ended cleanly) or an incomplete
  // block that hasn't received its terminating \n\n yet — keep it for next call.
  const remainder = blocks.pop() ?? "";

  for (const block of blocks) {
    let event = "message";
    let data = "";
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data = line.slice(5).trim();
    }
    if (data) events.push({ event, data });
  }

  return { events, remainder };
}

export default function useAskContent(): UseAskContentValues {
  const { projectId } = useProject();
  const { accessToken, requestNewAccessToken } = useAuth();

  const [answer, setAnswer] = useState("");
  const [sources, setSources] = useState<ContentSearchResult[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<SublayError | null>(null);
  const [finishReason, setFinishReason] = useState<AskFinishReason | null>(null);

  // Held across renders so reset() and unmount cleanup can abort an in-flight stream
  const abortControllerRef = useRef<AbortController | null>(null);

  // Abort stream on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const reset = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setAnswer("");
    setSources([]);
    setStreaming(false);
    setLoading(false);
    setError(null);
    setFinishReason(null);
  }, []);

  const ask = useCallback(
    ({ query, sourceTypes, spaceId, includeChildSpaces, conversationId, limit, spaceReputation, include }: UseAskContentProps) => {
      if (!projectId) return;
      if (!query.trim()) return;

      // Cancel any previous stream before starting a new one
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      // Reset output state for the new query
      setAnswer("");
      setSources([]);
      setError(null);
      setFinishReason(null);
      setLoading(true);
      setStreaming(false);

      const body = JSON.stringify({
        query,
        ...(sourceTypes && { sourceTypes }),
        ...(spaceId && { spaceId }),
        ...(includeChildSpaces && { includeChildSpaces }),
        ...(conversationId && { conversationId }),
        ...(limit && { limit }),
        ...(include !== undefined && { include }),
        // Every field goes in the body on a POST, the space-reputation options too.
        ...buildSpaceReputationParams({ spaceReputation }),
      });

      // Run async without blocking the render cycle — errors are surfaced via state

      // `reactNative.textStreaming` opts react-native-fetch-api into incremental
      // streaming, so `response.body` is a progressively-readable stream rather
      // than a buffered blob resolved only at completion. It's an unknown key to
      // standard/web `fetch`, which ignores extra RequestInit fields, so we send
      // it unconditionally instead of branching on platform.
      const doFetch = (token: string | null | undefined) => {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        };
        if (token) headers["Authorization"] = `Bearer ${token}`;
        const init: RequestInit & { reactNative?: { textStreaming?: boolean } } = {
          method: "POST",
          headers,
          body,
          signal: controller.signal,
          reactNative: { textStreaming: true },
        };
        return fetch(`${BASE_URL}/${projectId}/search/ask`, init);
      };

      (async () => {
        try {
          // Routed through the auth gate like every other token attachment, so
          // a call made before the bootstrap settles waits rather than going
          // out unauthenticated.
          let response = await doFetch(await getAuthorizedToken(accessToken));

          // A *bare* 401/403 (no error code) means the access token is missing
          // or expired — the signals `requireUserAuth` emits for an absent and
          // an unverifiable header respectively. Unlike the axios hooks, this
          // raw-fetch stream can't lean on the interceptor, so refresh once
          // (coalesced with it via the shared single-flight) and retry. Coded
          // responses (project/plan-required, user/suspended, auth/session-ended,
          // …) are semantic and unrecoverable by refresh, so surface them as-is.
          //
          // 401 was previously treated as terminal, on the reasoning that it
          // meant "no token at all" and so nothing to refresh. That was wrong
          // whenever a refresh token was present but the access token was not
          // — a failed bootstrap, or the auth gate's ready timeout — and it
          // told a signed-in user they were signed out. It also contradicted
          // the axios interceptor, which treats a bare 401 as refreshable.
          const authFailureStatus = response.status;
          if (authFailureStatus === 401 || authFailureStatus === 403) {
            const text = await response.text().catch(() => "");
            const parsed = safeParseJson(text);
            if (parsed?.code) {
              setError(responseError(authFailureStatus, text));
              setLoading(false);
              return;
            }
            const newToken = await refreshAccessToken(requestNewAccessToken);
            if (!newToken) {
              // Nothing to refresh with. A 401 means no credentials were ever
              // presented, so the caller is genuinely signed out; a 403 means
              // one was presented and rejected, i.e. a session that lapsed.
              setError(
                new SublayError(
                  authFailureStatus === 401
                    ? "You must be signed in to use AI search."
                    : "Your session has expired. Please sign in again.",
                  { status: authFailureStatus },
                ),
              );
              setLoading(false);
              return;
            }
            response = await doFetch(newToken);
          }

          // Post-retry 401. Respect a `code` here for the same reason the
          // pre-retry branch does: a coded 401 is the server explaining
          // something specific, and swallowing it behind the generic
          // signed-out message loses that. A bare 401 keeps the friendly text.
          //
          // Without this, 401 and 403 were asymmetric after a retry — a coded
          // 403 falls through to the `!response.ok` handler below, which
          // surfaces the server's message, while every 401 was flattened here.
          if (response.status === 401) {
            const text = await response.text().catch(() => "");
            const parsed = safeParseJson(text);
            setError(
              parsed?.code
                ? responseError(401, text)
                : new SublayError("You must be signed in to use AI search.", {
                    status: 401,
                  }),
            );
            setLoading(false);
            return;
          }

          if (!response.ok) {
            const text = await response.text().catch(() => "");
            setError(responseError(response.status, text));
            setLoading(false);
            return;
          }

          if (!response.body) {
            setError(new SublayError(
              "Streaming is not supported in this environment. " +
              "In React Native, install react-native-fetch-api, web-streams-polyfill@^3, " +
              "react-native-polyfill-globals, and text-encoding, then at app startup call the " +
              "targeted sub-polyfills — polyfill() from react-native-polyfill-globals/src/encoding, " +
              "/readable-stream, and /fetch (in that order). " +
              "Prefer these over the all-in-one polyfillGlobals(), which also pulls the native " +
              "react-native-get-random-values and forces a dev-client rebuild."
            ));
            setLoading(false);
            return;
          }

          setStreaming(true);
          setLoading(false);

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const { events, remainder } = parseSseChunk(buffer);
            buffer = remainder;

            for (const { event, data } of events) {
              if (event === "token") {
                const parsed = JSON.parse(data) as { content: string };
                setAnswer((prev) => prev + parsed.content);
              } else if (event === "sources") {
                const parsed = JSON.parse(data) as ContentSearchResult[];
                setSources(parsed);
              } else if (event === "done") {
                const parsed = safeParseJson(data) as { finishReason?: unknown } | null;
                if (typeof parsed?.finishReason === "string") {
                  setFinishReason(parsed.finishReason as AskFinishReason);
                }
                setStreaming(false);
              } else if (event === "error") {
                const parsed = safeParseJson(data);
                setError(
                  new SublayError(textField(parsed?.error) ?? "The answer stream failed", {
                    code: textField(parsed?.code),
                    param: textField(parsed?.param),
                    body: isPlainObject(parsed) ? parsed : undefined,
                  }),
                );
                setStreaming(false);
              }
            }
          }

          // Ensure streaming is cleared if the connection closes without a done event
          setStreaming(false);
        } catch (err) {
          if ((err as Error).name === "AbortError") return; // user called reset()
          setError(toSublayError(err));
          setStreaming(false);
          setLoading(false);
        }
      })();
    },
    [projectId, accessToken, requestNewAccessToken]
  );

  return { answer, sources, streaming, loading, finishReason, error, ask, reset };
}
