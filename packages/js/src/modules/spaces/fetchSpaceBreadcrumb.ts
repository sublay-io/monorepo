import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { SpaceBreadcrumb } from "../../interfaces/Space";

export interface FetchSpaceBreadcrumbProps {
  spaceId: string;
  /** `"files"` adds the file records to the response: each visible space's `avatarFile`. */
  include?: FilesIncludeParam;
}

export async function fetchSpaceBreadcrumb(
  client: SublayHttpClient,
  data: FetchSpaceBreadcrumbProps
): Promise<SpaceBreadcrumb> {
  const { spaceId, include } = data;
  const response = await client.projectInstance.get<SpaceBreadcrumb>(
    `/spaces/${spaceId}/breadcrumb`,
    { params: { include: serializeInclude(include) } }
  );
  return response.data;
}
