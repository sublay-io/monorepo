import { useCallback } from "react";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { SublayError } from "../../errors/SublayError";

/**
 * An action a space moderator takes on a report. Which ones a report accepts
 * depends on what was reported: an entity report takes `remove-entity`,
 * `ban-user`, `dismiss`; a comment report `remove-comment`, `ban-user`,
 * `dismiss`; a chat message report `remove-message`, `ban-user`, `dismiss`.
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
  /**
   * What the moderator did, stored on the report as its `actionTaken`.
   * Required for every report type; up to 255 characters. Never shown to the
   * content's author.
   */
  summary: string;
  /**
   * Why the author is banned, up to 1000 characters; kept in the space's ban
   * log and never shown to the banned user. Required with `ban-user`, and
   * only accepted with it. `null` (or an empty string) means no reason, which
   * `ban-user` refuses.
   */
  banReason?: string | null;
  /**
   * Why the content is removed, up to 1000 characters; stored as the removed
   * content's `moderationReason`, which its author and moderators can see.
   * Only accepted with the report's removal action (`remove-entity`,
   * `remove-comment` or `remove-message`). `null` (or an empty string) means
   * no reason.
   */
  moderationReason?: string | null;
}

/**
 * Hook to handle a report in a space, whatever was reported (entity, comment
 * or chat message). The server reads the reported content and its author from
 * the report, so the request names neither; `ban-user` bans the reported
 * content's author from the space. The moderator is the signed-in user.
 *
 * @example
 * const handleSpaceReport = useHandleSpaceReport();
 *
 * await handleSpaceReport({
 *   spaceId: "space-uuid",
 *   reportId: "report-uuid",
 *   actions: ["remove-entity", "ban-user"],
 *   summary: "Removed spam content and banned user",
 *   moderationReason: "Spam links",
 *   banReason: "Repeated spam after warnings",
 * });
 */
function useHandleSpaceReport(): (
  params: HandleSpaceReportProps
) => Promise<void> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const handleSpaceReport = useCallback(
    async ({
      spaceId,
      reportId,
      actions,
      summary,
      banReason,
      moderationReason,
    }: HandleSpaceReportProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      if (!spaceId || !reportId) {
        throw new SublayError("spaceId and reportId are required");
      }

      // The server answers 204 with no body.
      await axios.patch(`/${projectId}/spaces/${spaceId}/reports/${reportId}`, {
        actions,
        summary,
        banReason,
        moderationReason,
      });
    },
    [projectId, axios]
  );

  return handleSpaceReport;
}

export default useHandleSpaceReport;
