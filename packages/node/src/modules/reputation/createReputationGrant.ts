import { SublayHttpClient } from "../../core/client";
import { withoutNulls } from "../../core/formData";
import {
  GrantWriteCommonProps,
  ReputationGrant,
  NullableReputationGrantTargetFilter,
} from "../../interfaces/ReputationGrant";

interface CreateReputationGrantBaseProps extends GrantWriteCommonProps {
  /**
   * The sender — the user the reputation is debited FROM, named as the user
   * the service key acts as. Required: a service key has no session user, so
   * the actor must be named explicitly.
   */
  actingUserId: string;
  /** The user receiving the reputation. Must differ from `actingUserId`. */
  recipientId: string;
  /**
   * Positive integer. A transfer can never mint (negatives) nor be a no-op
   * (zero) — use {@link mintReputationGrant} to create or destroy reputation.
   */
  amount: number;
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
 * Transfers reputation from one user to another — a **debited transfer**: the
 * amount leaves the sender's bucket and lands in the recipient's bucket in the
 * same space. Nothing is created.
 *
 * A service key is the "mediated" caller here: the project setting that can
 * disable user-initiated grants only closes the route to user tokens, so it is
 * skipped. Everything else is the sender's own: a recipient who blocked the
 * sender answers 404 `reputation-grant/user-not-found`, exactly as for the
 * sender's own grant (a sender who blocked the recipient may still grant, and
 * the recipient isn't notified), and a suspended sender is refused. To pay a user
 * regardless, use {@link mintReputationGrant}.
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
