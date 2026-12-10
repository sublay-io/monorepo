import { useCallback } from "react";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { PaginatedResponse } from "../../interfaces/PaginatedResponse";
import {
  Report,
  ReportStatus,
  ReportTargetType,
} from "../../interfaces/models/Report";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../utils/spaceReputationParams";
import { SublayError } from "../../errors/SublayError";
import { withoutUnset } from "../../utils/queryParams";

export interface FetchModeratedReportsParams extends SpaceReputationContextParams {
  spaceId?: string | null;
  /**
   * Message reports only appear in this queue for conversations attached to a
   * space. DM and group reports have no spaceId, so they are project-level and
   * surface in the dashboard instead.
   */
  targetType?: ReportTargetType | null;
  status?: ReportStatus | null;
  /** Time order: `createdAt` in `sortDir` (server default desc, newest first). */
  sortBy?: "createdAt" | null;
  sortDir?: "asc" | "desc" | null;
  page?: number | null;
  limit?: number | null;
}

/**
 * Hook to fetch reports for spaces the user can moderate. It always asks
 * for `files`: each report target comes with its own files and every person
 * and space in a report with their avatar.
 *
 * If spaceId is provided, returns reports for that specific space
 * If spaceId is omitted, returns reports from ALL spaces the user moderates
 *
 * @example
 * const fetchModeratedReports = useFetchModeratedReports();
 *
 * // Fetch reports for a specific space
 * const reports = await fetchModeratedReports({
 *   spaceId: "space-uuid",
 *   targetType: "entity",
 *   page: 1,
 *   limit: 20
 * });
 *
 * // Fetch reports from ALL spaces the user moderates
 * const allReports = await fetchModeratedReports({
 *   page: 1,
 *   limit: 20
 * });
 */
function useFetchModeratedReports(): (params: FetchModeratedReportsParams) => Promise<PaginatedResponse<Report>> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchModeratedReports = useCallback(
    async ({
      spaceId,
      targetType,
      status,
      sortBy,
      sortDir,
      page,
      limit,
      spaceReputation,
    }: FetchModeratedReportsParams) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      const params: Record<string, any> = withoutUnset({
        spaceId,
        targetType,
        status,
        sortBy,
        sortDir,
        page,
        limit,
        include: "files",
        ...buildSpaceReputationParams({ spaceReputation }),
      });

      const response = await axios.get<PaginatedResponse<Report>>(
        `/${projectId}/reports/moderated`,
        { params }
      );

      return response.data;
    },
    [projectId, axios]
  );

  return fetchModeratedReports;
}

export default useFetchModeratedReports;
