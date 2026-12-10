import { describe, it, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks, makeAuthUser } from "../../test-utils";
import useFetchSpaceMembers from "./useFetchSpaceMembers";
import useFetchSpaceTeam from "./useFetchSpaceTeam";
import useFetchSpaceBreadcrumb from "./useFetchSpaceBreadcrumb";

afterEach(() => {
  resetAxiosMocks();
});

const page = { data: [], pagination: { page: 1, pageSize: 20, totalPages: 0, totalItems: 0, hasMore: false } };

describe("space list hooks send `include` in the query", () => {
  it("useFetchSpaceMembers", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchSpaceMembers(), { user: makeAuthUser() });
    axiosPrivate.mockResponse("get", page);
    axiosPrivate.mockResponse("get", page);
    await act(async () => {
      await result.current({ spaceId: "space-1", include: ["files"] });
      await result.current({ spaceId: "space-1" });
    });
    const [withInclude, without] = axiosPrivate.calls("get");
    expect(withInclude.config?.params?.include).toBe("files");
    expect(without.config?.params).not.toHaveProperty("include");
  });

  it("useFetchSpaceTeam", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchSpaceTeam(), { user: makeAuthUser() });
    axiosPrivate.mockResponse("get", { data: [] });
    axiosPrivate.mockResponse("get", { data: [] });
    await act(async () => {
      await result.current({ spaceId: "space-1", include: "files" });
      await result.current({ spaceId: "space-1" });
    });
    const [withInclude, without] = axiosPrivate.calls("get");
    expect(withInclude.config?.params?.include).toBe("files");
    expect(without.config?.params).not.toHaveProperty("include");
  });

  it("useFetchSpaceBreadcrumb: no config without `include`", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchSpaceBreadcrumb());
    axiosPrivate.mockResponse("get", { breadcrumb: [], depth: 0 });
    axiosPrivate.mockResponse("get", { breadcrumb: [], depth: 0 });
    await act(async () => {
      await result.current({ spaceId: "space-1", include: "files" });
      await result.current({ spaceId: "space-1" });
    });
    const [withInclude, without] = axiosPrivate.calls("get");
    expect(withInclude.config?.params).toEqual({ include: "files" });
    expect(without.config).toBeUndefined();
  });
});
