import { useCallback } from "react";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { withInclude } from "../../utils/includeParam";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import { Event, RsvpStatus } from "../../interfaces/models/Event";
import { SublayError } from "../../errors/SublayError";

export interface SetRsvpProps {
  eventId: string;
  status: RsvpStatus;
  /** `"files"` adds the event's own `files` and its owner's `avatarFile` to the returned event. */
  include?: FilesIncludeParam;
}

/**
 * Sets or changes the logged-in user's RSVP. Refused with 404
 * `event/not-found` when they can't see the event, 403
 * `space/posting-not-allowed` when they can but are banned in its space or a
 * space above it, and 403 `event/not-invited` on an `invite` event they see
 * only as an admin or moderator of its space, without an invite.
 */
function useSetRsvp(): (props: SetRsvpProps) => Promise<Event> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();

  const setRsvp = useCallback(
    async ({ eventId, status, include }: SetRsvpProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      const response = await axios.post(
        `/${projectId}/events/${eventId}/rsvp`,
        withInclude({ status }, include)
      );

      return response.data as Event;
    },
    [projectId, axios]
  );

  return setRsvp;
}

export default useSetRsvp;
