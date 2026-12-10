import { useCallback } from "react";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { withInclude } from "../../utils/includeParam";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import { Event } from "../../interfaces/models/Event";
import { SublayError } from "../../errors/SublayError";

export interface AddHostProps {
  eventId: string;
  /** The user to make a host. For an event in a space, an active member of it. */
  userId: string;
  /** `"files"` adds the event's own `files` and its owner's `avatarFile` to the returned event. */
  include?: FilesIncludeParam;
}

/**
 * Adds a host to an event. Only the event's owner may, while an active member
 * of the event's space and not banned in it or a space above it (403
 * `event/not-space-member` otherwise); other hosts get 403 `event/forbidden`.
 * For an event in a space, the new host must be an active member of it (409
 * `event/host-not-member`).
 */
function useAddHost(): (props: AddHostProps) => Promise<Event> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();

  const addHost = useCallback(
    async ({ eventId, userId, include }: AddHostProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      const response = await axios.post(
        `/${projectId}/events/${eventId}/hosts`,
        withInclude({ userId }, include)
      );

      return response.data as Event;
    },
    [projectId, axios]
  );

  return addHost;
}

export default useAddHost;
