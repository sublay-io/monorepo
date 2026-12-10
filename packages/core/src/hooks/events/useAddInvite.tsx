import { useCallback } from "react";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { withInclude } from "../../utils/includeParam";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import { Event } from "../../interfaces/models/Event";
import { SublayError } from "../../errors/SublayError";

export interface AddInviteProps {
  eventId: string;
  /** The user to invite (userId only — never a foreignId). Re-inviting is a no-op. */
  userId: string;
  /** `"files"` adds the event's own `files` and its owner's `avatarFile` to the returned event. */
  include?: FilesIncludeParam;
}

/**
 * Invites a user to an event. Hosts only (403 `event/forbidden`), and on an
 * event in a space only while they are active members of it and not banned in
 * it or a space above it (403 `event/not-space-member`). A user who can't be
 * invited gets 409 `event/invitee-not-invitable`: one answer for a user who
 * can't read the space, is banned in it or a space above it, or — when the
 * space is private or members-only (or sits under such a space), or the event
 * is `members` — isn't an active member of the event's space itself.
 */
function useAddInvite(): (props: AddInviteProps) => Promise<Event> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();

  const addInvite = useCallback(
    async ({ eventId, userId, include }: AddInviteProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      const response = await axios.post(
        `/${projectId}/events/${eventId}/invites`,
        withInclude({ userId }, include)
      );

      return response.data as Event;
    },
    [projectId, axios]
  );

  return addInvite;
}

export default useAddInvite;
