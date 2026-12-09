import { SublayHttpClient } from "../../core/client";
import { withoutNulls } from "../../core/multipart";
import {
  ReputationGrant,
  NullableReputationGrantTargetFilter,
} from "../../interfaces/ReputationGrant";

interface CreateReputationGrantBaseProps {
  /** The user receiving the reputation. Cannot be the logged-in user. */
  recipientId: string;
  /**
   * Positive integer. A user transfer can never mint (negatives) nor be a
   * no-op (zero) — minting is service-key-only and lives in `@sublay/node`.
   */
  amount: number;
  /**
   * The bucket both legs move in. Left out or `null` = the project-general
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
 * `targetType` and `targetId` are supplied together or not at all — the
 * both-or-neither pair is carried by {@link NullableReputationGrantTargetFilter}, which
 * makes the half-filled shape a compile error instead of a
 * `400 reputation-grant/invalid-body`.
 */
export type CreateReputationGrantProps = CreateReputationGrantBaseProps &
  NullableReputationGrantTargetFilter;

/**
 * Transfers reputation from the logged-in user to another user — a **debited
 * transfer**: the amount leaves the sender's bucket and lands in the
 * recipient's bucket in the same space. Nothing is created.
 *
 * There is no actor field: the sender is always the user the token belongs to.
 * Naming somebody else as the sender requires a service key, which this SDK
 * never holds.
 */
export async function createReputationGrant(
  client: SublayHttpClient,
  data: CreateReputationGrantProps
): Promise<ReputationGrant> {
  const response = await client.projectInstance.post<ReputationGrant>(
    "/reputation-grants",
    // On a create a `null` field means the same as leaving it out.
    withoutNulls(data)
  );
  return response.data;
}
