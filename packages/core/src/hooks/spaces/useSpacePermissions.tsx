import { useMemo } from "react";
import {
  SpaceMemberPermissions,
  SpaceMemberStatus,
  PostingPermission,
  ReadingPermission,
} from "../../interfaces/models/Space";

export interface UseSpacePermissionsProps {
  /** The space's `memberPermissions` from the server: the viewer's powers. Missing = every power false. */
  memberPermissions: SpaceMemberPermissions | null | undefined;
  /**
   * The space's `userStatus` from the server: the viewer's standing, `"banned"`
   * for a ban in this space or any space above it. Missing = no membership.
   */
  userStatus?: SpaceMemberStatus | null;
  /**
   * The space's `isMember` from the server. Missing = `userStatus` is
   * `"active"`.
   */
  isMember?: boolean;
  // The space's settings. They never stand in for `memberPermissions`: the
  // flags come only from the server's calculation.
  postingPermission: PostingPermission;
  readingPermission?: ReadingPermission;
}

export interface UseSpacePermissionsValues {
  isMember: boolean;
  isAdmin: boolean;
  isModerator: boolean;
  canPost: boolean;
  canModerate: boolean;
  canRead: boolean;
  isPending: boolean;
  isBanned: boolean;
}

function useSpacePermissions({
  memberPermissions,
  userStatus,
  isMember,
}: UseSpacePermissionsProps): UseSpacePermissionsValues {
  return useMemo(() => {
    // Use the server's values directly so the server stays the single source
    // of truth and client/server logic can't drift: the standing flags from
    // the space's `userStatus` / `isMember`, the powers from its
    // `memberPermissions`. Without them (e.g. a space not loaded yet), nothing
    // is allowed: the client never guesses from the space's settings.
    return {
      isMember: isMember ?? userStatus === "active",
      isAdmin: memberPermissions?.isAdmin ?? false,
      isModerator: memberPermissions?.isModerator ?? false,
      canPost: memberPermissions?.canPost ?? false,
      canModerate: memberPermissions?.canModerate ?? false,
      canRead: memberPermissions?.canRead ?? false,
      isPending: userStatus === "pending",
      isBanned: userStatus === "banned",
    };
  }, [memberPermissions, userStatus, isMember]);
}

export default useSpacePermissions;
