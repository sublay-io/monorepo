import {
  createRule,
  deleteRule,
  fetchSpaceRules,
  fetchRule,
  fetchSpaceConversation,
  handleSpaceReport,
  moderateSpaceChatMessage,
  moderateSpaceComment,
  moderateSpaceEntity,
  reorderRules,
  updateRule,
} from "../src/modules/spaces";
import { makeClient } from "./helpers/mockClient";

describe("node-sdk spaces (moderation/reports) — request shaping", () => {
  it("handleSpaceReport patches the one report route with the actions, keeping spaceId/reportId in the path", async () => {
    const { client, projectInstance } = makeClient();
    await handleSpaceReport(client, {
      spaceId: "s1",
      reportId: "r1",
      actions: ["remove-entity", "ban-user"],
      summary: "Spam",
      moderationReason: "Spam links",
      banReason: "spam",
      actingUserId: "u-actor",
    });
    expect(projectInstance.patch).toHaveBeenCalledWith("/spaces/s1/reports/r1", {
      actions: ["remove-entity", "ban-user"],
      summary: "Spam",
      moderationReason: "Spam links",
      banReason: "spam",
      actingUserId: "u-actor",
    });
  });

  it.each([["remove-comment"], ["remove-message"], ["dismiss"]] as const)(
    "handleSpaceReport sends the %s action to the same route",
    async (action) => {
      const { client, projectInstance } = makeClient();
      await handleSpaceReport(client, { spaceId: "s1", reportId: "r1", actions: [action], summary: "handled", actingUserId: "u-actor" });
      expect(projectInstance.patch).toHaveBeenCalledWith("/spaces/s1/reports/r1", {
        actions: [action], summary: "handled", actingUserId: "u-actor",
      });
    },
  );

  it("handleSpaceReport sends no target and no ban target: the server reads both from the report", async () => {
    const { client, projectInstance } = makeClient();
    await handleSpaceReport(client, {
      spaceId: "s1",
      reportId: "r1",
      actions: ["ban-user"],
      summary: "banned",
      banReason: "spam",
      actingUserId: "u-actor",
    });
    const [, body] = projectInstance.patch.mock.calls[0];
    for (const key of ["entityId", "commentId", "messageId", "userId", "spaceId", "reportId"]) {
      expect(body).not.toHaveProperty(key);
    }
  });

  it("moderateSpaceEntity strips spaceId/entityId into the path and patches the rest", async () => {
    const { client, projectInstance } = makeClient();
    await moderateSpaceEntity(client, {
      spaceId: "s1",
      entityId: "e1",
      action: "remove",
      moderationReason: "spam",
      actingUserId: "u-actor",
    });
    expect(projectInstance.patch).toHaveBeenCalledWith(
      "/spaces/s1/entities/e1/moderation",
      { action: "remove", moderationReason: "spam", actingUserId: "u-actor" },
    );
  });

  it("moderateSpaceComment strips spaceId/commentId into the path and patches the rest", async () => {
    const { client, projectInstance } = makeClient();
    await moderateSpaceComment(client, {
      spaceId: "s1",
      commentId: "c1",
      action: "approve",
      actingUserId: "u-actor",
    });
    expect(projectInstance.patch).toHaveBeenCalledWith(
      "/spaces/s1/comments/c1/moderation",
      { action: "approve", actingUserId: "u-actor" },
    );
  });

  it("moderateSpaceComment sends moderationReason", async () => {
    const { client, projectInstance } = makeClient();
    await moderateSpaceComment(client, {
      spaceId: "s1",
      commentId: "c1",
      action: "remove",
      moderationReason: "harassment",
      actingUserId: "u-actor",
    });
    expect(projectInstance.patch).toHaveBeenCalledWith(
      "/spaces/s1/comments/c1/moderation",
      { action: "remove", moderationReason: "harassment", actingUserId: "u-actor" },
    );
  });

  it("fetchSpaceConversation sends actingUserId as a param", async () => {
    const { client, projectInstance } = makeClient();
    await fetchSpaceConversation(client, { spaceId: "s1", actingUserId: "u1" });
    expect(projectInstance.get).toHaveBeenCalledWith("/spaces/s1/conversation", {
      params: { actingUserId: "u1" },
    });
  });

  it("moderateSpaceChatMessage sends the body as-is, including actingUserId, with no extra client-side gating", async () => {
    const { client, projectInstance } = makeClient();
    await moderateSpaceChatMessage(client, {
      spaceId: "s1",
      messageId: "msg1",
      action: "remove",
      moderationReason: "abuse",
      actingUserId: "mod1",
    });
    expect(projectInstance.patch).toHaveBeenCalledWith(
      "/spaces/s1/chat/messages/msg1/moderation",
      { action: "remove", moderationReason: "abuse", actingUserId: "mod1" },
    );
  });

  it("createRule strips spaceId into the path and posts the rest", async () => {
    const { client, projectInstance } = makeClient();
    await createRule(client, { spaceId: "s1", title: "Be nice", actingUserId: "u-actor" });
    expect(projectInstance.post).toHaveBeenCalledWith("/spaces/s1/rules", {
      title: "Be nice",
      actingUserId: "u-actor",
    });
  });

  it("updateRule strips spaceId/ruleId into the path and patches the rest", async () => {
    const { client, projectInstance } = makeClient();
    await updateRule(client, {
      spaceId: "s1",
      ruleId: "r1",
      title: "Updated",
      actingUserId: "u-actor",
    });
    expect(projectInstance.patch).toHaveBeenCalledWith("/spaces/s1/rules/r1", {
      title: "Updated",
      actingUserId: "u-actor",
    });
  });

  it("deleteRule deletes /spaces/:id/rules/:ruleId sending actingUserId as a param", async () => {
    const { client, projectInstance } = makeClient();
    await deleteRule(client, { spaceId: "s1", ruleId: "r1", actingUserId: "u-actor" });
    expect(projectInstance.delete).toHaveBeenCalledWith("/spaces/s1/rules/r1", {
      params: { actingUserId: "u-actor" },
    });
  });

  it("fetchRule hits /spaces/:id/rules/:ruleId, actingUserId as a param", async () => {
    const { client, projectInstance } = makeClient();
    await fetchRule(client, { spaceId: "s1", ruleId: "r1", actingUserId: "u1" });
    expect(projectInstance.get).toHaveBeenCalledWith("/spaces/s1/rules/r1", {
      params: { actingUserId: "u1" },
    });
  });

  it("fetchSpaceRules hits /spaces/:id/rules, actingUserId as a param", async () => {
    const { client, projectInstance } = makeClient();
    await fetchSpaceRules(client, { spaceId: "s1", actingUserId: "u1" });
    expect(projectInstance.get).toHaveBeenCalledWith("/spaces/s1/rules", {
      params: { actingUserId: "u1" },
    });
  });

  it("fetchSpaceRules without actingUserId sends no actingUserId (the anonymous view)", async () => {
    const { client, projectInstance } = makeClient();
    await fetchSpaceRules(client, { spaceId: "s1" });
    expect(projectInstance.get).toHaveBeenCalledWith("/spaces/s1/rules", {
      params: { actingUserId: undefined },
    });
  });

  it("reorderRules posts the reorder route with ruleIds and actingUserId in the body", async () => {
    const { client, projectInstance } = makeClient();
    await reorderRules(client, { spaceId: "s1", ruleIds: ["r2", "r1"], actingUserId: "u-actor" });
    expect(projectInstance.post).toHaveBeenCalledWith("/spaces/s1/rules/reorder", {
      ruleIds: ["r2", "r1"],
      actingUserId: "u-actor",
    });
  });
});

describe("node-sdk spaces (moderation/reports) — response mapping", () => {
  it("handleSpaceReport resolves to undefined on the 204 empty body", async () => {
    const { client, projectInstance } = makeClient();
    projectInstance.patch.mockResolvedValueOnce({ status: 204, data: "" });
    await expect(
      handleSpaceReport(client, { spaceId: "s1", reportId: "r1", actions: ["dismiss"], summary: "dismissed", actingUserId: "u-actor" }),
    ).resolves.toBeUndefined();
  });

  it("moderateSpaceEntity returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const result = { moderationStatus: "removed" as const };
    projectInstance.patch.mockResolvedValueOnce({ data: result });
    await expect(
      moderateSpaceEntity(client, {
        spaceId: "s1",
        entityId: "e1",
        action: "remove",
        actingUserId: "u-actor",
      }),
    ).resolves.toEqual(result);
  });

  it("moderateSpaceComment returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const result = { moderationStatus: "removed" as const };
    projectInstance.patch.mockResolvedValueOnce({ data: result });
    await expect(
      moderateSpaceComment(client, {
        spaceId: "s1",
        commentId: "c1",
        action: "approve",
        actingUserId: "u-actor",
      }),
    ).resolves.toEqual(result);
  });

  it("fetchSpaceConversation returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const conversation = { id: "conv1" };
    projectInstance.get.mockResolvedValueOnce({ data: conversation });
    await expect(
      fetchSpaceConversation(client, { spaceId: "s1", actingUserId: "u1" }),
    ).resolves.toEqual(conversation);
  });

  it("moderateSpaceChatMessage returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const result = { moderationStatus: "removed" as const };
    projectInstance.patch.mockResolvedValueOnce({ data: result });
    await expect(
      moderateSpaceChatMessage(client, {
        spaceId: "s1",
        messageId: "msg1",
        action: "remove",
        actingUserId: "u-actor",
      }),
    ).resolves.toEqual(result);
  });

  it("createRule returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const rule = { id: "r1", title: "Be nice" };
    projectInstance.post.mockResolvedValueOnce({ data: rule });
    await expect(
      createRule(client, { spaceId: "s1", title: "Be nice", actingUserId: "u-actor" }),
    ).resolves.toEqual(rule);
  });

  it("updateRule returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const rule = { id: "r1", title: "Updated" };
    projectInstance.patch.mockResolvedValueOnce({ data: rule });
    await expect(
      updateRule(client, {
        spaceId: "s1",
        ruleId: "r1",
        title: "Updated",
        actingUserId: "u-actor",
      }),
    ).resolves.toEqual(rule);
  });

  it("deleteRule resolves with nothing (204)", async () => {
    const { client, projectInstance } = makeClient();
    projectInstance.delete.mockResolvedValueOnce({ data: "", status: 204 });
    await expect(
      deleteRule(client, { spaceId: "s1", ruleId: "r1", actingUserId: "u-actor" }),
    ).resolves.toBeUndefined();
  });

  it("fetchRule returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const rule = { id: "r1", title: "Be nice" };
    projectInstance.get.mockResolvedValueOnce({ data: rule });
    await expect(fetchRule(client, { spaceId: "s1", ruleId: "r1" })).resolves.toEqual(
      rule,
    );
  });

  it("fetchSpaceRules returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const result = { data: [{ id: "r1" }] };
    projectInstance.get.mockResolvedValueOnce({ data: result });
    await expect(fetchSpaceRules(client, { spaceId: "s1" })).resolves.toEqual(result);
  });

  it("reorderRules returns the { data } body", async () => {
    const { client, projectInstance } = makeClient();
    const rules = [{ id: "r2" }, { id: "r1" }];
    projectInstance.post.mockResolvedValueOnce({ data: { data: rules } });
    await expect(
      reorderRules(client, { spaceId: "s1", ruleIds: ["r2", "r1"], actingUserId: "u-actor" }),
    ).resolves.toEqual({ data: rules });
  });
});
