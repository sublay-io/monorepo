import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";

import useSpacePermissions from "./useSpacePermissions";
import type { SpaceMemberPermissions } from "../../interfaces/models/Space";

function makePermissions(overrides: Partial<SpaceMemberPermissions> = {}): SpaceMemberPermissions {
  return {
    isAdmin: false,
    isModerator: false,
    canPost: true,
    canModerate: false,
    canRead: true,
    ...overrides,
  };
}

describe("useSpacePermissions", () => {
  it("allows nothing without memberPermissions or a userStatus", () => {
    const allFalse = {
      isMember: false,
      isAdmin: false,
      isModerator: false,
      canPost: false,
      canModerate: false,
      canRead: false,
      isPending: false,
      isBanned: false,
    };

    const { result: nullResult } = renderHook(() =>
      useSpacePermissions({
        memberPermissions: null,
      }),
    );
    expect(nullResult.current).toEqual(allFalse);

    const { result: undefinedResult } = renderHook(() =>
      useSpacePermissions({
        memberPermissions: undefined,
      }),
    );
    expect(undefinedResult.current).toEqual(allFalse);
  });

  it("follows the server for a non-member", () => {
    // E.g. an open space whose server answer still denies posting (a banned
    // ancestor, or reading inherited from a members-only parent).
    const { result } = renderHook(() =>
      useSpacePermissions({
        memberPermissions: makePermissions({ canPost: false, canRead: false }),
        userStatus: null,
        isMember: false,
      }),
    );

    expect(result.current.canPost).toBe(false);
    expect(result.current.canRead).toBe(false);
    expect(result.current.isMember).toBe(false);
  });

  it("passes server-computed booleans through directly when memberPermissions is present", () => {
    const { result } = renderHook(() =>
      useSpacePermissions({
        memberPermissions: makePermissions({ isAdmin: true, isModerator: true, canModerate: true }),
        userStatus: "active",
        isMember: true,
      }),
    );

    expect(result.current).toMatchObject({
      isMember: true,
      isAdmin: true,
      isModerator: true,
      canModerate: true,
      isPending: false,
      isBanned: false,
    });
  });

  it("derives isPending/isBanned from the space's userStatus", () => {
    const { result: pendingResult } = renderHook(() =>
      useSpacePermissions({
        memberPermissions: makePermissions({ canPost: false, canRead: false }),
        userStatus: "pending",
        isMember: false,
      }),
    );
    expect(pendingResult.current.isPending).toBe(true);
    expect(pendingResult.current.isBanned).toBe(false);
    expect(pendingResult.current.isMember).toBe(false);

    // A ban in a space above shows here as `userStatus: "banned"`.
    const { result: bannedResult } = renderHook(() =>
      useSpacePermissions({
        memberPermissions: makePermissions({ canPost: false, canRead: false }),
        userStatus: "banned",
        isMember: false,
      }),
    );
    expect(bannedResult.current.isBanned).toBe(true);
    expect(bannedResult.current.isMember).toBe(false);
  });

  it("takes isMember from userStatus when the space has no isMember", () => {
    const { result: active } = renderHook(() =>
      useSpacePermissions({
        memberPermissions: makePermissions(),
        userStatus: "active",
      }),
    );
    expect(active.current.isMember).toBe(true);

    const { result: banned } = renderHook(() =>
      useSpacePermissions({
        memberPermissions: makePermissions(),
        userStatus: "banned",
      }),
    );
    expect(banned.current.isMember).toBe(false);
  });
});
