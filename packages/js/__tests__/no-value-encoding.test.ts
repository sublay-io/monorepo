import { updateUser, requestConnection } from "../src/modules/users";
import { createSpace, updateSpace, createRule } from "../src/modules/spaces";
import { createEntity, updateEntity } from "../src/modules/entities";
import { createEvent, updateEvent } from "../src/modules/events";
import {
  createGroupConversation,
  sendMessage,
  updateConversation,
} from "../src/modules/chat";
import { createComment } from "../src/modules/comments";
import { createReputationGrant } from "../src/modules/reputation";
import {
  createWorkspace,
  createWorkspaceInvite,
} from "../src/modules/workspaces";
import { createReport } from "../src/modules/reports";
import { createNewCollection } from "../src/modules/collections";
import { signUp } from "../src/modules/auth";
import { makeClient } from "./helpers/client";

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
const image = () => ({ file: new Blob(["a"], { type: "image/png" }), options });
const imageList = () => ({
  files: [new Blob(["a"], { type: "image/png" })],
  options,
});

function formValues(formData: FormData): string[] {
  return [...formData.values()].filter((v): v is string => typeof v === "string");
}

describe("js-sdk — an update with a file sends a null field as an empty form part", () => {
  it.each([
    ["updateUser", (c: any) => updateUser(c, { userId: "u1", bio: null, avatar: null, avatarFile: image() }), ["bio", "avatar"]],
    ["updateSpace", (c: any) => updateSpace(c, { spaceId: "s1", description: null, slug: null, bannerFile: image() }), ["description", "slug"]],
    ["updateEntity", (c: any) => updateEntity(c, { entityId: "e1", title: null, content: null, location: null, images: imageList() }), ["title", "content", "location"]],
    ["updateEvent", (c: any) => updateEvent(c, { eventId: "ev1", description: null, capacity: null, location: null, coverFile: image() }), ["description", "capacity", "location"]],
    ["updateConversation", (c: any) => updateConversation(c, { conversationId: "c1", name: null, description: null, avatarFile: image() }), ["name", "description"]],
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
    await updateEvent(client, { eventId: "ev1", description: null });
    expect(projectInstance.patch).toHaveBeenCalledWith("/events/ev1", { description: null });
  });
});

describe("js-sdk — a create leaves its null fields out", () => {
  // [name, call with files, call without files, the null fields]
  const uploads: [string, (c: any) => Promise<unknown>, string[]][] = [
    ["createComment", (c) => createComment(c, { entityId: "e1", content: "hi", gif: null, parentCommentId: null, foreignId: null, images: imageList() }), ["gif", "parentCommentId", "foreignId"]],
    ["createEntity", (c) => createEntity(c, { title: "t", sourceId: null, spaceId: null, location: null, images: imageList() }), ["sourceId", "spaceId", "location"]],
    ["createEvent", (c) => createEvent(c, { title: "t", type: "physical", startTime: "2030-01-01T00:00:00.000Z", endTime: "2030-01-01T02:00:00.000Z", timezone: "UTC", description: null, capacity: null, spaceId: null, coverFile: image() }), ["description", "capacity", "spaceId"]],
    ["createGroupConversation", (c) => createGroupConversation(c, { name: null, description: null, avatarFile: image() }), ["name", "description"]],
    ["sendMessage", (c) => sendMessage(c, { conversationId: "c1", content: null, gif: null, parentMessageId: null, images: imageList() }), ["content", "gif", "parentMessageId"]],
    ["signUp", (c) => signUp(c, { email: "a@b.co", password: "pw", name: null, username: null, avatarFile: image() }), ["name", "username"]],
    ["createSpace", (c) => createSpace(c, { name: "S", slug: null, parentSpaceId: null, avatarFile: image() }), ["slug", "parentSpaceId"]],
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
    ["createComment", (c) => createComment(c, { entityId: "e1", content: "hi", gif: null, parentCommentId: null, foreignId: null }), ["gif", "parentCommentId", "foreignId"]],
    ["createEntity", (c) => createEntity(c, { title: "t", sourceId: null, spaceId: null, location: null }), ["sourceId", "spaceId", "location"]],
    ["createEvent", (c) => createEvent(c, { title: "t", type: "physical", startTime: "2030-01-01T00:00:00.000Z", endTime: "2030-01-01T02:00:00.000Z", timezone: "UTC", description: null, capacity: null, spaceId: null }), ["description", "capacity", "spaceId"]],
    ["createGroupConversation", (c) => createGroupConversation(c, { name: null, description: null }), ["name", "description"]],
    ["sendMessage", (c) => sendMessage(c, { conversationId: "c1", content: "hi", gif: null, parentMessageId: null, localId: null }), ["gif", "parentMessageId", "localId"]],
    ["signUp", (c) => signUp(c, { email: "a@b.co", password: "pw", name: null, username: null }), ["name", "username"]],
    ["createSpace", (c) => createSpace(c, { name: "S", slug: null, parentSpaceId: null }), ["slug", "parentSpaceId"]],
    ["createReputationGrant", (c) => createReputationGrant(c, { recipientId: "u2", spaceId: null, amount: 5, targetType: null, targetId: null }), ["spaceId", "targetType", "targetId"]],
    ["requestConnection", (c) => requestConnection(c, { userId: "u2", message: null }), ["message"]],
    ["createWorkspace", (c) => createWorkspace(c, { name: "W", parentWorkspaceId: null }), ["parentWorkspaceId"]],
    ["createRule", (c) => createRule(c, { spaceId: "s1", title: "R", description: null }), ["description"]],
    ["createReport", (c) => createReport(c, { targetId: "e1", targetType: "entity", reason: "spam", details: null }), ["details"]],
    ["createNewCollection", (c) => createNewCollection(c, { collectionId: "col1", name: "C", metadata: null } as any), ["metadata"]],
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

describe("js-sdk — createWorkspaceInvite sends `title: null`", () => {
  // The route updates a pending invitation on a re-invite: leaving `title` out
  // keeps the stored title, `null` clears it. So `title: null` is sent.
  it("sends title: null, and the invite target as given", async () => {
    const { client, projectInstance } = makeClient();
    await createWorkspaceInvite(client, { workspaceId: "w1", email: "a@b.co", username: null, title: null } as any);
    const [path, body] = projectInstance.post.mock.calls[0];
    expect(path).toBe("/workspaces/w1/invites");
    expect(body).toEqual({ email: "a@b.co", username: null, title: null });
  });

  it("leaves title out when it is left out", async () => {
    const { client, projectInstance } = makeClient();
    await createWorkspaceInvite(client, { workspaceId: "w1", email: "a@b.co" });
    const [, body] = projectInstance.post.mock.calls[0];
    expect(JSON.parse(JSON.stringify(body))).toEqual({ email: "a@b.co" });
  });
});

describe("js-sdk — an event update that switches kind, with a file", () => {
  it("sends the dates as `YYYY-MM-DD` text and the cleared times as empty parts", async () => {
    const { client, projectInstance } = makeClient();
    await updateEvent(client, {
      eventId: "ev1",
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
