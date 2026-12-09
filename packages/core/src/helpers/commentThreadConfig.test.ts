import { describe, it, expect } from "vitest";
import {
  commentWorstCaseRows,
  fitReplyDepthToBudget,
  resolveReplySort,
  sendableReplySortByReaction,
} from "./commentThreadConfig";

describe("resolveReplySort (mirrors the server's resolveCommentReplySort)", () => {
  it("left out, replies are oldest first, whatever the section sorts by", () => {
    expect(resolveReplySort({})).toEqual({
      sortBy: "createdAt",
      sortDir: "asc",
      sortByReaction: undefined,
    });
  });

  it("replySortBy alone takes that sort's own default direction", () => {
    expect(resolveReplySort({ replySortBy: "createdAt" })).toEqual({
      sortBy: "createdAt",
      sortDir: "asc",
      sortByReaction: undefined,
    });
    expect(resolveReplySort({ replySortBy: "top" })).toEqual({
      sortBy: "top",
      sortDir: "desc",
      sortByReaction: undefined,
    });
  });

  it("an explicit direction and reaction win", () => {
    expect(
      resolveReplySort({ replySortBy: "top", replySortDir: "asc", replySortByReaction: "love" }),
    ).toEqual({ sortBy: "top", sortDir: "asc", sortByReaction: "love" });
    expect(resolveReplySort({ replySortDir: "desc" }).sortDir).toBe("desc");
  });

  it("the reaction applies only to top", () => {
    expect(
      resolveReplySort({ replySortBy: "createdAt", replySortByReaction: "love" }).sortByReaction,
    ).toBeUndefined();
  });
});

describe("sendableReplySortByReaction", () => {
  it("is only sent with replySortBy=top", () => {
    expect(sendableReplySortByReaction("top", "love")).toBe("love");
    expect(sendableReplySortByReaction(undefined, "love")).toBeUndefined();
    expect(sendableReplySortByReaction("createdAt", "love")).toBeUndefined();
  });
});

describe("budget", () => {
  it("matches the server formula after clamping", () => {
    expect(commentWorstCaseRows(10, 5, 2)).toBe(630);
    expect(commentWorstCaseRows(10, 2, 3)).toBe(130);
    expect(fitReplyDepthToBudget(10, 5, 3)).toBe(3);
  });
});
