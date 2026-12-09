import {
  createReputationGrant,
  mintReputationGrant,
  fetchManyReputationGrants,
} from "../src/modules/reputation";
import type { FetchManyReputationGrantsFilter } from "../src/modules/reputation/fetchManyReputationGrants";
import { fetchMessage, fetchConversationMessages } from "../src/modules/chat";
import { makeClient } from "./helpers/mockClient";

describe("node-sdk reputation — request shaping", () => {
  it("createReputationGrant posts /reputation-grants with actingUserId as the sender and recipientId as the target", async () => {
    const { client, projectInstance } = makeClient();
    await createReputationGrant(client, {
      actingUserId: "sender-1",
      recipientId: "recipient-1",
      amount: 25,
      spaceId: "space-1",
      note: "great answer",
      metadata: { source: "answer-card" },
      targetType: "comment",
      targetId: "comment-1",
    });
    expect(projectInstance.post).toHaveBeenCalledWith("/reputation-grants", {
      actingUserId: "sender-1",
      recipientId: "recipient-1",
      amount: 25,
      spaceId: "space-1",
      note: "great answer",
      metadata: { source: "answer-card" },
      targetType: "comment",
      targetId: "comment-1",
    });
  });

  it("createReputationGrant keeps the server's field names — no targetUserId alias", async () => {
    const { client, projectInstance } = makeClient();
    await createReputationGrant(client, {
      actingUserId: "sender-1",
      recipientId: "recipient-1",
      amount: 5,
    });
    const [, body] = projectInstance.post.mock.calls[0];
    expect(body).not.toHaveProperty("targetUserId");
    expect(body).not.toHaveProperty("userId");
  });

  it("mintReputationGrant posts /reputation-grants/mint with no actor field", async () => {
    const { client, projectInstance } = makeClient();
    await mintReputationGrant(client, {
      recipientId: "recipient-1",
      amount: 100,
      note: "weekly payout",
    });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/reputation-grants/mint",
      { recipientId: "recipient-1", amount: 100, note: "weekly payout" }
    );
    const [, body] = projectInstance.post.mock.calls[0];
    expect(body).not.toHaveProperty("actingUserId");
  });

  it("mintReputationGrant forwards a negative amount unchanged (deductions are mint-only)", async () => {
    const { client, projectInstance } = makeClient();
    await mintReputationGrant(client, { recipientId: "recipient-1", amount: -25 });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/reputation-grants/mint",
      { recipientId: "recipient-1", amount: -25 }
    );
  });

  it("fetchManyReputationGrants gets /reputation-grants with the full filter as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchManyReputationGrants(client, {
      recipientId: "recipient-1",
      page: 2,
      limit: 50,
      include: "user",
      actingUserId: "viewer-1",
      spaceReputation: { spaceId: "context" },
    });
    expect(projectInstance.get).toHaveBeenCalledWith("/reputation-grants", {
      params: {
        recipientId: "recipient-1",
        page: 2,
        limit: 50,
        include: "user",
        actingUserId: "viewer-1",
        spaceReputationId: "context",
      },
    });
  });

  it("fetchManyReputationGrants flattens the spaceReputation object — never bracket-encoded", async () => {
    const { client, projectInstance } = makeClient();
    await fetchManyReputationGrants(client, {
      senderId: "sender-1",
      spaceReputation: { spaceId: "space-1", includeDescendants: true },
    });
    expect(projectInstance.get).toHaveBeenCalledWith("/reputation-grants", {
      params: {
        senderId: "sender-1",
        spaceReputationId: "space-1",
        spaceReputationDescendants: true,
      },
    });
    const [, config] = projectInstance.get.mock.calls[0];
    expect(config.params).not.toHaveProperty("spaceReputation");
  });

  it("fetchManyReputationGrants passes the target filter shape through", async () => {
    const { client, projectInstance } = makeClient();
    await fetchManyReputationGrants(client, {
      targetType: "message",
      targetId: "message-1",
    });
    expect(projectInstance.get).toHaveBeenCalledWith("/reputation-grants", {
      params: { targetType: "message", targetId: "message-1" },
    });
  });
});

describe("node-sdk reputation — response mapping", () => {
  it("createReputationGrant returns the created grant row bare (not wrapped)", async () => {
    const { client, projectInstance } = makeClient();
    const grant = { id: "grant-1", sourceType: "user", amount: 25 };
    projectInstance.post.mockResolvedValueOnce({ data: grant });
    await expect(
      createReputationGrant(client, {
        actingUserId: "sender-1",
        recipientId: "recipient-1",
        amount: 25,
      })
    ).resolves.toEqual(grant);
  });

  it("fetchManyReputationGrants returns the page envelope plus the summary block", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = {
      data: [{ id: "grant-1" }],
      pagination: {
        page: 1,
        pageSize: 20,
        totalPages: 1,
        totalItems: 1,
        hasMore: false,
      },
      summary: { total: 120, count: 3, viewerTotal: 0 },
    };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });
    await expect(
      fetchManyReputationGrants(client, { targetType: "entity", targetId: "entity-1" })
    ).resolves.toEqual(envelope);
  });
});

describe("node-sdk reputation — client registration", () => {
  it("exposes the bound module on SublayClient (import / field / bindModule all wired)", async () => {
    // A module barrel that isn't imported in src/index.ts compiles cleanly and
    // is simply absent at runtime — this exercises all three edits at once.
    // The constructor is TS-private only; it exists at runtime.
    const { SublayClient } = await import("../src/index");
    const { client: http, projectInstance } = makeClient();
    const sublay = new (SublayClient as any)(http);

    expect(typeof sublay.reputation.createReputationGrant).toBe("function");
    expect(typeof sublay.reputation.mintReputationGrant).toBe("function");
    expect(typeof sublay.reputation.fetchManyReputationGrants).toBe("function");

    await sublay.reputation.mintReputationGrant({ recipientId: "r1", amount: 10 });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/reputation-grants/mint",
      { recipientId: "r1", amount: 10 }
    );
  });
});

describe("node-sdk reputation — chat grants include", () => {
  it("fetchMessage forwards include=grants (the Phase 3 single-message include)", async () => {
    const { client, projectInstance } = makeClient();
    await fetchMessage(client, {
      conversationId: "conversation-1",
      messageId: "message-1",
      actingUserId: "u1",
      include: "grants",
    });
    const [url, config] = projectInstance.get.mock.calls[0];
    expect(url).toBe(
      "/chat/conversations/conversation-1/messages/message-1"
    );
    expect(config.params.include).toBe("grants");
  });

  it("fetchConversationMessages joins a files+grants include array into one comma string", async () => {
    const { client, projectInstance } = makeClient();
    await fetchConversationMessages(client, {
      conversationId: "conversation-1",
      actingUserId: "u1",
      include: ["files", "grants"],
    });
    const [, config] = projectInstance.get.mock.calls[0];
    expect(config.params.include).toBe("files,grants");
  });
});

describe("node-sdk reputation — nullability contract", () => {
  it("pins note/spaceId as nullable and metadata as NOT nullable", async () => {
    // COMPILE-TIME assertions, checked by ts-jest's diagnostics. The server's
    // shared `metadataSchema` is `z.record(...).optional()` with NO
    // `.nullable()`, while `note` and `spaceId` are `.nullable().optional()`.
    // The `@ts-expect-error` fails this file's compile if anyone re-adds
    // `| null` to `metadata` — a shape the server answers with
    // 400 reputation-grant/invalid-body.
    const { client, projectInstance } = makeClient();

    await createReputationGrant(client, {
      actingUserId: "sender-1",
      recipientId: "recipient-1",
      amount: 5,
      spaceId: null,
      note: null,
      // @ts-expect-error metadata is not nullable — omit the key instead.
      metadata: null,
    });

    await mintReputationGrant(client, {
      recipientId: "recipient-1",
      amount: 5,
      spaceId: null,
      note: null,
      // @ts-expect-error metadata is not nullable — omit the key instead.
      metadata: null,
    });

    expect(projectInstance.post).toHaveBeenCalledTimes(2);
  });

  it("omitting metadata leaves the key off the wire entirely", async () => {
    const { client, projectInstance } = makeClient();
    await createReputationGrant(client, {
      actingUserId: "sender-1",
      recipientId: "recipient-1",
      amount: 5,
    });
    const [, body] = projectInstance.post.mock.calls[0];
    expect(body).not.toHaveProperty("metadata");
  });
});

describe("node-sdk reputation — target pair contract", () => {
  // COMPILE-TIME assertions, checked by ts-jest's diagnostics. The server
  // applies a shared `bothOrNeitherTarget` refinement to both write bodies and
  // the equivalent rule to the list query, answering a half-filled target with
  // `400 reputation-grant/invalid-body` / `invalid-query`. The
  // `@ts-expect-error` lines below fail this file's compile if anyone flattens
  // `ReputationGrantTargetFilter` back into two independent optional fields.
  it("rejects a half-filled target at compile time on createReputationGrant", async () => {
    const { client, projectInstance } = makeClient();

    // @ts-expect-error targetType without targetId is a half-filled target.
    await createReputationGrant(client, {
      actingUserId: "sender-1",
      recipientId: "recipient-1",
      amount: 5,
      targetType: "entity",
    });

    // @ts-expect-error targetId without targetType is a half-filled target.
    await createReputationGrant(client, {
      actingUserId: "sender-1",
      recipientId: "recipient-1",
      amount: 5,
      targetId: "entity-1",
    });

    // Both keys omitted: the targetless grant, which is valid.
    await createReputationGrant(client, {
      actingUserId: "sender-1",
      recipientId: "recipient-1",
      amount: 5,
    });
    const [, targetless] = projectInstance.post.mock.calls[2];
    expect(targetless).not.toHaveProperty("targetType");
    expect(targetless).not.toHaveProperty("targetId");

    // The complete pair.
    await createReputationGrant(client, {
      actingUserId: "sender-1",
      recipientId: "recipient-1",
      amount: 5,
      targetType: "entity",
      targetId: "entity-1",
    });
    const [, paired] = projectInstance.post.mock.calls[3];
    expect(paired).toMatchObject({
      targetType: "entity",
      targetId: "entity-1",
    });
  });

  it("rejects a half-filled target at compile time on mintReputationGrant", async () => {
    const { client, projectInstance } = makeClient();

    // @ts-expect-error targetType without targetId is a half-filled target.
    await mintReputationGrant(client, {
      recipientId: "recipient-1",
      amount: 5,
      targetType: "comment",
    });

    // @ts-expect-error targetId without targetType is a half-filled target.
    await mintReputationGrant(client, {
      recipientId: "recipient-1",
      amount: 5,
      targetId: "comment-1",
    });

    await mintReputationGrant(client, { recipientId: "recipient-1", amount: 5 });
    await mintReputationGrant(client, {
      recipientId: "recipient-1",
      amount: 5,
      targetType: "comment",
      targetId: "comment-1",
    });
    expect(projectInstance.post).toHaveBeenCalledTimes(4);
  });

  it("rejects a half-filled target at compile time on fetchManyReputationGrants", async () => {
    const { client, projectInstance } = makeClient();

    // @ts-expect-error targetType without targetId is a half-filled target.
    await fetchManyReputationGrants(client, { targetType: "message" });

    // @ts-expect-error targetId without targetType is a half-filled target.
    await fetchManyReputationGrants(client, { targetId: "message-1" });

    // A different filter shape with a stray half target is rejected too — the
    // pairing rule is independent of which shape the caller meant to use.
    // @ts-expect-error recipientId does not license a lone targetType.
    await fetchManyReputationGrants(client, { recipientId: "r1", targetType: "entity" });

    await fetchManyReputationGrants(client, { recipientId: "r1" });
    await fetchManyReputationGrants(client, {
      targetType: "message",
      targetId: "message-1",
    });
    const [, complete] = projectInstance.get.mock.calls[4];
    expect(complete.params).toMatchObject({
      targetType: "message",
      targetId: "message-1",
    });
  });

  it("takes a null target pair on the writes as no target, and sends neither key", async () => {
    // The server reads `null` (or an empty string) on `targetType` /
    // `targetId` as "left out" on a grant write, so the write props use
    // `NullableReputationGrantTargetFilter`; a create leaves `null` fields out.
    const { client, projectInstance } = makeClient();

    await createReputationGrant(client, {
      actingUserId: "sender-1",
      recipientId: "recipient-1",
      amount: 5,
      targetType: null,
      targetId: null,
    });
    expect(projectInstance.post.mock.calls[0][1]).toEqual({
      actingUserId: "sender-1",
      recipientId: "recipient-1",
      amount: 5,
    });

    await mintReputationGrant(client, {
      recipientId: "recipient-1",
      amount: 5,
      targetType: null,
      targetId: null,
    });
    expect(projectInstance.post.mock.calls[1][1]).toEqual({
      recipientId: "recipient-1",
      amount: 5,
    });
  });

  it("rejects an explicit null target on fetchManyReputationGrants at compile time — a query can't carry null", async () => {
    const { client, projectInstance } = makeClient();

    await fetchManyReputationGrants(client, {
      recipientId: "r1",
      // @ts-expect-error the list's target pair is not nullable — omit both keys.
      targetType: null,
      // @ts-expect-error the list's target pair is not nullable — omit both keys.
      targetId: null,
    });

    expect(projectInstance.get).toHaveBeenCalledTimes(1);
  });

  it("requires exactly one filter shape at compile time on fetchManyReputationGrants", async () => {
    const { client, projectInstance } = makeClient();

    // @ts-expect-error a filter shape is required.
    await fetchManyReputationGrants(client, {});

    // @ts-expect-error the filter shapes are mutually exclusive.
    await fetchManyReputationGrants(client, { recipientId: "r1", senderId: "s1" });

    await fetchManyReputationGrants(client, {
      senderId: "s1",
      // @ts-expect-error the filter shapes are mutually exclusive.
      targetType: "entity",
      targetId: "entity-1",
    });

    expect(projectInstance.get).toHaveBeenCalledTimes(3);
  });

  it("lets a caller choose the filter conditionally via the exported filter type", async () => {
    // An inline `...(item ? { targetType, targetId } : { recipientId })`
    // widens the keys and matches no branch, so name the type on a helper and
    // spread that instead.
    const { client, projectInstance } = makeClient();
    const filterFor = (item: { id: string } | null): FetchManyReputationGrantsFilter =>
      item ? { targetType: "entity", targetId: item.id } : { recipientId: "r1" };

    await fetchManyReputationGrants(client, { ...filterFor(null) });
    await fetchManyReputationGrants(client, { ...filterFor({ id: "entity-1" }) });

    expect(projectInstance.get.mock.calls[0][1].params).toMatchObject({
      recipientId: "r1",
    });
    expect(projectInstance.get.mock.calls[0][1].params).not.toHaveProperty(
      "targetType"
    );
    expect(projectInstance.get.mock.calls[1][1].params).toMatchObject({
      targetType: "entity",
      targetId: "entity-1",
    });
  });
});
