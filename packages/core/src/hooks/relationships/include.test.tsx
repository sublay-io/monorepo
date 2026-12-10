import { describe, it, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks, makeAuthUser } from "../../test-utils";
import useFetchFollowers from "./follows/useFetchFollowers";
import useFetchFollowing from "./follows/useFetchFollowing";
import useFetchFollowersByUserId from "./follows/useFetchFollowersByUserId";
import useFetchFollowingByUserId from "./follows/useFetchFollowingByUserId";
import useFetchFollowStatus from "./follows/useFetchFollowStatus";
import useFollowUser from "./follows/useFollowUser";
import useFetchConnections from "./connections/useFetchConnections";
import useFetchConnectionsByUserId from "./connections/useFetchConnectionsByUserId";
import useFetchSentPendingConnections from "./connections/useFetchSentPendingConnections";
import useFetchReceivedPendingConnections from "./connections/useFetchReceivedPendingConnections";
import useFetchConnectionStatus from "./connections/useFetchConnectionStatus";
import useAcceptConnection from "./connections/useAcceptConnection";
import useDeclineConnection from "./connections/useDeclineConnection";
import useRequestConnection from "./connections/useRequestConnection";
import useFetchBlockedUsers from "./blocks/useFetchBlockedUsers";
import useFetchBlockStatus from "./blocks/useFetchBlockStatus";
import useBlockUser from "./blocks/useBlockUser";

afterEach(() => {
  resetAxiosMocks();
});

const page = { data: [], pagination: { page: 1, pageSize: 20, totalPages: 0, totalItems: 0, hasMore: false } };

// `include` goes in the query on the GETs (one comma string) and in the body
// on the POSTs; left out entirely when not given.
describe("relationship hooks send `include`", () => {
  const getCases: Array<[string, () => any, Record<string, unknown>]> = [
    ["useFetchFollowers", useFetchFollowers, {}],
    ["useFetchFollowing", useFetchFollowing, {}],
    ["useFetchFollowersByUserId", useFetchFollowersByUserId, { userId: "user-2" }],
    ["useFetchFollowingByUserId", useFetchFollowingByUserId, { userId: "user-2" }],
    ["useFetchConnections", useFetchConnections, {}],
    ["useFetchConnectionsByUserId", useFetchConnectionsByUserId, { userId: "user-2" }],
    ["useFetchSentPendingConnections", useFetchSentPendingConnections, {}],
    ["useFetchReceivedPendingConnections", useFetchReceivedPendingConnections, {}],
    ["useFetchBlockedUsers", useFetchBlockedUsers, {}],
    ["useFetchFollowStatus", useFetchFollowStatus, { userId: "user-2" }],
    ["useFetchConnectionStatus", useFetchConnectionStatus, { userId: "user-2" }],
    ["useFetchBlockStatus", useFetchBlockStatus, { userId: "user-2" }],
  ];

  for (const [name, hook, props] of getCases) {
    it(`${name}: query param, comma-joined; absent when not given`, async () => {
      const { result, axiosPrivate } = renderHookWithAxios(() => hook(), { user: makeAuthUser() });
      axiosPrivate.mockResponse("get", page);
      axiosPrivate.mockResponse("get", page);
      await act(async () => {
        await result.current({ ...props, include: ["files"] });
      });
      await act(async () => {
        await result.current({ ...props });
      });
      const [withInclude, without] = axiosPrivate.calls("get");
      expect(withInclude.config?.params?.include).toBe("files");
      expect(without.config?.params?.include).toBeUndefined();
    });
  }

  const postCases: Array<[string, () => any, Record<string, unknown>]> = [
    ["useFollowUser", useFollowUser, { userId: "user-2" }],
    ["useBlockUser", useBlockUser, { userId: "user-2" }],
    ["useAcceptConnection", useAcceptConnection, { connectionId: "c-1" }],
    ["useDeclineConnection", useDeclineConnection, { connectionId: "c-1" }],
    ["useRequestConnection", useRequestConnection, { userId: "user-2", message: "hi" }],
  ];

  for (const [name, hook, props] of postCases) {
    it(`${name}: in the body; left out when not given`, async () => {
      const { result, axiosPrivate } = renderHookWithAxios(() => hook(), { user: makeAuthUser() });
      axiosPrivate.mockResponse("post", { id: "row-1" });
      axiosPrivate.mockResponse("post", { id: "row-1" });
      await act(async () => {
        await result.current({ ...props, include: "files" });
      });
      await act(async () => {
        await result.current({ ...props });
      });
      const [withInclude, without] = axiosPrivate.calls("post");
      expect(withInclude.body).toMatchObject({ include: "files" });
      expect(without.body).not.toHaveProperty("include");
    });
  }
});
