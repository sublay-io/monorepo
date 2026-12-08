import { SublayHttpClient } from "../../core/client";

/**
 * Every action a space report can take. Which ones a report accepts depends on
 * its target: an entity report takes `remove-entity`, `ban-user`, `dismiss`; a
 * comment report `remove-comment`, `ban-user`, `dismiss`; a chat message report
 * `remove-message`, `ban-user`, `dismiss`. Any other is 400
 * `report/invalid-actions`.
 */
export type SpaceReportAction =
  | "remove-entity"
  | "remove-comment"
  | "remove-message"
  | "ban-user"
  | "dismiss";

export interface HandleSpaceReportProps {
  spaceId: string;
  reportId: string;
  actions: SpaceReportAction[];
  /** What the moderator did, stored on the report as its `actionTaken`.
   * Required for every report type; up to 255 characters. Never shown to the
   * content's author. */
  summary: string;
  /** Why the author is banned (up to 1000 characters); kept in the space's
   * ban log and never shown to the banned user. Required when actions include
   * `ban-user`, and only accepted with it; the banned user is always the
   * author of the reported content, read from the report. `null` (or an empty
   * string) means no reason, which `ban-user` refuses. */
  banReason?: string | null;
  /** Why the content is removed (up to 1000 characters); stored as the
   * removed content's `moderationReason`, which its author and moderators can
   * see. Only accepted with the report's removal action (`remove-entity`,
   * `remove-comment` or `remove-message`). `null` (or an empty string) means
   * no reason. */
  moderationReason?: string | null;
  /**
   * The user this request acts as. The request has exactly that user's
   * permissions in the space and is recorded as theirs. Required.
   */
  actingUserId: string;
}

/**
 * PATCH /spaces/:spaceId/reports/:reportId — handle a report of any type; the
 * report's target is read from the report. Answers 204, no body.
 */
export async function handleSpaceReport(
  client: SublayHttpClient,
  data: HandleSpaceReportProps
): Promise<void> {
  const { spaceId, reportId, ...body } = data;
  await client.projectInstance.patch(
    `/spaces/${spaceId}/reports/${reportId}`,
    body
  );
}
