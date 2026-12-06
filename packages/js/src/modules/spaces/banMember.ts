import { SublayHttpClient } from "../../core/client";
import { SpaceMember } from "../../interfaces/SpaceMember";

export interface BanMemberProps {
  spaceId: string;
  /** The member's user id. Your own id is refused (400 `space/own-member-id`). */
  userId: string;
  /**
   * Why the member is banned; kept in the space's ban log, up to 1000
   * characters. `null` or a blank string means no reason, the same as leaving
   * it out.
   */
  reason?: string | null;
}

export async function banMember(
  client: SublayHttpClient,
  data: BanMemberProps
): Promise<SpaceMember> {
  const { spaceId, userId, reason } = data;
  const response = await client.projectInstance.post<SpaceMember>(
    `/spaces/${spaceId}/members/${userId}/ban`,
    { reason }
  );
  return response.data;
}
