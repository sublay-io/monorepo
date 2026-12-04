import { useCallback } from "react";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import {
  ReputationGrant,
  NullableReputationGrantTargetFilter,
} from "../../interfaces/models/ReputationGrant";
import { SublayError } from "../../errors/SublayError";
import { withoutNulls } from "../../utils/uploads";

interface CreateReputationGrantBaseProps {
  /** The user receiving the reputation. Cannot be the logged-in user. */
  recipientId: string;
  /**
   * Positive integer. A user transfer can never mint (negatives) nor be a
   * no-op (zero) — only an app mint, which is service-key-only and therefore
   * unreachable from this SDK, may be negative.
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
 * both-or-neither pair is carried by {@link NullableReputationGrantTargetFilter}, so a
 * half-filled target is a compile error. The runtime check inside the hook
 * stays as the defense for plain-JS callers, who get no type checking at all.
 */
export type CreateReputationGrantProps = CreateReputationGrantBaseProps &
  NullableReputationGrantTargetFilter;

/**
 * Transfers reputation from the logged-in user to another user.
 *
 * This is a **debited transfer**: the amount leaves the sender's bucket and
 * lands in the recipient's bucket in the same space — nothing is created. The
 * mint counterpart is service-key-only and lives in `@sublay/node`.
 */
function useCreateReputationGrant(): (
  props: CreateReputationGrantProps
) => Promise<ReputationGrant> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();

  const createReputationGrant = useCallback(
    async (props: CreateReputationGrantProps) => {
      const {
        recipientId,
        amount,
        spaceId,
        note,
        metadata,
        targetType,
        targetId,
      } = props ?? ({} as CreateReputationGrantProps);

      if (!projectId) {
        throw new SublayError("No projectId available.");
      }
      if (!recipientId) {
        throw new SublayError("recipientId is required.");
      }
      if (typeof amount !== "number") {
        throw new SublayError("amount is required.");
      }
      // Mirrors the server's shared `bothOrNeitherTarget` refinement, so a
      // half-filled target fails locally instead of costing a round trip.
      if (Boolean(targetType) !== Boolean(targetId)) {
        throw new SublayError("targetType and targetId must be supplied together.");
      }

      const response = await axios.post<ReputationGrant>(
        `/${projectId}/reputation-grants`,
        // On a create a `null` field means the same as leaving it out.
        withoutNulls({
          recipientId,
          amount,
          spaceId,
          note,
          metadata,
          targetType,
          targetId,
        })
      );

      return response.data;
    },
    [projectId, axios]
  );

  return createReputationGrant;
}

export default useCreateReputationGrant;
