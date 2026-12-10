import { describe, it, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks } from "../../test-utils";
import useFetchUserSuggestions from "./useFetchUserSuggestions";

afterEach(() => {
  resetAxiosMocks();
});

describe("useFetchUserSuggestions include", () => {
  it("sends `include=files` by default, so suggestions carry avatars", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchUserSuggestions());
    axiosPrivate.mockResponse("get", { data: [] });
    await act(async () => {
      await result.current({ query: "an" });
    });
    expect(axiosPrivate.calls("get")[0].config?.params).toEqual({ query: "an", include: "files" });
  });

  it("an empty `include` leaves it out", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchUserSuggestions());
    axiosPrivate.mockResponse("get", { data: [] });
    await act(async () => {
      await result.current({ query: "an", include: [] });
    });
    expect(axiosPrivate.calls("get")[0].config?.params).toEqual({ query: "an" });
  });
});
