import {
  addHost,
  addInvite,
  cancelEvent,
  createEvent,
  deleteEvent,
  fetchEvent,
  fetchEventRsvps,
  fetchInvitees,
  fetchManyEvents,
  removeHost,
  removeInvite,
  setRsvp,
  updateEvent,
  withdrawRsvp,
} from "../src/modules/events";
import { makeClient } from "./helpers/mockClient";

describe("node-sdk events — request shaping", () => {
  it("createEvent posts the full body to /events", async () => {
    const { client, projectInstance } = makeClient();
    await createEvent(client, {
      title: "Launch party",
      startTime: "2026-07-01T18:00:00Z",
      endTime: "2026-07-01T20:00:00Z",
      timezone: "UTC",
      type: "physical",
      actingUserId: "u1",
    });
    expect(projectInstance.post).toHaveBeenCalledWith("/events", {
      title: "Launch party",
      startTime: "2026-07-01T18:00:00Z",
      endTime: "2026-07-01T20:00:00Z",
      timezone: "UTC",
      type: "physical",
      actingUserId: "u1",
    });
  });

  it("fetchEvent strips eventId into the path and passes the rest as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchEvent(client, { eventId: "ev1", include: ["user", "space"] });
    expect(projectInstance.get).toHaveBeenCalledWith("/events/ev1", {
      params: { include: "user,space" },
    });
  });

  it("fetchManyEvents hits /events with the full body as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchManyEvents(client, { timezone: "UTC", timeWindow: "upcoming", spaceId: "s1" });
    expect(projectInstance.get).toHaveBeenCalledWith("/events", {
      params: { timezone: "UTC", timeWindow: "upcoming", spaceId: "s1" },
    });
  });

  it("fetchManyEvents sends Date startsAfter / startsBefore as ISO strings", async () => {
    const { client, projectInstance } = makeClient();
    await fetchManyEvents(client, {
      timezone: "UTC",
      startsAfter: new Date("2026-07-01T00:00:00.000Z"),
      startsBefore: "2026-08-01T00:00:00.000Z",
    });
    const [, config] = projectInstance.get.mock.calls[0];
    expect(config.params.startsAfter).toBe("2026-07-01T00:00:00.000Z");
    expect(config.params.startsBefore).toBe("2026-08-01T00:00:00.000Z");
  });

  it("fetchManyEvents sends the required viewer timezone alone when nothing else is given", async () => {
    const { client, projectInstance } = makeClient();
    await fetchManyEvents(client, { timezone: "Asia/Kolkata" });
    expect(projectInstance.get).toHaveBeenCalledWith("/events", { params: { timezone: "Asia/Kolkata" } });
  });

  it("updateEvent strips eventId into the path and patches the rest", async () => {
    const { client, projectInstance } = makeClient();
    await updateEvent(client, { eventId: "ev1", title: "New title", actingUserId: "h1" });
    expect(projectInstance.patch).toHaveBeenCalledWith("/events/ev1", {
      title: "New title",
      actingUserId: "h1",
    });
  });

  it("cancelEvent posts the cancel route with actingUserId in the body", async () => {
    const { client, projectInstance } = makeClient();
    await cancelEvent(client, { eventId: "ev1", actingUserId: "h1" });
    expect(projectInstance.post).toHaveBeenCalledWith("/events/ev1/cancel", {
      actingUserId: "h1",
    });
  });

  it("deleteEvent deletes /events/:id, sending actingUserId as a param", async () => {
    const { client, projectInstance } = makeClient();
    await deleteEvent(client, { eventId: "ev1", actingUserId: "h1" });
    expect(projectInstance.delete).toHaveBeenCalledWith("/events/ev1", {
      params: { actingUserId: "h1" },
    });
  });

  it("setRsvp sends the RSVPer's timezone when given", async () => {
    const { client, projectInstance } = makeClient();
    await setRsvp(client, { eventId: "ev1", status: "going", timezone: "Asia/Kolkata", actingUserId: "u1" });
    const [path, body] = projectInstance.post.mock.calls[0];
    expect(path).toBe("/events/ev1/rsvp");
    expect(body).toEqual({ status: "going", timezone: "Asia/Kolkata", actingUserId: "u1" });
  });

  it("createEvent sends an all-day event's dates as given", async () => {
    const { client, projectInstance } = makeClient();
    const data = {
      title: "Holiday market",
      startDate: "2026-12-20",
      endDate: "2026-12-21",
      type: "physical" as const,
      address: "Main square",
      actingUserId: "u1",
    };
    await createEvent(client, data);
    expect(projectInstance.post).toHaveBeenCalledWith("/events", data);
  });

  it("setRsvp strips eventId into the path and posts the rest", async () => {
    const { client, projectInstance } = makeClient();
    await setRsvp(client, { eventId: "ev1", status: "going", actingUserId: "u1" });
    expect(projectInstance.post).toHaveBeenCalledWith("/events/ev1/rsvp", {
      status: "going",
      actingUserId: "u1",
    });
  });

  it("withdrawRsvp sends the actor in the query, no body", async () => {
    const { client, projectInstance } = makeClient();
    await withdrawRsvp(client, { eventId: "ev1", actingUserId: "u1" });
    expect(projectInstance.delete).toHaveBeenCalledWith("/events/ev1/rsvp", {
      params: { actingUserId: "u1" },
    });
  });

  it("addHost posts userId to /events/:id/hosts", async () => {
    const { client, projectInstance } = makeClient();
    await addHost(client, { eventId: "ev1", userId: "u1", actingUserId: "h1" });
    expect(projectInstance.post).toHaveBeenCalledWith("/events/ev1/hosts", {
      userId: "u1",
      actingUserId: "h1",
    });
  });

  it("removeHost puts the user in the path and the actor in the query, no body", async () => {
    const { client, projectInstance } = makeClient();
    await removeHost(client, { eventId: "ev1", userId: "u1", actingUserId: "h1" });
    expect(projectInstance.delete).toHaveBeenCalledWith("/events/ev1/hosts/u1", {
      params: { actingUserId: "h1" },
    });
  });

  it("addInvite posts userId to /events/:id/invites", async () => {
    const { client, projectInstance } = makeClient();
    await addInvite(client, { eventId: "ev1", userId: "u1", actingUserId: "h1" });
    expect(projectInstance.post).toHaveBeenCalledWith("/events/ev1/invites", {
      userId: "u1",
      actingUserId: "h1",
    });
  });

  it("removeInvite puts the user in the path and the actor in the query, no body", async () => {
    const { client, projectInstance } = makeClient();
    await removeInvite(client, { eventId: "ev1", userId: "u1", actingUserId: "h1" });
    expect(projectInstance.delete).toHaveBeenCalledWith("/events/ev1/invites/u1", {
      params: { actingUserId: "h1" },
    });
  });

  it("fetchInvitees strips eventId into the path and passes the rest as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchInvitees(client, { eventId: "ev1", page: 2, actingUserId: "h1" });
    expect(projectInstance.get).toHaveBeenCalledWith("/events/ev1/invites", {
      params: { page: 2, actingUserId: "h1" },
    });
  });

  it("fetchEventRsvps strips eventId into the path and passes the rest as params", async () => {
    const { client, projectInstance } = makeClient();
    await fetchEventRsvps(client, { eventId: "ev1", status: ["going", "maybe"], actingUserId: "u1" });
    expect(projectInstance.get).toHaveBeenCalledWith("/events/ev1/rsvps", {
      params: { status: "going,maybe", actingUserId: "u1" },
    });
  });
});

describe("node-sdk events — response mapping", () => {
  it("createEvent returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const event = { id: "ev1", title: "Launch party" };
    projectInstance.post.mockResolvedValueOnce({ data: event });
    await expect(
      createEvent(client, { title: "Launch party", startTime: "2026-07-01T18:00:00Z", endTime: "2026-07-01T20:00:00Z", timezone: "UTC", type: "physical", actingUserId: "u1" }),
    ).resolves.toEqual(event);
  });

  it("fetchEvent returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const event = { id: "ev1" };
    projectInstance.get.mockResolvedValueOnce({ data: event });
    await expect(fetchEvent(client, { eventId: "ev1" })).resolves.toEqual(event);
  });

  it("fetchManyEvents returns the full PaginatedResponse envelope", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = { data: [{ id: "ev1" }], pagination: { page: 1, limit: 10, total: 1 } };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });
    await expect(fetchManyEvents(client, { timezone: "UTC" })).resolves.toEqual(envelope);
  });

  it("updateEvent returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const event = { id: "ev1", title: "New title" };
    projectInstance.patch.mockResolvedValueOnce({ data: event });
    await expect(
      updateEvent(client, { eventId: "ev1", title: "New title", actingUserId: "h1" }),
    ).resolves.toEqual(event);
  });

  it("cancelEvent returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const event = { id: "ev1", status: "cancelled" };
    projectInstance.post.mockResolvedValueOnce({ data: event });
    await expect(cancelEvent(client, { eventId: "ev1", actingUserId: "h1" })).resolves.toEqual(event);
  });

  it("deleteEvent resolves to undefined", async () => {
    const { client } = makeClient();
    await expect(deleteEvent(client, { eventId: "ev1", actingUserId: "h1" })).resolves.toBeUndefined();
  });

  it("setRsvp returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const event = { id: "ev1", rsvpCounts: { going: 1 } };
    projectInstance.post.mockResolvedValueOnce({ data: event });
    await expect(
      setRsvp(client, { eventId: "ev1", status: "going", actingUserId: "u1" }),
    ).resolves.toEqual(event);
  });

  it("withdrawRsvp returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const event = { id: "ev1", rsvpCounts: { going: 0 } };
    projectInstance.delete.mockResolvedValueOnce({ data: event });
    await expect(withdrawRsvp(client, { eventId: "ev1", actingUserId: "u1" })).resolves.toEqual(event);
  });

  it("addHost returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const event = { id: "ev1", hostIds: ["u1"] };
    projectInstance.post.mockResolvedValueOnce({ data: event });
    await expect(
      addHost(client, { eventId: "ev1", userId: "u1", actingUserId: "h1" }),
    ).resolves.toEqual(event);
  });

  it("removeHost returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const event = { id: "ev1", hostIds: [] };
    projectInstance.delete.mockResolvedValueOnce({ data: event });
    await expect(
      removeHost(client, { eventId: "ev1", userId: "u1", actingUserId: "h1" }),
    ).resolves.toEqual(event);
  });

  it("cancelEvent returns the short body for a caller who can't see the event", async () => {
    const { client, projectInstance } = makeClient();
    const short = { id: "ev1", status: "cancelled" };
    projectInstance.post.mockResolvedValueOnce({ data: short });
    await expect(cancelEvent(client, { eventId: "ev1", actingUserId: "h1" })).resolves.toEqual(short);
  });

  it("withdrawRsvp returns the short body for a caller who can no longer see the event", async () => {
    const { client, projectInstance } = makeClient();
    const short = { id: "ev1", userRsvp: null };
    projectInstance.delete.mockResolvedValueOnce({ data: short });
    await expect(withdrawRsvp(client, { eventId: "ev1", actingUserId: "u1" })).resolves.toEqual(short);
  });

  it("removeHost returns the short body after stepping down from an event the caller can't see", async () => {
    const { client, projectInstance } = makeClient();
    const short = { id: "ev1" };
    projectInstance.delete.mockResolvedValueOnce({ data: short });
    await expect(
      removeHost(client, { eventId: "ev1", userId: "h1", actingUserId: "h1" }),
    ).resolves.toEqual(short);
  });

  it("addInvite returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const event = { id: "ev1" };
    projectInstance.post.mockResolvedValueOnce({ data: event });
    await expect(
      addInvite(client, { eventId: "ev1", userId: "u1", actingUserId: "h1" }),
    ).resolves.toEqual(event);
  });

  it("removeInvite returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const event = { id: "ev1" };
    projectInstance.delete.mockResolvedValueOnce({ data: event });
    await expect(
      removeInvite(client, { eventId: "ev1", userId: "u1", actingUserId: "h1" }),
    ).resolves.toEqual(event);
  });

  it("fetchInvitees returns the full PaginatedResponse envelope", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = { data: [{ userId: "u1" }], pagination: { page: 1, limit: 10, total: 1 } };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });
    await expect(
      fetchInvitees(client, { eventId: "ev1", actingUserId: "h1" }),
    ).resolves.toEqual(envelope);
  });

  it("fetchEventRsvps returns the full PaginatedResponse envelope", async () => {
    const { client, projectInstance } = makeClient();
    const envelope = { data: [{ userId: "u1", status: "going" }], pagination: { page: 1, limit: 10, total: 1 } };
    projectInstance.get.mockResolvedValueOnce({ data: envelope });
    await expect(
      fetchEventRsvps(client, { eventId: "ev1" }),
    ).resolves.toEqual(envelope);
  });
});
