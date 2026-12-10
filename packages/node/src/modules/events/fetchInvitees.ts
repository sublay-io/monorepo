import { serializeInclude } from "../../core/includeParam";
import type { FilesIncludeParam } from "../../interfaces/File";
import { SublayHttpClient } from "../../core/client";
import { EventInvite } from "../../interfaces/Event";
import { PaginatedResponse } from "../../interfaces/IPaginatedResponse";

export interface FetchInviteesProps {
  eventId: string;
  /** `"files"` adds the file records to the response: the record's own files and the avatars of the people (and spaces) in it. */
  include?: FilesIncludeParam;
  page?: number;
  limit?: number; // 1 to 100; over 100 is a 400, never clamped
  /**
   * The user this request acts as: one of the event's hosts, or an admin or
   * moderator of its space. It has exactly that user's powers on the event
   * and is recorded as theirs. Required.
   */
  actingUserId: string;
}

/**
 * Invitee (guest) list. Open to the event's hosts — on an event in a space,
 * while they are active members of it and not banned in it or a space above
 * it (403 `event/not-space-member` otherwise) — and to the active admins and
 * moderators of its space. Anyone else who can see the event gets 403
 * `event/forbidden`.
 */
export async function fetchInvitees(
  client: SublayHttpClient,
  data: FetchInviteesProps
): Promise<PaginatedResponse<EventInvite>> {
  const { eventId, ...rest } = data;
  const params = { ...rest, include: serializeInclude(rest.include) };
  const response = await client.projectInstance.get<
    PaginatedResponse<EventInvite>
  >(`/events/${eventId}/invites`, { params });
  return response.data;
}
