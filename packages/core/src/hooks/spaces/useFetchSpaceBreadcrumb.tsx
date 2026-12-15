import { useCallback } from "react";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { includeConfig } from "../../utils/includeParam";
import useProject from "../projects/useProject";
import { SpaceBreadcrumb } from "../../interfaces/SpaceBreadcrumb";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { SublayError } from "../../errors/SublayError";

export interface FetchSpaceBreadcrumbProps {
  spaceId: string;
  /** `"files"` adds each visible space's `avatarFile` (`null` when none or without the files-images bundle). */
  include?: FilesIncludeParam;
}

/**
 * The path from the top-level space down to the requested one, root first,
 * under `data` (the server body). The requested space is always the last
 * entry, and always visible; spaces above it the viewer can't see are
 * `{ hidden: true }` entries. The requested space's depth is
 * `data.length - 1` (0 for a top-level space).
 */
function useFetchSpaceBreadcrumb(): (
  props: FetchSpaceBreadcrumbProps
) => Promise<SpaceBreadcrumb> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchSpaceBreadcrumb = useCallback(
    async ({ spaceId, include }: FetchSpaceBreadcrumbProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      if (!spaceId) {
        throw new SublayError("Please pass a spaceId");
      }

      const response = await axios.get<SpaceBreadcrumb>(
        `/${projectId}/spaces/${spaceId}/breadcrumb`,
        includeConfig(include)
      );

      return response.data;
    },
    [projectId, axios]
  );

  return fetchSpaceBreadcrumb;
}

export default useFetchSpaceBreadcrumb;
