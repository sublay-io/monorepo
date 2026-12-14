import { describe, it, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";

import { renderHookWithAxios, resetAxiosMocks, makeAuthUser } from "../../test-utils";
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
import useFetchConversationMessages from "../chat/messages/useFetchConversationMessages";
import useFetchEntityReactions from "../reactions/useFetchEntityReactions";
import useFetchCommentReactions from "../reactions/useFetchCommentReactions";
import useFetchMutualSpaces from "../spaces/useFetchMutualSpaces";
import useFetchMutualWorkspaces from "../workspaces/useFetchMutualWorkspaces";
import useFetchWorkspaceMembers from "../workspaces/useFetchWorkspaceMembers";
import useFetchFollowers from "../relationships/follows/useFetchFollowers";
import useFetchFollowing from "../relationships/follows/useFetchFollowing";
import useFetchFollowersByUserId from "../relationships/follows/useFetchFollowersByUserId";
import useFetchFollowingByUserId from "../relationships/follows/useFetchFollowingByUserId";
import useFetchConnections from "../relationships/connections/useFetchConnections";
import useFetchConnectionsByUserId from "../relationships/connections/useFetchConnectionsByUserId";
import useFetchReceivedPendingConnections from "../relationships/connections/useFetchReceivedPendingConnections";
import useFetchSentPendingConnections from "../relationships/connections/useFetchSentPendingConnections";
import useFetchBlockedUsers from "../relationships/blocks/useFetchBlockedUsers";

afterEach(() => {
  resetAxiosMocks();
});

const emptyPage = {
  data: [],
  pagination: { page: 1, pageSize: 10, totalPages: 0, totalItems: 0, hasMore: false },
};
const signedIn = { user: makeAuthUser() };
const emptyCursorPage = { data: [], pagination: { nextCursor: null, hasMore: false } };

/** Runs one leaf fetcher and returns the query params it sent. */
async function sentParams<F extends (...args: any[]) => Promise<unknown>>(
  hook: () => F,
  args: Parameters<F>[0],
  response: unknown = emptyPage,
  options?: Parameters<typeof renderHookWithAxios>[1],
): Promise<Record<string, unknown>> {
  const { result, axiosPrivate } = renderHookWithAxios(hook, options);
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
      timezone: "UTC",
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
    expect(params).toEqual({ timezone: "UTC" });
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
    // Only the `files` the hook always asks for.
    expect(params).toEqual({ include: "files" });
  });

  it("useFetchConversationMessages", async () => {
    const params = await sentParams(
      useFetchConversationMessages,
      {
        conversationId: "c1",
        parentMessageId: null,
        before: null,
        after: null,
        limit: null,
        sortDir: null,
        include: null,
        filters: { hasReplies: null },
        spaceReputation: null,
      },
      { data: [], pagination: { hasMore: false } },
    );
    expect(params).toEqual({});
    resetAxiosMocks();
    expect(
      await sentParams(
        useFetchConversationMessages,
        { conversationId: "c1", filters: null },
        { data: [], pagination: { hasMore: false } },
      ),
    ).toEqual({});
  });

  it("useFetchEntityReactions / useFetchCommentReactions", async () => {
    const unset = { page: null, limit: null, reactionType: null, sortDir: null, spaceReputation: null };
    expect(await sentParams(useFetchEntityReactions, { entityId: "e1", ...unset })).toEqual({});
    resetAxiosMocks();
    expect(await sentParams(useFetchCommentReactions, { commentId: "c1", ...unset })).toEqual({});
  });

  it("useFetchMutualSpaces / useFetchMutualWorkspaces", async () => {
    expect(
      await sentParams(useFetchMutualSpaces, {
        userId: "u1",
        page: null,
        limit: null,
        include: null,
        sortBy: null,
        sortDir: null,
      }),
    ).toEqual({});
    resetAxiosMocks();
    expect(
      await sentParams(useFetchMutualWorkspaces, {
        userId: "u1",
        page: null,
        limit: null,
        include: null,
        relation: null,
        sortDir: null,
      }),
    ).toEqual({});
  });

  it("useFetchWorkspaceMembers", async () => {
    const params = await sentParams(
      useFetchWorkspaceMembers,
      { workspaceId: "w1", include: null, countOnly: null },
      { data: [], total: 0 },
    );
    expect(params).toEqual({});
  });

  it("follows and connections lists", async () => {
    const unset = {
      page: null,
      limit: null,
      query: null,
      searchFields: null,
      spaceReputation: null,
    };
    for (const hook of [useFetchFollowers, useFetchFollowing, useFetchConnections]) {
      resetAxiosMocks();
      expect(await sentParams(hook, unset, emptyPage, signedIn)).toEqual({});
    }
    for (const hook of [
      useFetchFollowersByUserId,
      useFetchFollowingByUserId,
      useFetchConnectionsByUserId,
    ]) {
      resetAxiosMocks();
      expect(await sentParams(hook, { userId: "u1", ...unset })).toEqual({});
    }
  });

  it("pending connections and blocked users", async () => {
    for (const hook of [
      useFetchReceivedPendingConnections,
      useFetchSentPendingConnections,
      useFetchBlockedUsers,
    ]) {
      resetAxiosMocks();
      expect(
        await sentParams(hook, { page: null, limit: null }, emptyPage, signedIn),
      ).toEqual({});
    }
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
      timezone: "UTC",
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
