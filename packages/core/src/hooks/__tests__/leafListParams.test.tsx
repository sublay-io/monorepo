import { describe, it, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks } from "../../test-utils";
import useFetchManyEntities from "../entities/useFetchManyEntities";
import useFetchManyEvents from "../events/useFetchManyEvents";
import useFetchManySpaces from "../spaces/useFetchManySpaces";
import useFetchManyComments from "../comments/useFetchManyComments";
import useFetchCommentsByUserId from "../comments/useFetchCommentsByUserId";
import useFetchManyWorkspaces from "../workspaces/useFetchManyWorkspaces";
import useFetchManyReputationGrants from "../reputation/useFetchManyReputationGrants";
import useFetchDrafts from "../entities/useFetchDrafts";
import useFetchMySpaces from "../spaces/useFetchMySpaces";
import useFetchSpaceMembers from "../spaces/useFetchSpaceMembers";
import useFetchEventRsvps from "../events/useFetchEventRsvps";
import useFetchInvitees from "../events/useFetchInvitees";
import useFetchModeratedReports from "../reports/useFetchModeratedReports";

afterEach(() => {
  resetAxiosMocks();
});

const emptyPage = {
  data: [],
  pagination: { page: 1, pageSize: 10, totalPages: 0, totalItems: 0, hasMore: false },
};
const emptyCursorPage = { data: [], pagination: { nextCursor: null, hasMore: false } };

/** Runs one leaf fetcher and returns the query params it sent. */
async function sentParams<F extends (...args: any[]) => Promise<unknown>>(
  hook: () => F,
  args: Parameters<F>[0],
  response: unknown = emptyPage,
): Promise<Record<string, unknown>> {
  const { result, axiosPrivate } = renderHookWithAxios(hook);
  axiosPrivate.mockResponse("get", response);
  await act(async () => {
    await result.current(args);
  });
  const [call] = axiosPrivate.calls("get");
  return (call.config?.params ?? {}) as Record<string, unknown>;
}

// Every optional filter of a leaf list hook takes `null` = not set: it is
// left out of the request, never sent as `null` or "null".
describe("leaf list hooks: null means not set", () => {
  it("useFetchManyEntities", async () => {
    const params = await sentParams(useFetchManyEntities, {
      page: null,
      limit: null,
      sortBy: null,
      sortByReaction: null,
      sortDir: null,
      sortType: null,
      timeFrame: null,
      sourceId: null,
      spaceId: null,
      userId: null,
      followedOnly: null,
      keywordsFilters: null,
      titleFilters: null,
      contentFilters: null,
      attachmentsFilters: null,
      locationFilters: null,
      metadataFilters: null,
      nsfwFilter: null,
      blockedFilter: null,
      include: null,
      topCommentsLimit: null,
      topCommentsSortByReaction: null,
      spaceReputation: null,
    });
    expect(params).toEqual({});
  });

  it("useFetchManyEvents", async () => {
    const params = await sentParams(useFetchManyEvents, {
      page: null,
      limit: null,
      sortBy: null,
      sortDir: null,
      timeWindow: null,
      startsAfter: null,
      startsBefore: null,
      spaceId: null,
      hostId: null,
      type: null,
      status: null,
      myRsvp: null,
      locationFilters: null,
      titleFilters: null,
      descriptionFilters: null,
      include: null,
    });
    expect(params).toEqual({});
  });

  it("useFetchManySpaces", async () => {
    const params = await sentParams(useFetchManySpaces, {
      page: null,
      limit: null,
      sortBy: null,
      sortDir: null,
      query: null,
      searchFields: null,
      parentSpaceId: null,
      nsfwFilter: null,
      include: null,
    });
    expect(params).toEqual({});
  });

  it("useFetchManyComments", async () => {
    const params = await sentParams(
      useFetchManyComments,
      {
        entityId: "e1",
        sortBy: null,
        sortDir: null,
        sortByReaction: null,
        limit: null,
        cursor: null,
        include: null,
        replyDepth: null,
        replyLimit: null,
        replySortBy: null,
        replySortDir: null,
        replySortByReaction: null,
      },
      emptyCursorPage,
    );
    expect(params).toEqual({ entityId: "e1" });
  });

  it("useFetchCommentsByUserId", async () => {
    const params = await sentParams(
      useFetchCommentsByUserId,
      {
        userId: "u1",
        entityId: null,
        sourceId: null,
        blockedFilter: null,
        sortBy: null,
        sortDir: null,
        sortByReaction: null,
        limit: null,
        cursor: null,
        include: null,
      },
      emptyCursorPage,
    );
    expect(params).toEqual({});
  });

  it("useFetchManyWorkspaces", async () => {
    const params = await sentParams(useFetchManyWorkspaces, {
      page: null,
      limit: null,
      include: null,
      parentWorkspaceId: null,
      relation: null,
      sortDir: null,
    });
    expect(params).toEqual({});
  });

  it("useFetchManyReputationGrants", async () => {
    const params = await sentParams(useFetchManyReputationGrants, {
      recipientId: "u1",
      senderId: null,
      page: null,
      limit: null,
      include: null,
    });
    expect(params).toEqual({ recipientId: "u1" });
  });

  it("useFetchDrafts", async () => {
    const params = await sentParams(useFetchDrafts, {
      page: null,
      limit: null,
      sourceId: null,
      spaceId: null,
      include: null,
    });
    expect(params).toEqual({});
  });

  it("useFetchMySpaces", async () => {
    const params = await sentParams(useFetchMySpaces, {
      page: null,
      limit: null,
      status: null,
      role: null,
      query: null,
      searchFields: null,
      sortBy: null,
      sortDir: null,
      include: null,
      parentSpaceId: null,
    });
    expect(params).toEqual({});
  });

  it("useFetchSpaceMembers", async () => {
    const params = await sentParams(useFetchSpaceMembers, {
      spaceId: "s1",
      page: null,
      limit: null,
      role: null,
      status: null,
    });
    expect(params).toEqual({});
  });

  it("useFetchEventRsvps / useFetchInvitees", async () => {
    expect(
      await sentParams(useFetchEventRsvps, { eventId: "ev1", page: null, limit: null, status: null }),
    ).toEqual({});
    resetAxiosMocks();
    expect(
      await sentParams(useFetchInvitees, { eventId: "ev1", page: null, limit: null }),
    ).toEqual({});
  });

  it("useFetchModeratedReports", async () => {
    const params = await sentParams(useFetchModeratedReports, {
      spaceId: null,
      targetType: null,
      status: null,
      sortBy: null,
      sortDir: null,
      page: null,
      limit: null,
    });
    expect(params).toEqual({});
  });
});

// The API's filter flags are "true" / "false" strings; the hooks take real
// booleans and send those strings.
describe("filter flags: booleans on the wire as \"true\" / \"false\"", () => {
  it("useFetchManyEntities: hasTitle / hasContent / hasAttachments", async () => {
    const params = await sentParams(useFetchManyEntities, {
      titleFilters: { hasTitle: true },
      contentFilters: { hasContent: false },
      attachmentsFilters: { hasAttachments: true },
    });
    expect(params).toMatchObject({
      "titleFilters[hasTitle]": "true",
      "contentFilters[hasContent]": "false",
      "attachmentsFilters[hasAttachments]": "true",
    });
  });

  it("useFetchManyEvents: hasTitle / hasDescription", async () => {
    const params = await sentParams(useFetchManyEvents, {
      titleFilters: { hasTitle: false },
      descriptionFilters: { hasDescription: true },
    });
    expect(params).toMatchObject({
      "titleFilters[hasTitle]": "false",
      "descriptionFilters[hasDescription]": "true",
    });
  });
});

// sortByReaction only with sortBy "top", replySortByReaction only with
// replySortBy "top": the server refuses them otherwise (400).
describe("reaction sorts are sent only with top", () => {
  it("useFetchManyComments drops sortByReaction and replySortByReaction without top", async () => {
    const params = await sentParams(
      useFetchManyComments,
      {
        entityId: "e1",
        sortBy: "createdAt",
        sortByReaction: "like",
        replyDepth: 1,
        replySortBy: "createdAt",
        replySortByReaction: "love",
      },
      emptyCursorPage,
    );
    expect(params).not.toHaveProperty("sortByReaction");
    expect(params).not.toHaveProperty("replySortByReaction");
  });

  it("useFetchManyComments drops both when no sort is given", async () => {
    const params = await sentParams(
      useFetchManyComments,
      { entityId: "e1", sortByReaction: "like", replyDepth: 1, replySortByReaction: "love" },
      emptyCursorPage,
    );
    expect(params).not.toHaveProperty("sortByReaction");
    expect(params).not.toHaveProperty("replySortByReaction");
  });

  it("useFetchManyComments sends each with its own top sort", async () => {
    const params = await sentParams(
      useFetchManyComments,
      {
        entityId: "e1",
        sortBy: "top",
        sortByReaction: "like",
        replyDepth: 1,
        replySortBy: "top",
        replySortByReaction: "love",
      },
      emptyCursorPage,
    );
    expect(params).toMatchObject({ sortByReaction: "like", replySortByReaction: "love" });
  });

  it("useFetchManyComments: the level's top doesn't make replies top", async () => {
    const params = await sentParams(
      useFetchManyComments,
      { entityId: "e1", sortBy: "top", replyDepth: 1, replySortByReaction: "love" },
      emptyCursorPage,
    );
    expect(params).not.toHaveProperty("replySortByReaction");
  });

  it("useFetchCommentsByUserId drops sortByReaction without top, sends it with top", async () => {
    const dropped = await sentParams(
      useFetchCommentsByUserId,
      { userId: "u1", sortBy: "createdAt", sortByReaction: "like" },
      emptyCursorPage,
    );
    expect(dropped).not.toHaveProperty("sortByReaction");
    resetAxiosMocks();
    const sent = await sentParams(
      useFetchCommentsByUserId,
      { userId: "u1", sortBy: "top", sortByReaction: "like" },
      emptyCursorPage,
    );
    expect(sent).toMatchObject({ sortBy: "top", sortByReaction: "like" });
  });
});
