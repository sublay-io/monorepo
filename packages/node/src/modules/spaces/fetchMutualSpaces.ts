import { serializeInclude } from "../../core/includeParam";
import { SublayHttpClient } from "../../core/client";
import { Space, SpaceIncludeParam } from "../../interfaces/Space";
import { PaginatedResponse } from "../../interfaces/IPaginatedResponse";

export interface FetchMutualSpacesProps {
  /** The OTHER user — spaces shared with this user are returned. */
  userId: string;
  /** The acting (authenticated) user. A service key is required to name a user. */
  actingUserId: string;
  page?: number;
  limit?: number;
  include?: SpaceIncludeParam;
  /**
   * Left out: `"joinedAt"` (when the acting user joined each space, most
   * recent first). `createdAt`, `alphabetical` and `members` sort by the space.
   */
  sortBy?: "joinedAt" | "createdAt" | "alphabetical" | "members";
  /** Left out: A→Z for `alphabetical`, otherwise newest / most first. */
  sortDir?: "asc" | "desc";
}

export async function fetchMutualSpaces(
  client: SublayHttpClient,
  { userId, ...params }: FetchMutualSpacesProps
): Promise<PaginatedResponse<Space>> {
  const response = await client.projectInstance.get<PaginatedResponse<Space>>(
    `/spaces/mutual/${userId}`,
    {
      params: { ...params, include: serializeInclude(params.include) },
    }
  );
  return response.data;
}
