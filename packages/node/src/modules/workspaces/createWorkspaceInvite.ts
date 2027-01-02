import { SublayHttpClient } from "../../core/client";
import { withoutNulls } from "../../core/formData";
import { WorkspaceCapability, WorkspaceInvitation } from "../../interfaces/Workspace";

export interface CreateWorkspaceInviteProps {
  workspaceId: string;
  // Address the invitee by exactly one of: `email`, `userId`, or `username`.
  // (Here `userId` is the INVITE TARGET, never the actor — the inviter is
  // `actingUserId` below.)
  email?: string;
  userId?: string;
  username?: string;
  capabilities?: WorkspaceCapability[];
  permissions?: string[];
  /**
   * The invited rank, ABSOLUTE — a position on this workspace's ladder (smaller
   * = more senior). The escape hatch, and what tier-constant apps want, since
   * they compute the number anyway.
   *
   * Optional, and mutually exclusive with `relativeRank` — sending both is a
   * 400. Sending NEITHER defaults to `relativeRank: 1`, one rung below the
   * inviter, which is well defined for every actor and can never fail the rank
   * floor.
   *
   * ⚠️ That default is for a NEW invitation. Re-inviting a target who already
   * has a live pending invite updates it in place, and there omitting both rank
   * fields PRESERVES the stored rank instead of re-defaulting it. See the
   * function doc below.
   */
  rank?: number;
  /**
   * The invited rank, RELATIVE to the inviter: `1` = one rung below me, `2` =
   * two rungs below, and so on. The documented happy path — every governance
   * rule about rank is relative, so this is what callers usually mean.
   *
   * Must be `>= 1` on a write. `0` would mean "a peer", which the assign rule
   * forbids (you cannot clone your own authority), and a negative offset would
   * mint someone senior to you; both are a 400. Both rank fields are also capped at `2147483647` (int4), and the RESOLVED sum is bounded too — an in-range anchor plus an in-range offset can still overflow, which is a 400 rather than a 500.
   *
   * The anchor is the inviter's OWN rank if they hold a member row on this
   * workspace, and apex (one step above rank 0) if they do not — so an owner's
   * `relativeRank: 1` lands on rank 0, while a rank-3 member's lands on rank 4.
   * The inviter here is `actingUserId`.
   *
   * ⚠️ A SNAPSHOT, not a live link: the offset is resolved to an absolute rank
   * once, at invite time, and frozen. It does not track the inviter's later
   * promotions or demotions.
   */
  relativeRank?: number;
  /**
   * The invitee's title in the workspace. On a re-invite (a pending invitation
   * already exists for this invitee), leaving it out keeps the stored title,
   * and `null` or an empty string clears it.
   */
  title?: string | null;
  // The INVITER: the user this request acts as. Required. The request is
  // BOUND by that user exactly as their own token would be: the invited grant
  // is floored by THEIR capabilities/permissions, the invited rank must be
  // strictly below theirs (unless they own this workspace or one above it, or
  // have no member row here), and the invitation's `invitedById` records them.
  //
  // ⚠️ Distinct from `userId` above, which addresses the INVITEE.
  actingUserId: string;
}

/**
 * Create an invitation (requires the `invite` capability on the workspace). The
 * inviter is `actingUserId`, recorded as the invitation's `invitedById`.
 *
 * The invited rank comes in either coordinate — `rank` (absolute) or
 * `relativeRank` (an offset from the inviter) — never both. Omitting both
 * defaults to `relativeRank: 1`, one rung below the inviter, which is the
 * documented happy path and can never fail the rank floor.
 *
 * ⚠️ This route doubles as an UPSERT, and the default above applies only to a
 * NEW invitation. Re-inviting a target who already holds a live pending invite
 * refreshes THAT invitation in place — same id, expiry reset, answered 200
 * instead of a new invitation's 201 — and on that
 * branch an omitted grant field is PRESERVED, not re-defaulted or blanked:
 * `rank`, `capabilities`, `permissions` and `title` all keep their stored
 * values. A "Resend invitation" button that posts only the address therefore
 * cannot silently re-rank the invitee to one below whoever clicked it. An
 * explicit value still overwrites, and an explicit `relativeRank` re-resolves
 * against the CURRENT caller. Full semantics:
 * https://docs.sublay.io/api-reference/workspaces/invitations/create-invite
 */
export async function createWorkspaceInvite(
  client: SublayHttpClient,
  data: CreateWorkspaceInviteProps
): Promise<WorkspaceInvitation> {
  const { workspaceId, ...body } = data;
  const response = await client.projectInstance.post<WorkspaceInvitation>(
    `/workspaces/${workspaceId}/invites`,
    // On a create a `null` field means the same as leaving it out, except:
    // - `title`: this route updates a pending invitation, where `null` clears it;
    // - the invite target (`email` / `userId` / `username`): exactly one must be
    //   given, so they go as given and the server judges them.
    withoutNulls(body, ["title", "email", "userId", "username"])
  );
  return response.data;
}
