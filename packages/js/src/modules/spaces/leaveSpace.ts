import { SublayHttpClient } from "../../core/client";

export interface LeaveSpaceProps {
  spaceId: string;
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
  const { spaceId, includeChildSpaces } = data;
  const url = `/spaces/${spaceId}/members/me`;
  if (includeChildSpaces === undefined) {
    await client.projectInstance.delete<void>(url);
  } else {
    await client.projectInstance.delete<void>(url, {
      params: { includeChildSpaces },
    });
  }
}
