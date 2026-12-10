import { UserSummary } from "./User";

/** The three grantable target kinds. Polymorphic — `targetId` carries no FK. */
export type ReputationGrantTargetType = "entity" | "comment" | "message";

/**
 * Who created the grant. `"user"` is a debited transfer (reputation moved out
 * of `senderId`'s bucket); `"app"` is a mint issued by the project itself with
 * a null `senderId`. Persisted rather than inferred from `senderId`, which is
 * also null for a transfer whose sender was later deleted.
 */
export type ReputationGrantSourceType = "user" | "app";

/**
 * The "which item was rewarded" pair, as a both-or-neither union.
 *
 * Modelled as a two-branch union rather than two independent optional fields so
 * a half-filled target — `{ targetType }` with no `targetId`, or the reverse —
 * does not compile. The server answers that shape with
 * `400 reputation-grant/invalid-body` on the write (a shared
 * `bothOrNeitherTarget` refinement), so the union turns a guaranteed round
 * trip into a red squiggle. (`fetchManyReputationGrants` takes exactly one filter; see
 * `FetchManyReputationGrantsFilter`.)
 *
 * The empty branch is `?: undefined`. The grant writes take
 * {@link NullableReputationGrantTargetFilter}, which also accepts `null` for
 * "no target".
 *
 * Building the pair conditionally needs one accommodation: an inline
 * conditional spread of just these two keys widens both to `T | undefined` and
 * then matches neither branch. Either branch the whole argument, or name this
 * type on a helper and spread that:
 *
 * ```ts
 * const target: ReputationGrantTargetFilter = item
 *   ? { targetType: "entity", targetId: item.id }
 *   : {};
 * await createReputationGrant(client, { ...base, ...target });
 * ```
 */
export type ReputationGrantTargetFilter =
  | {
      /** The kind of item rewarded. Requires `targetId` alongside it. */
      targetType: ReputationGrantTargetType;
      /** The rewarded item's id. Requires `targetType` alongside it. */
      targetId: string;
    }
  | { targetType?: undefined; targetId?: undefined };

/**
 * {@link ReputationGrantTargetFilter} whose empty branch also accepts `null`:
 * the target of a grant write. Leave both out, or pass `null` for both, for
 * no target; either way nothing is sent.
 *
 * Still both-or-neither: `{ targetType: "entity", targetId: null }` does not
 * compile, exactly as `{ targetType: "entity" }` does not.
 */
export type NullableReputationGrantTargetFilter =
  | {
      /** The kind of item rewarded. Requires `targetId` alongside it. */
      targetType: ReputationGrantTargetType;
      /** The rewarded item's id. Requires `targetType` alongside it. */
      targetId: string;
    }
  | { targetType?: null; targetId?: null };

/**
 * The fields both grant WRITE bodies carry — {@link CreateReputationGrantProps} (a
 * debited transfer) and {@link MintReputationGrantProps} (a mint). Shared rather than
 * repeated so the `note`/`metadata` nullability asymmetry below is stated once
 * and can only ever be corrected in one place.
 *
 * Everything that differs between the two routes stays on the route's own
 * props: the transfer names its sender (`actingUserId`) and takes a positive
 * amount only, while the mint has no actor and accepts any non-zero amount.
 * This is not a wire body of its own — nothing posts a `GrantWriteCommonProps`.
 */
export interface GrantWriteCommonProps {
  /**
   * The bucket the reputation moves in — both legs on a transfer, the credited
   * (or debited) leg on a mint. Left out or `null` = the project-general
   * bucket; an empty string is refused.
   * With a target, it must be the target's space (or omitted): any other
   * space answers `400 reputation-grant/space-mismatch`.
   */
  spaceId?: string | null;
  /**
   * Free-text reason. Trimmed and capped at 2000 characters server-side.
   * `null` (or an empty string) for no note.
   */
  note?: string | null;
  /**
   * Arbitrary JSON, capped at 64 KB server-side.
   *
   * NOT nullable — deliberately asymmetric with `note` directly above, not a
   * typo. The server's shared `metadataSchema` is `z.record(...).optional()`
   * with no `.nullable()`, so an explicit `metadata: null` is rejected with
   * `400 reputation-grant/invalid-body`. Omit the key to mean "no metadata".
   */
  metadata?: Record<string, any>;
}

/**
 * Per-item reputation-grant summary. Covers positive grants only — negative
 * grants (app deductions) are invisible on every public read surface.
 */
export interface GrantSummary {
  /** Sum of positive grant amounts on the item. */
  total: number;
  /** Number of positive grants on the item. */
  count: number;
  /**
   * The viewer's own summed positive grants on the item: the user named in
   * `actingUserId`, or 0 when the request names nobody.
   */
  viewerTotal: number;
}

/**
 * A single reputation movement. Rows are append-only — nothing updates or
 * soft-deletes them — so the table is the audit log behind every balance.
 */
export interface ReputationGrant {
  id: string;
  sourceType: ReputationGrantSourceType;
  /** Null for an app mint, and for a transfer whose sender was deleted. */
  senderId: string | null;
  /** A user summary, when the list is called with `include: "user"` (its `avatarFile` with `"files"` too). */
  sender?: UserSummary | null;
  recipientId: string;
  /** A user summary, when the list is called with `include: "user"` (its `avatarFile` with `"files"` too). */
  recipient?: UserSummary | null;
  /** Non-zero. Negative only when `sourceType` is `"app"`. */
  amount: number;
  /** The bucket both legs moved in; null = the project-general bucket. */
  spaceId: string | null;
  /** Both null or both non-null. */
  targetType: ReputationGrantTargetType | null;
  targetId: string | null;
  note: string | null;
  // Nullable on READ (the column is null when the grant was created without
  // metadata) — unlike the create/mint request props, where an explicit null is
  // rejected. Don't "harmonize" the two: they are different directions.
  metadata: Record<string, any> | null;
  createdAt: string;
  updatedAt: string;
}

/** `include` values the reputation-grant list accepts. */
export type ReputationGrantInclude = "user" | "files";
export type ReputationGrantIncludeArray = ReputationGrantInclude[];
export type ReputationGrantIncludeParam =
  | ReputationGrantInclude
  | ReputationGrantIncludeArray;
