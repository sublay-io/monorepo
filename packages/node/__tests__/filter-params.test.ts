import { fetchManyEntities } from "../src/modules/entities/fetchManyEntities";
import { fetchManyEvents } from "../src/modules/events/fetchManyEvents";
import { fetchManyComments } from "../src/modules/comments/fetchManyComments";
import { fetchCommentsByUserId } from "../src/modules/users/fetchCommentsByUserId";
import { fetchCollectionEntities } from "../src/modules/collections/fetchCollectionEntities";
import { makeClient } from "./helpers/mockClient";

const paramsOf = (get: jest.Mock) => get.mock.calls[0][1].params;

// The API's filter flags are "true" / "false" strings; the SDK takes real
// booleans and sends those strings.
describe("filter flags: booleans on the wire as \"true\" / \"false\"", () => {
  it("fetchManyEntities: hasTitle / hasContent / hasAttachments", async () => {
    const { client, projectInstance } = makeClient();
    await fetchManyEntities(client, {
      titleFilters: { hasTitle: true, includes: ["a"] },
      contentFilters: { hasContent: false },
      attachmentsFilters: { hasAttachments: true },
    });
    expect(paramsOf(projectInstance.get)).toMatchObject({
      titleFilters: { hasTitle: "true", includes: ["a"] },
      contentFilters: { hasContent: "false" },
      attachmentsFilters: { hasAttachments: "true" },
    });
  });

  it("fetchManyEntities leaves an unset flag out", async () => {
    const { client, projectInstance } = makeClient();
    await fetchManyEntities(client, { titleFilters: { includes: "a" } });
    const params = paramsOf(projectInstance.get);
    expect(params.titleFilters.hasTitle).toBeUndefined();
    expect(params.contentFilters).toBeUndefined();
    expect(params.attachmentsFilters).toBeUndefined();
  });

  it("fetchManyEvents: hasTitle / hasDescription", async () => {
    const { client, projectInstance } = makeClient();
    await fetchManyEvents(client, {
      timezone: "UTC",
      titleFilters: { hasTitle: false },
      descriptionFilters: { hasDescription: true, includes: "x" },
    });
    expect(paramsOf(projectInstance.get)).toMatchObject({
      titleFilters: { hasTitle: "false" },
      descriptionFilters: { hasDescription: "true", includes: "x" },
    });
  });

  it("type: the flags are booleans, not strings", () => {
    // @ts-expect-error — hasTitle is a boolean
    const bad: Parameters<typeof fetchManyEntities>[1] = { titleFilters: { hasTitle: "true" } };
    // @ts-expect-error — hasDescription is a boolean
    const badEvent: Parameters<typeof fetchManyEvents>[1] = { descriptionFilters: { hasDescription: "false" } };
    expect([bad, badEvent]).toHaveLength(2);
  });
});

// sortByReaction only with sortBy "top", replySortByReaction only with
// replySortBy "top": the server refuses them otherwise (400), so the SDK
// leaves them out.
describe("reaction sorts are sent only with top", () => {
  it("fetchManyComments drops both without top, sends each with its own top", async () => {
    const { client, projectInstance } = makeClient();
    await fetchManyComments(client, {
      entityId: "e1",
      sortBy: "createdAt",
      sortByReaction: "like",
      replyDepth: 1,
      replySortByReaction: "love", actingUserId: "u0",
    });
    await fetchManyComments(client, {
      entityId: "e1",
      sortBy: "top",
      sortByReaction: "like",
      replyDepth: 1,
      replySortBy: "top",
      replySortByReaction: "love", actingUserId: "u0",
    });
    const [dropped, sent] = projectInstance.get.mock.calls.map((c: any[]) => c[1].params);
    expect(dropped).not.toHaveProperty("sortByReaction");
    expect(dropped).not.toHaveProperty("replySortByReaction");
    expect(sent).toMatchObject({ sortByReaction: "like", replySortByReaction: "love" });
  });

  it("fetchManyComments: the level's top doesn't make replies top", async () => {
    const { client, projectInstance } = makeClient();
    await fetchManyComments(client, {
      entityId: "e1",
      sortBy: "top",
      replyDepth: 1,
      replySortByReaction: "love", actingUserId: "u0",
    });
    expect(paramsOf(projectInstance.get).replySortByReaction).toBeUndefined();
  });

  it("fetchCommentsByUserId drops sortByReaction without top", async () => {
    const { client, projectInstance } = makeClient();
    await fetchCommentsByUserId(client, { userId: "u1", sortByReaction: "like", actingUserId: "u0" });
    await fetchCommentsByUserId(client, { userId: "u1", sortBy: "top", sortByReaction: "like", actingUserId: "u0" });
    const [dropped, sent] = projectInstance.get.mock.calls.map((c: any[]) => c[1].params);
    expect(dropped.sortByReaction).toBeUndefined();
    expect(sent.sortByReaction).toBe("like");
  });

  it("fetchManyEntities drops sortByReaction without top", async () => {
    const { client, projectInstance } = makeClient();
    await fetchManyEntities(client, { sortBy: "createdAt", sortByReaction: "like" });
    await fetchManyEntities(client, { sortBy: "top", sortByReaction: "like" });
    const [dropped, sent] = projectInstance.get.mock.calls.map((c: any[]) => c[1].params);
    expect(dropped.sortByReaction).toBeUndefined();
    expect(sent.sortByReaction).toBe("like");
  });

  it("fetchCollectionEntities drops sortByReaction without top", async () => {
    const { client, projectInstance } = makeClient();
    await fetchCollectionEntities(client, { collectionId: "c1", sortByReaction: "like", actingUserId: "u0" });
    await fetchCollectionEntities(client, { collectionId: "c1", sortBy: "top", sortByReaction: "like", actingUserId: "u0" });
    const [dropped, sent] = projectInstance.get.mock.calls.map((c: any[]) => c[1].params);
    expect(dropped.sortByReaction).toBeUndefined();
    expect(sent.sortByReaction).toBe("like");
  });
});


describe("followedOnly", () => {
  it("goes out as \"true\" / \"false\" and is left out when not set", async () => {
    const get = jest.fn().mockResolvedValue({ data: { data: [], pagination: {} } });
    const client = { projectInstance: { get } } as never;
    await fetchManyEntities(client, { followedOnly: true });
    expect(get.mock.calls[0][1].params.followedOnly).toBe("true");
    await fetchManyEntities(client, {});
    expect(get.mock.calls[1][1].params.followedOnly).toBeUndefined();
  });
});
