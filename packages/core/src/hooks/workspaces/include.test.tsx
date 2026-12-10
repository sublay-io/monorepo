import { describe, it, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks, makeAuthUser } from "../../test-utils";
import useFetchWorkspaceMemberStanding from "./useFetchWorkspaceMemberStanding";
import useFetchMyWorkspaceMembership from "./useFetchMyWorkspaceMembership";
import useFetchMyWorkspaceInvites from "./useFetchMyWorkspaceInvites";
import useAcceptWorkspaceInvite from "./useAcceptWorkspaceInvite";
import useFetchWorkspaceMembers from "./useFetchWorkspaceMembers";

afterEach(() => {
  resetAxiosMocks();
});

const standing = { user: { id: "user-2" }, reasons: [], title: null, metadata: {} };

describe("workspace hooks send `include`", () => {
  it("useFetchWorkspaceMemberStanding: query param; no config without one", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchWorkspaceMemberStanding(), { user: makeAuthUser() });
    axiosPrivate.mockResponse("get", standing);
    axiosPrivate.mockResponse("get", standing);
    await act(async () => {
      await result.current({ workspaceId: "ws-1", targetUserId: "user-2", include: "files" });
      await result.current({ workspaceId: "ws-1", targetUserId: "user-2" });
    });
    const [withInclude, without] = axiosPrivate.calls("get");
    expect(withInclude.config?.params).toEqual({ include: "files" });
    expect(without.config).toBeUndefined();
  });

  it("useFetchMyWorkspaceMembership: query param", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchMyWorkspaceMembership(), { user: makeAuthUser() });
    axiosPrivate.mockResponse("get", standing);
    await act(async () => {
      await result.current({ workspaceId: "ws-1", include: ["files"] });
    });
    expect(axiosPrivate.calls("get")[0].config?.params).toEqual({ include: "files" });
  });

  it("useFetchMyWorkspaceInvites: query param; callable with no props", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchMyWorkspaceInvites(), { user: makeAuthUser() });
    axiosPrivate.mockResponse("get", { data: [] });
    axiosPrivate.mockResponse("get", { data: [] });
    await act(async () => {
      await result.current({ include: "files" });
      await result.current();
    });
    const [withInclude, without] = axiosPrivate.calls("get");
    expect(withInclude.config?.params).toEqual({ include: "files" });
    expect(without.config).toBeUndefined();
  });

  it("useAcceptWorkspaceInvite: in the body; `{}` without one", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useAcceptWorkspaceInvite(), { user: makeAuthUser() });
    axiosPrivate.mockResponse("post", standing);
    axiosPrivate.mockResponse("post", standing);
    await act(async () => {
      await result.current({ inviteId: "inv-1", include: "files" });
      await result.current({ inviteId: "inv-1" });
    });
    const [withInclude, without] = axiosPrivate.calls("post");
    expect(withInclude.body).toEqual({ include: "files" });
    expect(without.body).toEqual({});
  });

  it("useFetchWorkspaceMembers: `files` joins the roster buckets in the query", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useFetchWorkspaceMembers(), { user: makeAuthUser() });
    axiosPrivate.mockResponse("get", { data: [], total: 0 });
    await act(async () => {
      await result.current({ workspaceId: "ws-1", include: ["descendants", "files"] });
    });
    expect(axiosPrivate.calls("get")[0].config?.params?.include).toBe("descendants,files");
  });
});
