import { useCallback } from "react";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { includeParam } from "../../utils/includeParam";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import { EventRsvp, RsvpStatus } from "../../interfaces/models/Event";
import { PaginatedResponse } from "../../interfaces/PaginatedResponse";
import { SublayError } from "../../errors/SublayError";

export interface FetchEventRsvpsProps {
  eventId: string;
  page?: number | null;
  limit?: number | null;
  /** RSVP statuses to filter by, e.g. ["going","maybe"]. Omit for all. */
  status?: RsvpStatus | RsvpStatus[] | null;
  /** `"files"` adds each person's `avatarFile` (`null` when none or without the files-images bundle). */
  include?: FilesIncludeParam;
}

/**
 * Named RSVP (guest) list. Visible to any viewer of the event when its
 * `guestListVisible` is true; otherwise only to hosts who are active members
 * of the event's space (any host, for an event with no space) and the active
 * admins and moderators of its space (403 `event/guest-list-hidden` for anyone
 * else). RSVP counts themselves are public via the event's `rsvpCounts`.
 */
function useFetchEventRsvps(): (
  props: FetchEventRsvpsProps
) => Promise<PaginatedResponse<EventRsvp>> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();

  const fetchEventRsvps = useCallback(
    async ({ eventId, page, limit, status, include }: FetchEventRsvpsProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      const params: Record<string, any> = {};
      if (page != null) params.page = page;
      if (limit != null) params.limit = limit;
      const includeValue = includeParam(include);
      if (includeValue !== undefined) params.include = includeValue;
      if (status) {
        params.status = Array.isArray(status) ? status.join(",") : status;
      }

      const response = await axios.get<PaginatedResponse<EventRsvp>>(
        `/${projectId}/events/${eventId}/rsvps`,
        { params }
      );

      return response.data;
    },
    [projectId, axios]
  );

  return fetchEventRsvps;
}

export default useFetchEventRsvps;
