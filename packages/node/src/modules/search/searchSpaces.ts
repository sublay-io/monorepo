import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Space } from "../../interfaces/Space";

export interface SearchSpacesProps {
  query: string;
  /** `"files"` adds the file records to the response: each space's `avatarFile` and `bannerFile`. */
  include?: FilesIncludeParam;
  limit?: number;
  /**
   * The user to search as. Required: AI needs a named user, and the search
   * counts against that user's AI limits. Search lists only spaces that are
   * public all the way up, for everyone; the user changes only which
   * sub-spaces each result's `childSpacesCount` counts.
   */
  actingUserId: string;
}

/** One search hit, most similar first. */
export interface SpaceSearchResult {
  similarity: number;
  record: Space;
}

export interface SearchSpacesResponse {
  data: SpaceSearchResult[];
}

export async function searchSpaces(
  client: SublayHttpClient,
  data: SearchSpacesProps
): Promise<SearchSpacesResponse> {
  const response = await client.projectInstance.post<SearchSpacesResponse>(
    "/search/spaces",
    data
  );
  return response.data;
}
