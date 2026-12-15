import { describe, it, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks } from "../../test-utils";
import useFetchAiUsage from "./useFetchAiUsage";
import type { AiUsage } from "../../interfaces/AiUsage";

afterEach(() => {
  resetAxiosMocks();
});

const usage: AiUsage = {
  period: "day",
  resetsAt: "2026-12-16T00:00:00.000Z",
  readTokens: { used: 12400, max: 300000 },
  writtenTokens: { used: 3100, max: 100000 },
  embeddingTokens: { used: 240, max: null },
};

describe("useFetchAiUsage", () => {
  it("GETs /ai/usage with the user's own token (no actingUserId) and returns the bare record", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchAiUsage());
    axiosPrivate.mockResponse("get", usage);

    let returned: AiUsage | undefined;
    await act(async () => {
      returned = await result.current();
    });

    expect(returned).toEqual(usage);
    const [call] = axiosPrivate.calls("get");
    expect(call.url).toBe("/test-project/ai/usage");
    // A user token reads its own usage: nothing is sent in the query.
    expect(call.config).toBeUndefined();
  });

  it("rejects with a SublayError carrying the server's code and status", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchAiUsage());
    axiosPrivate.mockError("get", 403, {
      error: "AI features require a paid plan",
      code: "project/plan-required",
    });

    await expect(result.current()).rejects.toMatchObject({
      name: "SublayError",
      status: 403,
      code: "project/plan-required",
      message: "AI features require a paid plan",
    });
  });

  it("surfaces a 503 when the limits can't be checked", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchAiUsage());
    axiosPrivate.mockError("get", 503, {
      error: "AI usage limits can't be checked right now. Try again shortly.",
      code: "ai/limits-unavailable",
    });

    await expect(result.current()).rejects.toMatchObject({
      status: 503,
      code: "ai/limits-unavailable",
    });
  });

  it("exposes a 429's details through error.body.details", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchAiUsage());
    const details = {
      limit: "readTokens",
      used: 298400,
      max: 300000,
      period: "day",
      resetsAt: "2026-12-16T00:00:00.000Z",
    };
    axiosPrivate.mockError("get", 429, {
      error: "This user has reached their AI limit for this day.",
      code: "ai/user-limit-reached",
      details,
    });

    const err = await result.current().catch((e) => e);
    expect(err.status).toBe(429);
    expect(err.code).toBe("ai/user-limit-reached");
    expect(err.body.details).toEqual(details);
  });
});
