import { useCallback } from "react";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { includeParam } from "../../utils/includeParam";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import { EventInvite } from "../../interfaces/models/Event";
import { PaginatedResponse } from "../../interfaces/PaginatedResponse";
import { SublayError } from "../../errors/SublayError";

export interface FetchInviteesProps {
  eventId: string;
  page?: number | null;
  limit?: number | null;
  /** `"files"` adds each person's `avatarFile` (`null` when none or without the files-images bundle). */
  include?: FilesIncludeParam;
}

/**
 * Invitee (guest) list. Open to the event's hosts — on an event in a space,
 * while they are active members of it and not banned in it or a space above
 * it (403 `event/not-space-member` otherwise) — and to the active admins and
 * moderators of its space. Anyone else who can see the event gets 403
 * `event/forbidden`.
 */
function useFetchInvitees(): (
  props: FetchInviteesProps
) => Promise<PaginatedResponse<EventInvite>> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();

  const fetchInvitees = useCallback(
    async ({ eventId, page, limit, include }: FetchInviteesProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      const params: Record<string, any> = {};
      if (page != null) params.page = page;
      if (limit != null) params.limit = limit;
      const includeValue = includeParam(include);
      if (includeValue !== undefined) params.include = includeValue;

      const response = await axios.get<PaginatedResponse<EventInvite>>(
        `/${projectId}/events/${eventId}/invites`,
        { params }
      );

      return response.data;
    },
    [projectId, axios]
  );

  return fetchInvitees;
}

export default useFetchInvitees;
