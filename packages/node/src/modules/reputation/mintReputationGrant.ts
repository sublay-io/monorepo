import { SublayHttpClient } from "../../core/client";
import { withoutNulls } from "../../core/formData";
import {
  GrantWriteCommonProps,
  ReputationGrant,
  NullableReputationGrantTargetFilter,
} from "../../interfaces/ReputationGrant";

interface MintReputationGrantBaseProps extends GrantWriteCommonProps {
  /** The user receiving (or, with a negative amount, losing) the reputation. */
  recipientId: string;
  /**
   * Any NON-ZERO integer. A mint may also DESTROY reputation, and is the only
   * path that may drive a bucket below zero. Negative mints are silent: no
   * notification, no socket broadcast, and invisible on every public read
   * surface.
   */
  amount: number;
}

/**
 * `targetType` and `targetId` are supplied together or not at all — the
 * both-or-neither pair is carried by {@link NullableReputationGrantTargetFilter}, which
 * makes the half-filled shape a compile error instead of a
 * `400 reputation-grant/invalid-body`.
 */
export type MintReputationGrantProps = MintReputationGrantBaseProps & NullableReputationGrantTargetFilter;

/**
 * Mints reputation — creates it from nothing, with no sender.
 *
 * Service keys only, which is why there is no counterpart in
 * `@sublay/js`: a user token can never reach this route. There is deliberately
 * no actor field — the grant is written with a null `senderId` and
 * `sourceType: "app"`.
 */
export async function mintReputationGrant(
  client: SublayHttpClient,
  data: MintReputationGrantProps
): Promise<ReputationGrant> {
  const response = await client.projectInstance.post<ReputationGrant>(
    "/reputation-grants/mint",
    // On a create a `null` field means the same as leaving it out.
    withoutNulls(data)
  );
  return response.data;
}
