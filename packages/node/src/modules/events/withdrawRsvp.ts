import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { WithdrawRsvpResponse } from "../../interfaces/Event";

export interface WithdrawRsvpProps {
  eventId: string;
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
  /** The user the service key acts as, held to that user's own event visibility. */
  actingUserId: string;
}

/**
 * Withdraws the caller's RSVP. Works whenever they hold one, also on an event
 * they can no longer see. Returns the full event, or `{ id, userRsvp: null }`
 * when they can't see the event.
 */
export async function withdrawRsvp(
  client: SublayHttpClient,
  data: WithdrawRsvpProps
): Promise<WithdrawRsvpResponse> {
  const { eventId, actingUserId, include } = data;
  const response = await client.projectInstance.delete<WithdrawRsvpResponse>(
    `/events/${eventId}/rsvp`,
    { params: { actingUserId, include: serializeInclude(include) } }
  );
  return response.data;
}
