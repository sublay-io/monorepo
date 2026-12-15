import { matchUsers, searchContent, searchSpaces, searchUsers } from "../src/modules/search";
import type { MatchUsersResponse } from "../src/modules/search/matchUsers";
import { makeClient } from "./helpers/client";
import { fetchAiUsage } from "../src/modules/ai";

describe("js-sdk search — request shaping", () => {
  it("searchContent posts everything in the body, the space-reputation options too", async () => {
    const { client, projectInstance } = makeClient();
    await searchContent(client, {
      query: "hello",
      sourceTypes: ["entity"],
      spaceReputation: { spaceId: "rep1", includeDescendants: true },
    });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/search/content",
      {
        query: "hello",
        sourceTypes: ["entity"],
        spaceReputationId: "rep1",
        spaceReputationDescendants: true,
      }
    );
    expect(projectInstance.post.mock.calls[0]).toHaveLength(2);
  });

  it("searchContent sends no space-reputation keys and no query when they are omitted", async () => {
    const { client, projectInstance } = makeClient();
    await searchContent(client, { query: "hello" });
    expect(projectInstance.post.mock.calls[0]).toEqual([
      "/search/content",
      { query: "hello" },
    ]);
  });

  it("searchUsers posts the full body to /search/users", async () => {
    const { client, projectInstance } = makeClient();
    await searchUsers(client, { query: "ali", limit: 5 });
    expect(projectInstance.post).toHaveBeenCalledWith("/search/users", {
      query: "ali",
      limit: 5,
    });
  });

  it("searchSpaces posts the full body to /search/spaces", async () => {
    const { client, projectInstance } = makeClient();
    await searchSpaces(client, { query: "design", limit: 5 });
    expect(projectInstance.post).toHaveBeenCalledWith("/search/spaces", {
      query: "design",
      limit: 5,
    });
  });

  it("matchUsers POSTs the full body to /match/users", async () => {
    const { client, projectInstance } = makeClient();
    await matchUsers(client, {
      mode: "directed",
      query: "biotech",
      limit: 10,
      spaceId: "space-1",
      includeChildSpaces: true,
      includeSampleContent: true,
      excludeSelf: false,
    });
    expect(projectInstance.post).toHaveBeenCalledWith("/match/users", {
      mode: "directed",
      query: "biotech",
      limit: 10,
      spaceId: "space-1",
      includeChildSpaces: true,
      includeSampleContent: true,
      excludeSelf: false,
    });
  });

  it("matchUsers passes a minimal passive body through unchanged", async () => {
    const { client, projectInstance } = makeClient();
    await matchUsers(client, { mode: "passive" });
    expect(projectInstance.post).toHaveBeenCalledWith("/match/users", {
      mode: "passive",
    });
  });
});

describe("js-sdk search — response mapping (the { data } body as-is)", () => {
  it("searchContent returns { data } of { sourceType, similarity, record } as-is", async () => {
    const { client, projectInstance } = makeClient();
    const results = [
      { sourceType: "entity", similarity: 0.92, record: { id: "e1" } },
      { sourceType: "comment", similarity: 0.81, record: { id: "c1" } },
    ];
    projectInstance.post.mockResolvedValueOnce({ data: { data: results } });

    const response = await searchContent(client, { query: "hello" });

    expect(response).toEqual({ data: results });
  });

  it("searchUsers returns { data } of { similarity, record } as-is", async () => {
    const { client, projectInstance } = makeClient();
    const results = [{ similarity: 0.75, record: { id: "u1" } }];
    projectInstance.post.mockResolvedValueOnce({ data: { data: results } });

    const response = await searchUsers(client, { query: "ali" });

    expect(response).toEqual({ data: results });
  });

  it("searchSpaces returns { data } of { similarity, record } as-is", async () => {
    const { client, projectInstance } = makeClient();
    const results = [{ similarity: 0.68, record: { id: "s1" } }];
    projectInstance.post.mockResolvedValueOnce({ data: { data: results } });

    const response = await searchSpaces(client, { query: "design" });

    expect(response).toEqual({ data: results });
  });

  it("matchUsers returns the { data } body as-is", async () => {
    const { client, projectInstance } = makeClient();
    const envelope: MatchUsersResponse = {
      data: [
        {
          user: { id: "u1" } as MatchUsersResponse["data"][number]["user"],
          score: 1.5,
          matchedFacets: [
            {
              similarity: 0.7,
              askerFacet: { id: "af", hotness: 3 },
              candidateFacet: { id: "cf", hotness: 4 },
            },
          ],
        },
      ],
    };
    projectInstance.post.mockResolvedValueOnce({ data: envelope });

    const response = await matchUsers(client, { mode: "passive" });
    expect(response).toEqual(envelope);
    expect(response.data[0].matchedFacets[0].candidateFacet.hotness).toBe(4);
  });
});

describe("js-sdk ai — fetchAiUsage", () => {
  it("GETs /ai/usage with no params and returns the bare record", async () => {
    const { client, projectInstance } = makeClient();
    const usage = {
      period: "month",
      resetsAt: "2027-01-01T00:00:00.000Z",
      readTokens: { used: 12400, max: 300000 },
      writtenTokens: { used: 3100, max: null },
      embeddingTokens: { used: 240, max: 100000 },
    };
    projectInstance.get.mockResolvedValueOnce({ data: usage });
    await expect(fetchAiUsage(client)).resolves.toEqual(usage);
    expect(projectInstance.get).toHaveBeenCalledWith("/ai/usage");
  });
});
