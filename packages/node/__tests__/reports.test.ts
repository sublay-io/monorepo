import { createReport, fetchModeratedReports } from "../src/modules/reports";
import { makeClient } from "./helpers/mockClient";

describe("node-sdk reports — request shaping", () => {
  it("createReport posts the full body to /reports", async () => {
    const { client, projectInstance } = makeClient();
    await createReport(client, {
      actingUserId: "u1",
      targetType: "entity",
      targetId: "e1",
      reason: "spam",
    });
    expect(projectInstance.post).toHaveBeenCalledWith("/reports", {
      actingUserId: "u1",
      targetType: "entity",
      targetId: "e1",
      reason: "spam",
    });
  });

  it("createReport posts a message report to /reports with no conversationId", async () => {
    const { client, projectInstance } = makeClient();
    await createReport(client, {
      actingUserId: "u1",
      targetType: "message",
      targetId: "m1",
      reason: "harassment",
    });
    // Chat message reports go through the shared endpoint; the server resolves
    // the conversation from the message id.
    expect(projectInstance.post).toHaveBeenCalledWith("/reports", {
      actingUserId: "u1",
      targetType: "message",
      targetId: "m1",
      reason: "harassment",
    });
  });

  it("fetchModeratedReports hits /reports/moderated with the full body as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchModeratedReports(client, { actingUserId: "u1", status: "pending" });
    expect(projectInstance.get).toHaveBeenCalledWith("/reports/moderated", {
      params: { actingUserId: "u1", status: "pending" },
    });
  });
});

describe("node-sdk reports — response mapping", () => {
  it("createReport returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const result = {
      id: "ur1",
      targetId: "e1",
      targetType: "entity",
      reason: "spam",
      details: null,
      createdAt: "now",
    };
    projectInstance.post.mockResolvedValueOnce({ status: 201, data: result });
    await expect(
      createReport(client, {
        actingUserId: "u1",
        targetType: "entity",
        targetId: "e1",
        reason: "spam",
      }),
    ).resolves.toEqual(result);
  });

  it("fetchModeratedReports returns the full PaginatedResponse envelope", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = { data: [{ id: "rep1" }], pagination: { page: 1, limit: 10, total: 1 } };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });
    await expect(
      fetchModeratedReports(client, { actingUserId: "u1" }),
    ).resolves.toEqual(envelope);
  });
});
