import { PaginatedResponse } from "./IPaginatedResponse";
import { File } from "./File";

export type ReadingPermission = "anyone" | "members";
// "team" = the space's active admins and moderators.
export type PostingPermission = "anyone" | "members" | "team";
export type SpaceVisibility = "public" | "unlisted" | "private";

export type SpaceMemberRole = "admin" | "moderator" | "member";
export type SpaceMemberStatus = "pending" | "active" | "banned" | "rejected";

/**
 * The viewer's powers in a space, from the same calculation the server's
 * routes enforce. The viewer's standing (membership and bans) is on the space
 * itself: `userStatus` and `isMember`.
 */
export interface SpaceMemberPermissions {
  isAdmin: boolean;
  isModerator: boolean;
  canPost: boolean;
  canModerate: boolean;
  canRead: boolean;
}

/**
 * The space summary: the short form of a space wherever one appears inside
 * another record (an entity's or event's `space`, a comment's `entity.space`,
 * a report's space, a breadcrumb entry, a space read's `parentSpace` and
 * `childSpaces`). A space's own read and the space lists return the full
 * {@link Space}.
 *
 * `isMember` / `userStatus` describe the viewer (`false` / `null` with no
 * viewer). `userStatus` is `"banned"` when the viewer is banned in this space
 * or any space above it, and a banned viewer is never `isMember`.
 * `avatarFile` is present only when the request's `include` contains
 * `"files"`: the avatar File, or `null` when there is none or the
 * files-images bundle isn't installed. A summary never carries a banner.
 */
export interface SpaceSummary {
  id: string;
  shortId: string;
  name: string;
  slug: string | null;
  parentSpaceId: string | null;
  visibility: SpaceVisibility;
  metadata: Record<string, any>;
  avatarFileId: string | null;
  requireJoinApproval: boolean;
  isMember: boolean;
  userStatus: SpaceMemberStatus | null;
  avatarFile?: File | null;
}

export interface Space {
  id: string;
  shortId: string;
  slug: string | null;
  name: string;
  description: string | null;
  avatarFileId: string | null;
  bannerFileId: string | null;
  userId: string | null;
  readingPermission: ReadingPermission;
  postingPermission: PostingPermission;
  visibility: SpaceVisibility;
  requireJoinApproval: boolean;
  nsfw: boolean; // The space's own NSFW flag
  nsfwEffective: boolean; // Denormalized: own nsfw OR any ancestor space's nsfw
  parentSpaceId: string | null;
  depth: number;
  metadata: Record<string, any>;
  createdAt: string;
  updatedAt: string;
  membersCount: number;
  childSpacesCount: number;
  // The viewer's standing, on space reads and the space lists (`false` /
  // `null` with no viewer). `userStatus` is `"banned"` when the viewer is
  // banned here or in any space above, and `isMember` is `userStatus ===
  // "active"`, so a banned viewer is never a member.
  isMember?: boolean;
  userStatus?: SpaceMemberStatus | null;
  // Present only when the request's `include` contains "files": the File, or
  // `null` when there is none or the files-images bundle isn't installed.
  avatarFile?: File | null;
  bannerFile?: File | null;
}

// Returned from create and update — the space plus the caller's permissions in it
export interface SpaceWithPermissions extends Space {
  /**
   * What the viewer may do in the space, from the same calculation the
   * server's routes enforce. Always present. It describes a viewer, not what
   * an app backend may write: signed out, or a service key naming no user,
   * gets the anonymous view.
   */
  memberPermissions: SpaceMemberPermissions;
  /** The viewer's standing; see {@link Space}. Always present here. */
  isMember: boolean;
  userStatus: SpaceMemberStatus | null;
}

// Returned from single-space fetch endpoints — extends Space with extra context
export interface SpaceDetailed extends SpaceWithPermissions {
  // The parent space (null for a top-level space or a parent the viewer can't see)
  parentSpace: SpaceSummary | null;
  // Up to 10 sub-spaces the viewer can see that are public or that they're an
  // active member of
  childSpaces: SpaceSummary[];
}

export interface MySpaceItem {
  space: Space;
  membership: {
    membershipId: string;
    role: SpaceMemberRole;
    status: SpaceMemberStatus;
    joinedAt: string;
  };
}

export type MySpacesResponse = PaginatedResponse<MySpaceItem>;

/**
 * `GET /spaces/:spaceId/members/me`: the caller's standing and powers in a
 * space. `isMember` and `status` mean what the space's `isMember` and
 * `userStatus` mean: `status` is `"banned"` for a ban in this space or any
 * space above it (also with no membership here), and a banned caller is never
 * `isMember`. `permissions` holds the powers. Fields that describe a
 * relationship the caller doesn't have are left out, never sent as null:
 * `status` only when a membership row exists (whatever its status) or the
 * caller is banned in a space above, `role` and `joinedAt` only when
 * `isMember` is true.
 */
export interface CheckMyMembershipResponse {
  isMember: boolean;
  role?: "admin" | "moderator" | "member";
  status?: "pending" | "active" | "banned" | "rejected";
  joinedAt?: string;
  permissions: {
    canPost: boolean;
    canModerate: boolean;
    canRead: boolean;
    isAdmin: boolean;
    isModerator: boolean;
  };
}

/**
 * A space on the path that the viewer can see: a space summary (its
 * `avatarFile` with include "files") with `hidden: false`.
 */
export interface VisibleSpaceBreadcrumbEntry extends SpaceSummary {
  hidden: false;
}

/**
 * A space above the requested one that the viewer can't see (a private space
 * they aren't an active member of, or one under it). Carries nothing else.
 */
export interface HiddenSpaceBreadcrumbEntry {
  hidden: true;
}

export type SpaceBreadcrumbEntry =
  | VisibleSpaceBreadcrumbEntry
  | HiddenSpaceBreadcrumbEntry;

export interface SpaceBreadcrumb {
  /**
   * The path from the top-level space down to the requested one, root first.
   * The requested space is the last entry; its depth is `data.length - 1`
   * (0 for a top-level space).
   */
  data: SpaceBreadcrumbEntry[];
}

/** `include` values every space read (single, lists, user spaces, mutual) accepts. */
export type SpaceInclude = "files";
export type SpaceIncludeArray = SpaceInclude[];
export type SpaceIncludeParam = SpaceInclude | SpaceIncludeArray;
