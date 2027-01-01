import { useCallback, useEffect, useRef, useState } from "react";
import { useStableObject } from "../useStableObject";

import useFetchEvent from "./useFetchEvent";
import useUpdateEvent, { UpdateEventProps } from "./useUpdateEvent";
import { refuseUpdateWrapper } from "../../utils/refuseUpdateWrapper";
import useDeleteEvent from "./useDeleteEvent";
import useCancelEvent from "./useCancelEvent";
import useSetRsvp from "./useSetRsvp";
import useWithdrawRsvp from "./useWithdrawRsvp";

import {
  CancelEventResponse,
  Event,
  EventInclude,
  EventIncludeParam,
  RsvpStatus,
  WithdrawRsvpResponse,
} from "../../interfaces/models/Event";
import { handleError } from "../../utils/handleError";
import { SublayError, toSublayError } from "../../errors/SublayError";
import { SDK_ERROR_CODES, sdkError } from "../../errors/sdkErrorCodes";
import { keepHeldAvatar } from "../../utils/heldAvatar";
import { useSublaySelector } from "../../store/hooks";
import { selectUser as selectAuthUser } from "../../store/slices/authSlice";

// A short body (`{ id, status }`, `{ id, userRsvp }`) answers a caller who
// can no longer see the event; a full event always carries its `shortId`.
function isFullEvent(
  body: Event | CancelEventResponse | WithdrawRsvpResponse
): body is Event {
  return "shortId" in body;
}

// Mutation responses carry `user` (a user summary) and `userRsvp`, and
// `files` with the owner's `avatarFile` only when they asked with
// `include: "files"`, which useUpdateEvent does whenever it changes the
// event's files. So they're merged onto the current event rather than
// replacing it: what a response leaves out (`space`, and `files` when not
// asked for) stays as the hook fetched it, and what it carries replaces the
// old value. `user` is merged one level deep (a `spaceReputation` the
// response lacks is kept), and the owner's held `avatarFile` is kept only
// while it is still their avatar (`keepHeldAvatar`).
function mergeEventResponse(
  current: Event | null | undefined,
  response: Event
): Event {
  if (!current || current.id !== response.id) return response;
  const merged: Event = { ...current, ...response };
  if (current.user && response.user) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { avatarFile: _held, ...heldRest } = current.user;
    merged.user =
      keepHeldAvatar({ ...heldRest, ...response.user }, current.user) ?? null;
  }
  return merged;
}

// The refusal of an action called before the event loaded.
function notLoaded(action: string) {
  return sdkError(
    SDK_ERROR_CODES.notLoaded,
    `[Sublay] ${action}: no event is loaded yet.`
  );
}

export type UseEventDataProps =
  | {
      event: Event;
      eventId?: undefined;
      include?: undefined;
    }
  | {
      event?: undefined;
      eventId: string;
      include?: EventIncludeParam;
    };

export interface UseEventDataValues {
  /**
   * The event. `undefined` before the first load, `null` when there is
   * nothing to show: a load failed (see `error`), or the event was deleted or
   * is no longer visible to the user. While another event loads, the
   * previous one stays until it arrives; a failed load never leaves it in
   * place.
   */
  event: Event | null | undefined;
  setEvent: React.Dispatch<React.SetStateAction<Event | null | undefined>>;
  /** `true` while the event is being fetched. */
  loading: boolean;
  /**
   * Why the last load failed (`event/not-found` for an event that doesn't
   * exist or the user can't see), `null` otherwise. Only loads set it: an
   * action that fails rejects instead. A failed reload of the event held
   * (a new `include`) keeps it, with `error` set; any other failed load
   * leaves `event` `null`.
   */
  error: SublayError | null;
  // Each action rejects with a `SublayError` when it fails:
  // `"sdk/not-loaded"` (before sending) when no event is held yet, otherwise
  // the server's error, with the event left as it was. When the provider
  // moved to another event while the request was out, the action still
  // resolves (it happened) and nothing is written to the event shown now.
  /**
   * Update the event this provider holds; pass the changes alone. Resolves
   * with the updated event as the server sent it, which the provider merges
   * onto the event it shows. Also rejects with `"sdk/invalid-input"` when the
   * changes are wrapped in an `update` object.
   */
  updateEvent(
    changes: Omit<UpdateEventProps, "eventId">
  ): Promise<Event>;
  /** Delete the event this provider holds. Resolves once it's deleted; `event` becomes `null`. */
  deleteEvent: () => Promise<void>;
  /**
   * Cancel the event this provider holds. Resolves with the server's answer:
   * the cancelled event, or `{ id, status }` when the caller can no longer
   * see it (then `event` becomes `null`).
   */
  cancelEvent: () => Promise<CancelEventResponse>;
  /**
   * RSVP to the event this provider holds. Resolves with the event as the
   * server sent it, carrying the new `userRsvp`.
   *
   * `timezone`: the RSVPer's IANA timezone name, read only for a floating
   * all-day event (see `useSetRsvp`).
   */
  setRsvp: (status: RsvpStatus, timezone?: string | null) => Promise<Event>;
  /**
   * Withdraw the caller's RSVP. Resolves with the server's answer: the
   * event, or `{ id, userRsvp }` when the caller can no longer see it (then
   * `event` becomes `null`).
   */
  withdrawRsvp: () => Promise<WithdrawRsvpResponse>;
}

function useEventData(props: UseEventDataProps): UseEventDataValues {
  const eventProp = "event" in props ? props.event : undefined;
  const eventId = "eventId" in props ? props.eventId : undefined;
  const include = "include" in props ? props.include : undefined;
  // Flattened to a string for the fetch effect's deps: an inline array is a
  // fresh reference every render and would re-run the effect each time.
  const includeKey = Array.isArray(include) ? include.join(",") : include;

  const [event, setEvent] = useState<Event | undefined | null>(eventProp);
  // Loading from the first render when there is an id to fetch, so there's
  // no frame that looks like neither loading nor loaded.
  const [loading, setLoading] = useState<boolean>(!eventProp && !!eventId);
  const [error, setError] = useState<SublayError | null>(null);

  // Cache of fetched events by id, then by the `include` they were fetched
  // with, so going back to an `include` used before needs no request.
  const eventCache = useRef<Record<string, Record<string, Event>>>({});

  // The event carries the signed-in user's own RSVP (`userRsvp`), so it is
  // fetched again, and the cache dropped, when the user signs in, signs out
  // or switches accounts. An event passed in as a prop is used as given.
  const userId = useSublaySelector(selectAuthUser)?.id ?? null;
  const fetchedForUserRef = useRef(userId);
  // The user and the `include` the held event was loaded with. The fetch
  // effect loads again when either differs; a failed load keeps the held
  // event only while it is the one asked for and this same user's.
  const heldForUserRef = useRef(userId);
  const heldIncludeKeyRef = useRef(includeKey ?? "");
  // The held event, read by the fetch effect without being one of its
  // dependencies, so a local change doesn't start another request.
  const eventRef = useRef(event);
  eventRef.current = event;
  // Every run of the fetch effect bumps this, and a response only lands if
  // no later run has happened.
  const requestSeqRef = useRef(0);
  // The event id the load in flight is for (null when none), so a delete
  // cancels only a load of that same event.
  const inFlightIdRef = useRef<string | null>(null);
  // Ids of events deleted here, or answered with a short body (the caller
  // can no longer see them). The fetch effect shows `null` for them instead of
  // refilling them from the cache or the server.
  const goneIds = useRef<Set<string>>(new Set());

  const fetchEvent = useFetchEvent();
  const updateEvent = useUpdateEvent();
  const deleteEvent = useDeleteEvent();
  const cancelEvent = useCancelEvent();
  const setRsvp = useSetRsvp();
  const withdrawRsvp = useWithdrawRsvp();

  // Merge a full-event response onto the current state and keep the cache in
  // step, so switching away and back shows it. Merged onto the event held
  // now (never the one captured when the action started, so an RSVP that
  // landed meanwhile stays), and only while the hook holds that event.
  const applyEvent = useCallback((response: Event) => {
    const byInclude = eventCache.current[response.id];
    if (byInclude) {
      for (const key of Object.keys(byInclude)) {
        byInclude[key] = mergeEventResponse(byInclude[key], response);
      }
    }
    setEvent((current) => {
      if (!current || current.id !== response.id) return current;
      const merged = mergeEventResponse(current, response);
      (eventCache.current[response.id] ??= {})[heldIncludeKeyRef.current] = merged;
      return merged;
    });
  }, []);

  // The event is gone for this caller (deleted, or no longer visible). The
  // event shown becomes `null` only while it is that one.
  const markGone = useCallback((id: string) => {
    delete eventCache.current[id];
    goneIds.current.add(id);
    // Gone is no load failure: `error` is cleared with it. A load of this
    // same event still in flight is dropped, so it doesn't bring it back; a
    // load of another event (the provider moved on) goes ahead.
    if (inFlightIdRef.current === id) {
      requestSeqRef.current += 1;
      inFlightIdRef.current = null;
      setLoading(false);
    }
    if (eventRef.current?.id === id) setError(null);
    setEvent((current) => (current && current.id === id ? null : current));
  }, []);

  const handleUpdateEvent = useCallback(
    async (changes: Omit<UpdateEventProps, "eventId">): Promise<Event> => {
      if (!event) throw notLoaded("updateEvent");
      refuseUpdateWrapper("useEvent().updateEvent", changes, "as the argument itself");
      let newEvent: Event;
      try {
        newEvent = await updateEvent({ ...changes, eventId: event.id });
      } catch (err) {
        throw toSublayError(err);
      }
      applyEvent(newEvent);
      return newEvent;
    },
    [event, updateEvent, applyEvent]
  );

  const handleDeleteEvent = useCallback(async (): Promise<void> => {
    if (!event) throw notLoaded("deleteEvent");
    const id = event.id;
    try {
      await deleteEvent({ eventId: id });
    } catch (err) {
      throw toSublayError(err);
    }
    markGone(id);
  }, [event, deleteEvent, markGone]);

  const handleCancelEvent = useCallback(async (): Promise<CancelEventResponse> => {
    if (!event) throw notLoaded("cancelEvent");
    const id = event.id;
    let response: CancelEventResponse;
    try {
      response = await cancelEvent({ eventId: id });
    } catch (err) {
      throw toSublayError(err);
    }
    if (isFullEvent(response)) applyEvent(response);
    else markGone(id);
    return response;
  }, [event, cancelEvent, applyEvent, markGone]);

  const handleSetRsvp = useCallback(
    async (status: RsvpStatus, timezone?: string | null): Promise<Event> => {
      if (!event) throw notLoaded("setRsvp");
      let newEvent: Event;
      try {
        newEvent = await setRsvp(
          timezone === undefined
            ? { eventId: event.id, status }
            : { eventId: event.id, status, timezone },
        );
      } catch (err) {
        throw toSublayError(err);
      }
      applyEvent(newEvent);
      return newEvent;
    },
    [event, setRsvp, applyEvent]
  );

  const handleWithdrawRsvp = useCallback(async (): Promise<WithdrawRsvpResponse> => {
    if (!event) throw notLoaded("withdrawRsvp");
    const id = event.id;
    let response: WithdrawRsvpResponse;
    try {
      response = await withdrawRsvp({ eventId: id });
    } catch (err) {
      throw toSublayError(err);
    }
    if (isFullEvent(response)) applyEvent(response);
    else markGone(id);
    return response;
  }, [event, withdrawRsvp, applyEvent, markGone]);

  useEffect(() => {
    const handleFetchEvent = async () => {
      const requestSeq = ++requestSeqRef.current;
      const include = includeKey ?? "";

      if (!eventId) {
        // An event prop (or nothing): nothing to load.
        setLoading(false);
        setError(null);
        return;
      }

      const userChanged = fetchedForUserRef.current !== userId;
      fetchedForUserRef.current = userId;
      if (userChanged) {
        // Loaded for the previous user: their RSVP, and what they could see.
        eventCache.current = {};
        goneIds.current.clear();
      } else {
        // Already holding this event, loaded with this `include`.
        const held = eventRef.current;
        if (
          held &&
          held.id === eventId &&
          heldForUserRef.current === userId &&
          heldIncludeKeyRef.current === include
        ) {
          setLoading(false);
          setError(null);
          return;
        }
      }

      // Gone (deleted or no longer visible): show nothing, never a refetch or
      // the previous id's event.
      if (goneIds.current.has(eventId)) {
        setEvent(null);
        setLoading(false);
        setError(null);
        return;
      }

      const showLoaded = (loaded: Event) => {
        heldForUserRef.current = userId;
        heldIncludeKeyRef.current = include;
        setEvent(loaded);
        setLoading(false);
        setError(null);
      };

      const cached = eventCache.current[eventId]?.[include];
      if (cached) {
        showLoaded(cached);
        return;
      }

      setLoading(true);
      setError(null);
      inFlightIdRef.current = eventId;
      try {
        const fetchedEvent = await fetchEvent({
          eventId,
          include: include ? (include.split(",") as EventInclude[]) : undefined,
        });
        if (requestSeq !== requestSeqRef.current) return;
        (eventCache.current[eventId] ??= {})[include] = fetchedEvent;
        showLoaded(fetchedEvent);
      } catch (err) {
        handleError(err, "Failed to fetch event");
        if (requestSeq !== requestSeqRef.current) return;
        setError(toSublayError(err));
        setLoading(false);
        // The held event stays only when it is the one asked for, loaded for
        // this same user (a reload with another `include`). Anything else
        // (another event, or one the previous account loaded) is cleared.
        const held = eventRef.current;
        if (!(held && held.id === eventId && heldForUserRef.current === userId)) {
          setEvent(null);
        }
      } finally {
        if (requestSeq === requestSeqRef.current) inFlightIdRef.current = null;
      }
    };

    handleFetchEvent();
  }, [fetchEvent, eventId, includeKey, userId]);

  // Stable while its content is the same, so an object created again on every
  // render (an inline `event={{ ... }}`) isn't a change.
  const stableEventProp = useStableObject(eventProp);
  useEffect(() => {
    if (stableEventProp) {
      heldForUserRef.current = userId;
      setEvent(stableEventProp);
    }
    // Only a new prop: the user it's held for is read when it arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stableEventProp]);

  return {
    event,
    setEvent,
    loading,
    error,
    updateEvent: handleUpdateEvent,
    deleteEvent: handleDeleteEvent,
    cancelEvent: handleCancelEvent,
    setRsvp: handleSetRsvp,
    withdrawRsvp: handleWithdrawRsvp,
  };
}

export default useEventData;
