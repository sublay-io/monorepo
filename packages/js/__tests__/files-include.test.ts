import {
  addReaction as addEntityReaction,
  createEntity,
  fetchReactions as fetchEntityReactions,
} from "../src/modules/entities";
import {
  addReaction as addCommentReaction,
  createComment,
  updateComment,
  fetchReactions as fetchCommentReactions,
} from "../src/modules/comments";
import {
  addHost,
  createEvent,
  fetchEventRsvps,
  fetchInvitees,
  setRsvp,
} from "../src/modules/events";
import {
  addMember,
  changeMemberRole,
  createDirectConversation,
  createGroupConversation,
  editMessage,
  fetchConversationMembers,
  fetchConversations,
  fetchMessage,
  fetchReactions as fetchMessageReactions,
  sendMessage,
  updateConversation,
} from "../src/modules/chat";
import { fetchFollowers, fetchFollowing } from "../src/modules/follows";
import {
  acceptConnection,
  declineConnection,
  fetchConnections,
  fetchReceivedPendingConnections,
  fetchSentPendingConnections,
} from "../src/modules/connections";
import {
  createBlock,
  createFollow,
  fetchBlockedUsers,
  fetchConnectionsByUserId,
  fetchFollowersByUserId,
  fetchFollowingByUserId,
  fetchUserSuggestions,
  requestConnection,
} from "../src/modules/users";
import {
  createSpace,
  fetchSpaceMembers,
  fetchSpaceTeam,
  updateSpace,
} from "../src/modules/spaces";
import { fetchManyReputationGrants } from "../src/modules/reputation";
import {
  acceptWorkspaceInvite,
  fetchWorkspaceMembers,
} from "../src/modules/workspaces";
import { fetchModeratedReports } from "../src/modules/reports";
import {
  matchUsers,
  searchContent,
  searchSpaces,
  searchUsers,
} from "../src/modules/search";
import { formDataToObject, makeClient } from "./helpers/client";

/**
 * `include` (S#451, the files rule): in the query, as one comma string, on
 * GET and DELETE; in the body on POST and PATCH (a JSON array in a JSON
 * body, a JSON-array string in a multipart body).
 */

describe("js-sdk include=files — query on reads (comma string)", () => {
  const cases: Array<[string, (c: any) => Promise<unknown>, string]> = [
    ["entity reactions", (c) => fetchEntityReactions(c, { entityId: "e1", include: ["files"] }), "/entities/e1/reactions"],
    ["comment reactions", (c) => fetchCommentReactions(c, { commentId: "c1", include: ["files"] }), "/comments/c1/reactions"],
    ["message reactions", (c) => fetchMessageReactions(c, { conversationId: "cv", messageId: "m1", emoji: "👍", include: ["files"] }), "/chat/conversations/cv/messages/m1/reactions"],
    ["event rsvps", (c) => fetchEventRsvps(c, { eventId: "ev1", include: ["files"] }), "/events/ev1/rsvps"],
    ["event invitees", (c) => fetchInvitees(c, { eventId: "ev1", include: ["files"] }), "/events/ev1/invites"],
    ["conversations", (c) => fetchConversations(c, { include: ["files"] }), "/chat/conversations"],
    ["conversation members", (c) => fetchConversationMembers(c, { conversationId: "cv", include: ["files"] }), "/chat/conversations/cv/members"],
    ["followers", (c) => fetchFollowers(c, { include: ["files"] }), "/follows/followers"],
    ["following", (c) => fetchFollowing(c, { include: ["files"] }), "/follows/following"],
    ["followers by user", (c) => fetchFollowersByUserId(c, { userId: "u2", include: ["files"] }), "/users/u2/followers"],
    ["following by user", (c) => fetchFollowingByUserId(c, { userId: "u2", include: ["files"] }), "/users/u2/following"],
    ["connections", (c) => fetchConnections(c, { include: ["files"] }), "/connections"],
    ["connections by user", (c) => fetchConnectionsByUserId(c, { userId: "u2", include: ["files"] }), "/users/u2/connections"],
    ["sent pending", (c) => fetchSentPendingConnections(c, { include: ["files"] }), "/connections/pending/sent"],
    ["received pending", (c) => fetchReceivedPendingConnections(c, { include: ["files"] }), "/connections/pending/received"],
    ["blocks", (c) => fetchBlockedUsers(c, { include: ["files"] }), "/blocks"],
    ["user suggestions", (c) => fetchUserSuggestions(c, { query: "al", include: ["files"] }), "/users/suggestions"],
    ["space members", (c) => fetchSpaceMembers(c, { spaceId: "s1", include: ["files"] }), "/spaces/s1/members"],
    ["space team", (c) => fetchSpaceTeam(c, { spaceId: "s1", include: ["files"] }), "/spaces/s1/team"],
    ["moderated reports", (c) => fetchModeratedReports(c, { include: ["files"] }), "/reports/moderated"],
  ];

  it.each(cases)("%s sends include=files in the query", async (_name, call, path) => {
    const { client, projectInstance } = makeClient();
    await call(client);
    const [calledPath, config] = projectInstance.get.mock.calls[0];
    expect(calledPath).toBe(path);
    expect(config.params.include).toBe("files");
  });

  it("fetchMessage accepts files and grants together", async () => {
    const { client, projectInstance } = makeClient();
    await fetchMessage(client, { conversationId: "cv", messageId: "m1", include: ["files", "grants"] });
    expect(projectInstance.get.mock.calls[0][1].params.include).toBe("files,grants");
  });

  it("reputation grants and the workspace roster take files beside their own values", async () => {
    const { client, projectInstance } = makeClient();
    await fetchManyReputationGrants(client, { include: ["user", "files"] } as any);
    await fetchWorkspaceMembers(client, { workspaceId: "w1", include: ["descendants", "files"] });
    expect(projectInstance.get.mock.calls[0][1].params.include).toBe("user,files");
    expect(projectInstance.get.mock.calls[1][1].params.include).toBe("descendants,files");
  });
});

describe("js-sdk include=files — body on writes", () => {
  const cases: Array<[string, (c: any) => Promise<unknown>, "post" | "patch", string]> = [
    ["entity create", (c) => createEntity(c, { title: "t", include: ["files"] }), "post", "/entities"],
    ["entity reaction", (c) => addEntityReaction(c, { entityId: "e1", reactionType: "like", include: ["files"] }), "post", "/entities/e1/reactions"],
    ["comment create", (c) => createComment(c, { entityId: "e1", content: "hi", include: ["files"] }), "post", "/comments"],
    ["comment update", (c) => updateComment(c, { commentId: "c1", content: "hi", include: ["files"] }), "patch", "/comments/c1"],
    ["comment reaction", (c) => addCommentReaction(c, { commentId: "c1", reactionType: "like", include: ["files"] }), "post", "/comments/c1/reactions"],
    ["event create", (c) => createEvent(c, { title: "t", startTime: "2030-01-01T00:00:00.000Z", type: "online", include: ["files"] } as any), "post", "/events"],
    ["event rsvp", (c) => setRsvp(c, { eventId: "ev1", status: "going", include: ["files"] }), "post", "/events/ev1/rsvp"],
    ["event add host", (c) => addHost(c, { eventId: "ev1", userId: "u2", include: ["files"] }), "post", "/events/ev1/hosts"],
    ["message send", (c) => sendMessage(c, { conversationId: "cv", content: "hi", include: ["files"] }), "post", "/chat/conversations/cv/messages"],
    ["message edit", (c) => editMessage(c, { conversationId: "cv", messageId: "m1", content: "hi", include: ["files"] }), "patch", "/chat/conversations/cv/messages/m1"],
    ["group create", (c) => createGroupConversation(c, { name: "g", include: ["files"] }), "post", "/chat/conversations"],
    ["direct create", (c) => createDirectConversation(c, { userId: "u2", include: ["files"] }), "post", "/chat/conversations/direct"],
    ["conversation update", (c) => updateConversation(c, { conversationId: "cv", name: "n", include: ["files"] }), "patch", "/chat/conversations/cv"],
    ["add member", (c) => addMember(c, { conversationId: "cv", userId: "u2", include: ["files"] }), "post", "/chat/conversations/cv/members"],
    ["member role", (c) => changeMemberRole(c, { conversationId: "cv", userId: "u2", role: "admin", include: ["files"] }), "patch", "/chat/conversations/cv/members/u2/role"],
    ["follow", (c) => createFollow(c, { userId: "u2", include: ["files"] }), "post", "/users/u2/follow"],
    ["block", (c) => createBlock(c, { userId: "u2", include: ["files"] }), "post", "/users/u2/block"],
    ["connection request", (c) => requestConnection(c, { userId: "u2", include: ["files"] }), "post", "/users/u2/connection"],
    ["connection accept", (c) => acceptConnection(c, { connectionId: "cn1", include: ["files"] }), "post", "/connections/cn1/accept"],
    ["connection decline", (c) => declineConnection(c, { connectionId: "cn1", include: ["files"] }), "post", "/connections/cn1/decline"],
    ["space create", (c) => createSpace(c, { name: "S", include: ["files"] } as any), "post", "/spaces"],
    ["space update", (c) => updateSpace(c, { spaceId: "s1", name: "S", include: ["files"] }), "patch", "/spaces/s1"],
    ["workspace invite accept", (c) => acceptWorkspaceInvite(c, { inviteId: "i1", include: ["files"] }), "post", "/workspace-invites/i1/accept"],
    ["search content", (c) => searchContent(c, { query: "q", include: ["files"] }), "post", "/search/content"],
    ["search users", (c) => searchUsers(c, { query: "q", include: ["files"] }), "post", "/search/users"],
    ["search spaces", (c) => searchSpaces(c, { query: "q", include: ["files"] }), "post", "/search/spaces"],
    ["match users", (c) => matchUsers(c, { mode: "similar", include: ["files"] } as any), "post", "/match/users"],
  ];

  it.each(cases)("%s sends include in the JSON body", async (_name, call, verb, path) => {
    const { client, projectInstance } = makeClient();
    await call(client);
    const [calledPath, body] = projectInstance[verb].mock.calls[0];
    expect(calledPath).toBe(path);
    expect(body.include).toEqual(["files"]);
  });

  it("a multipart create sends include as a JSON-array field", async () => {
    const { client, projectInstance } = makeClient();
    const file = new File(["b"], "a.png", { type: "image/png" });
    await createEntity(client, {
      title: "t",
      include: ["files"],
      images: { files: [file], options: { mode: "original-aspect", sizes: { full: 100 } } },
    });
    await createSpace(client, {
      name: "S",
      include: "files",
      avatarFile: { file, options: { mode: "original-aspect", sizes: { thumbnail: 200 } } },
    } as any);
    expect(formDataToObject(projectInstance.post.mock.calls[0][1]).include).toBe('["files"]');
    expect(formDataToObject(projectInstance.post.mock.calls[1][1]).include).toBe("files");
  });
});
