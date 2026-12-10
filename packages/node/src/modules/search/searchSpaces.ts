import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Space } from "../../interfaces/Space";

export interface SearchSpacesProps {
  query: string;
  /** `"files"` adds the file records to the response: each space's `avatarFile` and `bannerFile`. */
  include?: FilesIncludeParam;
  limit?: number;
}

/** One search hit, most similar first. */
export interface SpaceSearchResult {
  similarity: number;
  record: Space;
}

export async function searchSpaces(
  client: SublayHttpClient,
  data: SearchSpacesProps
): Promise<SpaceSearchResult[]> {
  const response = await client.projectInstance.post<SpaceSearchResult[]>(
    "/search/spaces",
    data
  );
  return response.data;
}
