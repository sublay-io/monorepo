import {
  fetchOrCreateUserByForeignId,
  requestConnection,
  updateUser,
} from "../src/modules/users";
import { createSpace, updateSpace, createRule } from "../src/modules/spaces";
import { createEntity, updateEntity } from "../src/modules/entities";
import { createEvent, updateEvent } from "../src/modules/events";
import {
  createGroupConversation,
  sendMessage,
  updateConversation,
} from "../src/modules/chat";
import { createComment } from "../src/modules/comments";
import { createReputationGrant, mintReputationGrant } from "../src/modules/reputation";
import {
  createWorkspace,
  createWorkspaceInvite,
} from "../src/modules/workspaces";
import { createReport } from "../src/modules/reports";
import { createNewCollection } from "../src/modules/collections";
import { signUp } from "../src/modules/auth";
import { makeClient } from "./helpers/mockClient";

/**
 * How `null` ("no value") is packaged:
 * - an update that carries a file sends every `null` field as `""` (the
 *   server reads a blank field as "no value", the same as `null`);
 * - every create, JSON or multipart, leaves its `null` fields out (on a create
 *   `null` means the same as leaving the field out).
 * Nothing throws, and the text "null" is never sent.
 *
 * `createNewCollection` has no field that takes `null`; its call is cast to
 * check that a stray `null` is still left out.
 */

const options = { mode: "original-aspect" as const, sizes: { thumbnail: 200 } };
const bytes = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
const image = () => ({ file: bytes(), mimeType: "image/png", options });
const imageList = () => ({
  files: [{ file: bytes(), mimeType: "image/png" }],
  options,
});

function formValues(formData: FormData): string[] {
  return [...formData.values()].filter((v): v is string => typeof v === "string");
}

describe("node-sdk — an update with a file sends a null field as an empty form part", () => {
  it.each([
    ["updateUser", (c: any) => updateUser(c, { actingUserId: "u1", userId: "u1", bio: null, avatar: null, avatarFile: image() }), ["bio", "avatar"]],
    ["updateSpace", (c: any) => updateSpace(c, { actingUserId: "u1", spaceId: "s1", description: null, slug: null, bannerFile: image() }), ["description", "slug"]],
    ["updateEntity", (c: any) => updateEntity(c, { actingUserId: "u1", entityId: "e1", title: null, content: null, location: null, images: imageList() }), ["title", "content", "location"]],
    ["updateEvent", (c: any) => updateEvent(c, { actingUserId: "u1", eventId: "ev1", description: null, capacity: null, location: null, coverFile: image() }), ["description", "capacity", "location"]],
    ["updateConversation", (c: any) => updateConversation(c, { actingUserId: "u1", conversationId: "c1", name: null, description: null, avatarFile: image() }), ["name", "description"]],
  ])("%s", async (_fn, call, fields) => {
    const { client, projectInstance } = makeClient();
    await call(client);
    const [, body] = projectInstance.patch.mock.calls[0];
    expect(body).toBeInstanceOf(FormData);
    for (const field of fields) {
      expect((body as FormData).get(field)).toBe("");
    }
    expect(formValues(body as FormData)).not.toContain("null");
  });

  it("an update without a file still sends null as JSON null", async () => {
    const { client, projectInstance } = makeClient();
    await updateEvent(client, { actingUserId: "u1", eventId: "ev1", description: null });
    expect(projectInstance.patch).toHaveBeenCalledWith("/events/ev1", { actingUserId: "u1", description: null });
  });
});

describe("node-sdk — a create leaves its null fields out", () => {
  // [name, call with files, call without files, the null fields]
  const uploads: [string, (c: any) => Promise<unknown>, string[]][] = [
    ["createComment", (c) => createComment(c, { actingUserId: "u1", entityId: "e1", content: "hi", gif: null, parentCommentId: null, foreignId: null, images: imageList() }), ["gif", "parentCommentId", "foreignId"]],
    ["createEntity", (c) => createEntity(c, { actingUserId: "u1", title: "t", sourceId: null, spaceId: null, location: null, images: imageList() }), ["sourceId", "spaceId", "location"]],
    ["createEvent", (c) => createEvent(c, { actingUserId: "u1", title: "t", type: "physical", startTime: "2030-01-01T00:00:00.000Z", endTime: "2030-01-01T02:00:00.000Z", timezone: "UTC", description: null, capacity: null, spaceId: null, coverFile: image() }), ["description", "capacity", "spaceId"]],
    ["createGroupConversation", (c) => createGroupConversation(c, { actingUserId: "u1", name: null, description: null, avatarFile: image() }), ["name", "description"]],
    ["sendMessage", (c) => sendMessage(c, { actingUserId: "u1", conversationId: "c1", content: null, gif: null, parentMessageId: null, images: imageList() }), ["content", "gif", "parentMessageId"]],
    ["signUp", (c) => signUp(c, { email: "a@b.co", password: "pw", name: null, username: null, avatarFile: image() }), ["name", "username"]],
    ["createSpace", (c) => createSpace(c, { actingUserId: "u1", name: "S", slug: null, parentSpaceId: null, avatarFile: image() }), ["slug", "parentSpaceId"]],
  ];

  it.each(uploads)("%s with a file", async (_fn, call, fields) => {
    const { client, projectInstance } = makeClient();
    await call(client);
    const [, body] = projectInstance.post.mock.calls[0];
    expect(body).toBeInstanceOf(FormData);
    for (const field of fields) {
      expect((body as FormData).has(field)).toBe(false);
    }
    expect(formValues(body as FormData)).not.toContain("null");
  });

  const json: [string, (c: any) => Promise<unknown>, string[]][] = [
    ["createComment", (c) => createComment(c, { actingUserId: "u1", entityId: "e1", content: "hi", gif: null, parentCommentId: null, foreignId: null }), ["gif", "parentCommentId", "foreignId"]],
    ["createEntity", (c) => createEntity(c, { actingUserId: "u1", title: "t", sourceId: null, spaceId: null, location: null }), ["sourceId", "spaceId", "location"]],
    ["createEvent", (c) => createEvent(c, { actingUserId: "u1", title: "t", type: "physical", startTime: "2030-01-01T00:00:00.000Z", endTime: "2030-01-01T02:00:00.000Z", timezone: "UTC", description: null, capacity: null, spaceId: null }), ["description", "capacity", "spaceId"]],
    ["createGroupConversation", (c) => createGroupConversation(c, { actingUserId: "u1", name: null, description: null }), ["name", "description"]],
    ["sendMessage", (c) => sendMessage(c, { actingUserId: "u1", conversationId: "c1", content: "hi", gif: null, parentMessageId: null, localId: null }), ["gif", "parentMessageId", "localId"]],
    ["signUp", (c) => signUp(c, { email: "a@b.co", password: "pw", name: null, username: null }), ["name", "username"]],
    ["createSpace", (c) => createSpace(c, { actingUserId: "u1", name: "S", slug: null, parentSpaceId: null }), ["slug", "parentSpaceId"]],
    ["mintReputationGrant", (c) => mintReputationGrant(c, { recipientId: "u2", spaceId: null, amount: 5, targetType: null, targetId: null }), ["spaceId", "targetType", "targetId"]],
    ["fetchOrCreateUserByForeignId", (c) => fetchOrCreateUserByForeignId(c, { foreignId: "f1", username: null, avatar: null }), ["username", "avatar"]],
    ["createReputationGrant", (c) => createReputationGrant(c, { actingUserId: "u1", recipientId: "u2", spaceId: null, amount: 5, targetType: null, targetId: null }), ["spaceId", "targetType", "targetId"]],
    ["requestConnection", (c) => requestConnection(c, { actingUserId: "u1", userId: "u2", message: null }), ["message"]],
    ["createWorkspace", (c) => createWorkspace(c, { actingUserId: "u1", name: "W", parentWorkspaceId: null }), ["parentWorkspaceId"]],
    ["createRule", (c) => createRule(c, { actingUserId: "u1", spaceId: "s1", title: "R", description: null }), ["description"]],
    ["createReport", (c) => createReport(c, { actingUserId: "u1", targetId: "e1", targetType: "entity", reason: "spam", details: null }), ["details"]],
    ["createNewCollection", (c) => createNewCollection(c, { actingUserId: "u1", collectionId: "col1", name: "C", metadata: null } as any), ["metadata"]],
  ];

  it.each(json)("%s as JSON", async (_fn, call, fields) => {
    const { client, projectInstance } = makeClient();
    await call(client);
    const [, body] = projectInstance.post.mock.calls[0];
    expect(body).not.toBeInstanceOf(FormData);
    for (const field of fields) {
      expect(body).not.toHaveProperty(field);
    }
  });
});

describe("node-sdk — createWorkspaceInvite sends `title: null`", () => {
  // The route updates a pending invitation on a re-invite: leaving `title` out
  // keeps the stored title, `null` clears it. So `title: null` is sent.
  it("sends title: null, and the invite target as given", async () => {
    const { client, projectInstance } = makeClient();
    await createWorkspaceInvite(client, { actingUserId: "u1", workspaceId: "w1", email: "a@b.co", username: null, title: null } as any);
    const [path, body] = projectInstance.post.mock.calls[0];
    expect(path).toBe("/workspaces/w1/invites");
    expect(body).toEqual({ actingUserId: "u1", email: "a@b.co", username: null, title: null });
  });

  it("leaves title out when it is left out", async () => {
    const { client, projectInstance } = makeClient();
    await createWorkspaceInvite(client, { actingUserId: "u1", workspaceId: "w1", email: "a@b.co" });
    const [, body] = projectInstance.post.mock.calls[0];
    expect(JSON.parse(JSON.stringify(body))).toEqual({ actingUserId: "u1", email: "a@b.co" });
  });
});

describe("node-sdk — a create sends actingUserId as given, null included", () => {
  // `actingUserId` steers the request; it isn't a stored field, and on the
  // server `null` there is a 400, not "act as the app". So it is never dropped.
  it("createEntity (JSON) sends actingUserId: null", async () => {
    const { client, projectInstance } = makeClient();
    await createEntity(client, { actingUserId: null, title: "t", spaceId: null } as any);
    const [, body] = projectInstance.post.mock.calls[0];
    expect(body).toEqual({ actingUserId: null, title: "t" });
  });

  it("createEntity with a file sends actingUserId as a form part", async () => {
    const { client, projectInstance } = makeClient();
    await createEntity(client, { actingUserId: null, title: "t", spaceId: null, images: imageList() } as any);
    const formData = projectInstance.post.mock.calls[0][1] as FormData;
    expect(formData.has("actingUserId")).toBe(true);
    expect(formData.has("spaceId")).toBe(false);
  });

  it("mintReputationGrant sends actingUserId: null", async () => {
    const { client, projectInstance } = makeClient();
    await mintReputationGrant(client, { actingUserId: null, userId: "u2", amount: 5, targetType: null, targetId: null } as any);
    const [, body] = projectInstance.post.mock.calls[0];
    expect(body).toEqual({ actingUserId: null, userId: "u2", amount: 5 });
  });

  it("fetchOrCreateUserByForeignId sends include: null as given", async () => {
    const { client, projectInstance } = makeClient();
    await fetchOrCreateUserByForeignId(client, { foreignId: "f1", include: null, avatar: null } as any);
    const [, body] = projectInstance.post.mock.calls[0];
    expect(body).toEqual({ foreignId: "f1", include: null });
  });
});

describe("node-sdk — an event update that switches kind, with a file", () => {
  it("sends the dates as `YYYY-MM-DD` text and the cleared times as empty parts", async () => {
    const { client, projectInstance } = makeClient();
    await updateEvent(client, {
      actingUserId: "u1", eventId: "ev1",
      startDate: "2026-12-20",
      endDate: "2026-12-21",
      startTime: null,
      endTime: null,
      timezone: null,
      coverFile: image(),
    });
    const [, body] = projectInstance.patch.mock.calls[0];
    const formData = body as FormData;
    expect(formData.get("startDate")).toBe("2026-12-20");
    expect(formData.get("endDate")).toBe("2026-12-21");
    expect(formData.get("startTime")).toBe("");
    expect(formData.get("endTime")).toBe("");
    expect(formData.get("timezone")).toBe("");
    expect(formValues(formData)).not.toContain("null");
  });
});
