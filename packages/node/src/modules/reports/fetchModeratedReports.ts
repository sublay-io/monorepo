import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { Report, ReportStatus, ReportTargetType } from "../../interfaces/Report";
import { PaginatedResponse } from "../../interfaces/IPaginatedResponse";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../core/spaceReputationParams";

export interface FetchModeratedReportsProps
  extends SpaceReputationContextParams {
  /** `"files"` adds the file records to the response: each report target's own `files` and the avatars of the people and spaces in each report. */
  include?: FilesIncludeParam;
  actingUserId: string;
  spaceId?: string;
  targetType?: ReportTargetType;
  status?: ReportStatus;
  /** Time order: `createdAt` in `sortDir` (server default desc, newest first). */
  sortBy?: "createdAt";
  sortDir?: "asc" | "desc";
  page?: number;
  limit?: number;
}

export async function fetchModeratedReports(
  client: SublayHttpClient,
  data: FetchModeratedReportsProps
): Promise<PaginatedResponse<Report>> {
  const { spaceReputation, ...rest } =
    data;
  const response = await client.projectInstance.get<PaginatedResponse<Report>>(
    "/reports/moderated",
    {
      params: {
        ...rest,
        include: serializeInclude(rest.include),
        ...buildSpaceReputationParams({ spaceReputation }),
      },
    }
  );
  return response.data;
}
