import { SublayHttpClient } from "../../core/client";
import { withoutNulls } from "../../core/formData";
import {
  CreateReportResponse,
  ReportReason,
  ReportTargetType,
} from "../../interfaces/Report";

export interface CreateReportProps {
  actingUserId: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  details?: string | null;
}

export async function createReport(
  client: SublayHttpClient,
  data: CreateReportProps
): Promise<CreateReportResponse> {
  const response = await client.projectInstance.post<CreateReportResponse>(
    "/reports",
    // On a create a `null` field means the same as leaving it out.
    withoutNulls(data)
  );
  return response.data;
}
