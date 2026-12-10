import { useCallback } from "react";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { includeConfig } from "../../utils/includeParam";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import { Event } from "../../interfaces/models/Event";
import { SublayError } from "../../errors/SublayError";

export interface RemoveInviteProps {
  eventId: string;
  /**
   * The invitee to remove. Their RSVP is dropped only on an `invite` event,
   * when an invite was removed and they can no longer RSVP to it.
   */
  userId: string;
  /** `"files"` adds the event's own `files` and its owner's `avatarFile` to the returned event. */
  include?: FilesIncludeParam;
}

/**
 * Removes a user's invite. Hosts only (403 `event/forbidden`, the space's
 * admins and moderators included), and on an event in a space only while
 * they are active members of it and not banned in it or a space above it
 * (403 `event/not-space-member`).
 */
function useRemoveInvite(): (props: RemoveInviteProps) => Promise<Event> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();

  const removeInvite = useCallback(
    async ({ eventId, userId, include }: RemoveInviteProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      const response = await axios.delete(
        `/${projectId}/events/${eventId}/invites/${userId}`,
        includeConfig(include)
      );

      return response.data as Event;
    },
    [projectId, axios]
  );

  return removeInvite;
}

export default useRemoveInvite;
