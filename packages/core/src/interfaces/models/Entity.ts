import { Mention } from "./Mention";
import { UserSummary } from "./User";
import { SpaceSummary } from "./Space";
import { ReactionCounts, ReactionType } from "./Reaction";
import { File } from "./File";
import { GrantSummary } from "./ReputationGrant";
import { Comment } from "./Comment";

/**
 * The viewer's saved state for an entity, present when the read requested
 * `include=saved`. `isSaved` is true when the entity is in at least one of the
 * viewer's collections; `collections` lists those collections in the order the
 * entity was saved into them. With no viewer: `{ isSaved: false, collections: [] }`.
 */
export interface EntitySaved {
  isSaved: boolean;
  collections: Array<{ id: string; name: string }>;
}

export interface Entity {
  id: string; // Unique entity ID
  foreignId: string | null; // If integrated on top of existing data, this would be the id of the item in your system. Could also accept static values such as "about-page"
  shortId: string; // Automatically generated - also unique - could be used to generate sharing links
  sourceId: string | null;
  spaceId: string | null; // Optional space association - entities can be organized into spaces
  space?: SpaceSummary | null; // Populated when include contains "space" (a space summary); null with no space or one the viewer can't see
  // `userId`, `user`, `title`, `content`, `location`, `metadata` are `null`,
  // and `mentions`, `attachments`, `files`, `keywords` are `[]`, on
  // a moderator-removed entity, for everyone but its author (the placeholder).
  userId: string | null;
  user?: UserSummary | null; // Populated when include contains "user" (a user summary)
  title: string | null;
  content: string | null;
  mentions: Mention[]; // Array of mentions of other users
  attachments: Record<string, any>[]; // Array of JSON objects representing information about media items (e.g. url, size, format etc). Flexible structure.
  files?: File[]; // Present only when include contains "files" (`[]` without the files-images bundle)
  keywords: string[]; // An array of keywords/tags. These could be used to filter the feed
  upvotes: string[]; // An array of ids of users that upvoted the entity (v6 legacy - v7 uses reactionCounts)
  downvotes: string[]; // An array of ids of users that downvoted the entity (v6 legacy - v7 uses reactionCounts)
  reactionCounts: ReactionCounts; // v7 reaction system - counts for all 8 reaction types
  userReaction: ReactionType | null; // The viewer's reaction, or null
  commentsCount: number; // How many comments the entity has, at any depth (user-deleted, removed and block-edged comments included — the same number for every viewer)
  sharesCount: number;
  views: number; // A number representing a count of how many views the entity received
  score: number; // A "hotness" score of ths entity. Automatically generated based on activity
  scoreUpdatedAt: string; // Last tme the score was updated
  location: {
    type: "Point";
    coordinates: [number, number]; // [longitude, latitude]
  } | null; // Optional location stored as GeoJSON. For example, if the entity is used to represent hotel listings
  metadata: Record<string, any> | null; // JSON object that could contain any other data about the entity which is relevant to the project. Up to 64 KB as JSON. `null` on the placeholder.
  nsfw: boolean; // The entity's own NSFW flag
  nsfwEffective: boolean; // Computed live: entity.nsfw OR the entity's space's effective NSFW
  // Populated when include contains "topComments": the entity's best top-level
  // comments (real content only), ranked by `topCommentsSortByReaction`.
  // `[]` when none qualify.
  topComments?: Comment[];
  saved?: EntitySaved; // Populated when include contains "saved": the viewer's saved state
  grants?: GrantSummary; // Optional - reputation-grant summary, populated when include contains "grants". Zero-filled (never omitted) on projects without the grants table.
  createdAt: string; // Use camelCase for `created_at`
  updatedAt: string; // Use camelCase for `updated_at`
  deletedAt: string | null; // Use camelCase for `updated_at`
  // Set when the author deleted the entity in ghost mode: it stays in place
  // with its title, content and author wiped (`null`) and its discussion
  // open. `null` otherwise.
  userDeletedAt: string | null;
  isDraft: boolean | null;
  moderationStatus: "approved" | "removed" | null;
  moderatedAt: string | null;
  moderatedById: string | null;
  moderatedByType: "client" | "user" | null;
  moderationReason: string | null;
}

/**
 * The stored entity record only, without the computed and associated fields
 * an entity read adds.
 */
export type EntityRecord = Omit<
  Entity,
  | "commentsCount"
  | "userReaction"
  | "nsfwEffective"
  | "user"
  | "space"
  | "files"
  | "topComments"
  | "saved"
  | "grants"
>;

/** `include` values the entity fetches (by id, short id, foreign id, and lists) accept. */
export type EntityInclude =
  | "space"
  | "user"
  | "topComments"
  | "saved"
  | "files"
  | "grants";
export type EntityIncludeArray = EntityInclude[];
export type EntityIncludeParam = EntityInclude | EntityIncludeArray;

/** `include` values the collection-entities fetch accepts (every item is saved, so no `saved`). */
export type CollectionEntityInclude = Exclude<EntityInclude, "saved">;
export type CollectionEntityIncludeArray = CollectionEntityInclude[];
export type CollectionEntityIncludeParam =
  | CollectionEntityInclude
  | CollectionEntityIncludeArray;

/** `include` values the drafts fetch accepts. */
export type DraftInclude = "user" | "space" | "files" | "grants";
export type DraftIncludeArray = DraftInclude[];
export type DraftIncludeParam = DraftInclude | DraftIncludeArray;

/** `include` values the deleted-entities fetch accepts (the same as drafts). */
export type DeletedEntityInclude = DraftInclude;
export type DeletedEntityIncludeArray = DeletedEntityInclude[];
export type DeletedEntityIncludeParam =
  | DeletedEntityInclude
  | DeletedEntityIncludeArray;

/**
 * `include` values the entity update accepts (in its body): `"files"` adds
 * the entity's files and its author's avatar to the response.
 */
export type EntityUpdateInclude = "files";
export type EntityUpdateIncludeArray = EntityUpdateInclude[];
export type EntityUpdateIncludeParam =
  | EntityUpdateInclude
  | EntityUpdateIncludeArray;

/**
 * Options for `include=topComments` (sending either without that include is
 * rejected by the server).
 */
export interface TopCommentsParams {
  /** How many top comments per entity (default 1, max 5). `null`: not set. */
  topCommentsLimit?: number | null;
  /** Which reaction's raw count ranks them (default `"upvote"`). `null`: not set. */
  topCommentsSortByReaction?: ReactionType | null;
}
