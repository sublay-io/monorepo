import { useCallback } from "react";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { includeConfig } from "../../utils/includeParam";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import { WithdrawRsvpResponse } from "../../interfaces/models/Event";
import { SublayError } from "../../errors/SublayError";

export interface WithdrawRsvpProps {
  eventId: string;
  /** `"files"` adds the event's own `files` and its owner's `avatarFile` to the returned event. */
  include?: FilesIncludeParam;
}

/**
 * Withdraws the logged-in user's RSVP. Works whenever they hold one, also on
 * an event they can no longer see. Returns the full event, or
 * `{ id, userRsvp: null }` when they can't see the event.
 */
function useWithdrawRsvp(): (
  props: WithdrawRsvpProps
) => Promise<WithdrawRsvpResponse> {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();

  const withdrawRsvp = useCallback(
    async ({ eventId, include }: WithdrawRsvpProps) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      const response = await axios.delete(
        `/${projectId}/events/${eventId}/rsvp`,
        includeConfig(include)
      );

      return response.data as WithdrawRsvpResponse;
    },
    [projectId, axios]
  );

  return withdrawRsvp;
}

export default useWithdrawRsvp;
