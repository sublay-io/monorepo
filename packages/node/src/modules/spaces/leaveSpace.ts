import { SublayHttpClient } from "../../core/client";

export interface LeaveSpaceProps {
  spaceId: string;
  /** The member who leaves: the request acts as them. */
  actingUserId: string;
  /**
   * Also leave every space below this one. Default `false`: only this
   * space's membership is removed.
   */
  includeChildSpaces?: boolean;
}

export async function leaveSpace(
  client: SublayHttpClient,
  data: LeaveSpaceProps
): Promise<void> {
  const { spaceId, actingUserId, includeChildSpaces } = data;
  await client.projectInstance.delete<void>(
    `/spaces/${spaceId}/members/me`,
    {
      params: {
        actingUserId,
        ...(includeChildSpaces !== undefined && { includeChildSpaces }),
      },
    }
  );
}
