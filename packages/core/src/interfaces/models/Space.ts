import { PaginatedResponse, PaginationMetadata } from "../PaginatedResponse";
import { File } from "./File";

export type ReadingPermission = "anyone" | "members";
// "team" = the space's active admins and moderators.
export type PostingPermission = "anyone" | "members" | "team";
export type SpaceVisibility = "public" | "unlisted" | "private";

export type SpaceMemberRole = "admin" | "moderator" | "member";
export type SpaceMemberStatus = "pending" | "active" | "banned" | "rejected";

/**
 * The viewer's standing and powers in a space. A ban in this space or any
 * space above it counts: the viewer is then `isMember: false` with
 * `status: "banned"`.
 */
export interface SpaceMemberPermissions {
  isAdmin: boolean;
  isModerator: boolean;
  isMember: boolean;
  status: "pending" | "active" | "banned" | "rejected" | null;
  canPost: boolean;
  canModerate: boolean;
  canRead: boolean;
}
export type PaginationMeta = PaginationMetadata;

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
  // Core identifiers
  id: string;
  shortId: string;
  slug: string | null;

  // Display info
  name: string;
  description: string | null;
  avatarFileId: string | null;
  bannerFileId: string | null;

  // Ownership & permissions
  userId: string | null;
  readingPermission: ReadingPermission;
  postingPermission: PostingPermission;
  visibility: SpaceVisibility;
  requireJoinApproval: boolean;

  // NSFW
  nsfw: boolean; // The space's own NSFW flag
  nsfwEffective: boolean; // Denormalized: own nsfw OR any ancestor space's nsfw

  // Hierarchy
  parentSpaceId: string | null;
  depth: number;

  // Metadata
  metadata: Record<string, any>;

  // Timestamps
  createdAt: string;
  updatedAt: string;

  // Computed fields
  membersCount: number;
  childSpacesCount: number;
  // The viewer's membership, on space reads and the space lists (`false` /
  // `null` with no viewer). `userStatus` is `"banned"` when the viewer is
  // banned here or in any space above, and a banned viewer is never a member.
  isMember?: boolean;
  userStatus?: SpaceMemberStatus | null;

  // Present only when the request's `include` contains "files": the File, or
  // `null` when there is none or the files-images bundle isn't installed.
  avatarFile?: File | null;
  bannerFile?: File | null;
}

// A space with the caller's permissions in it (returned from create and update)
export interface SpaceWithPermissions extends Space {
  /**
   * What the viewer may do in the space, from the same calculation the
   * server's routes enforce. Always present. It describes a viewer, not what
   * an app backend may write: signed out, or a service key naming no user,
   * gets the anonymous view.
   */
  memberPermissions: SpaceMemberPermissions;
}

// Extended space with detailed information (returned from single space fetch endpoints)
export interface SpaceDetailed extends SpaceWithPermissions {
  // The parent space (always included; null for a top-level space or a
  // parent the viewer can't see)
  parentSpace: SpaceSummary | null;

  // Up to 10 sub-spaces the viewer can see that are public or that they're an
  // active member of (always included, empty array if none)
  childSpaces: SpaceSummary[];
}

// My Spaces response types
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
 * `GET /spaces/:spaceId/members/me`. Fields that describe a membership the
 * caller doesn't have are left out, never sent as null: `status` is present
 * only when a membership row exists (whatever its status), `role` and
 * `joinedAt` only when `isMember` is true.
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

/** `include` values every space read (single, lists, user spaces, mutual) accepts. */
export type SpaceInclude = "files";
export type SpaceIncludeArray = SpaceInclude[];
export type SpaceIncludeParam = SpaceInclude | SpaceIncludeArray;
