import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, waitFor } from "@testing-library/react";

import {
  renderHookWithStore,
  stubFetchMock,
  unstubFetchMock,
  jsonResponse,
  makeAuthUser,
  type FetchMockHandle,
} from "../../test-utils";
import { setUser } from "../../store/slices/authSlice";
import { useAppNotificationsActions } from "./useAppNotificationsActions";
import {
  addNotifications,
  setUnreadCount,
  selectAppNotifications,
  selectAppNotificationsLoading,
  selectAppNotificationsPage,
  selectUnreadCount,
} from "../../store/slices/appNotificationsSlice";

let fetchHandle: FetchMockHandle;

const NOTIFICATION = {
  id: "n1",
  userId: "user-1",
  type: "system",
  isRead: false,
  metadata: { buttonData: null },
  createdAt: "2024-01-01T00:00:00.000Z",
  action: "view",
};

// Two unread notifications and one read one in the slice, with an unread count
// that also covers notifications on pages not loaded yet.
function seedNotifications(store: { dispatch: (action: any) => unknown }) {
  store.dispatch(
    addNotifications({
      notifications: [
        { ...NOTIFICATION, id: "n1", isRead: false },
        { ...NOTIFICATION, id: "n2", isRead: false },
        { ...NOTIFICATION, id: "n3", isRead: true },
      ] as any,
      hasMore: true,
      isFirstPage: true,
    }),
  );
  store.dispatch(setUnreadCount(5));
}

beforeEach(() => {
  fetchHandle = stubFetchMock(async () => jsonResponse({}, 404));
});

afterEach(() => {
  cleanup();
  unstubFetchMock();
  vi.restoreAllMocks();
});

describe("useAppNotificationsActions", () => {
  it("loadMore fetches the page after the last one loaded, and moves the page when it lands", async () => {
    fetchHandle.fetchMock.mockResolvedValueOnce(
      jsonResponse({
        data: [NOTIFICATION],
        pagination: { page: 2, pageSize: 10, totalPages: 2, totalItems: 11, hasMore: false },
      }),
    );
    const { result, store } = renderHookWithStore(() => useAppNotificationsActions(), {
      projectId: "test-project",
    });
    act(() => store.dispatch(setUser(makeAuthUser())));

    await act(async () => {
      await result.current.loadMore();
    });

    expect(new URL(fetchHandle.calls()[0].url).searchParams.get("page")).toBe("2");
    expect(selectAppNotificationsPage(store.getState())).toBe(2);
    expect(selectAppNotifications(store.getState())).toHaveLength(1);
    expect(selectAppNotificationsLoading(store.getState())).toBe(false);
  });

  it("loadMore is a silent no-op without an authenticated user", async () => {
    const { result } = renderHookWithStore(() => useAppNotificationsActions(), {
      projectId: "test-project",
    });
    await act(async () => {
      await result.current.loadMore();
    });
    expect(fetchHandle.calls()).toHaveLength(0);
  });

  describe("markNotificationAsRead", () => {
    it("optimistically marks read locally, then calls the API", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
      const { result, store } = renderHookWithStore(
        () => useAppNotificationsActions(),
        { projectId: "test-project" },
      );
      act(() => store.dispatch(setUser(makeAuthUser())));

      await act(async () => {
        await result.current.markNotificationAsRead({ notificationId: "n1" });
      });

      const postCall = fetchHandle.calls().find((c) => c.method === "POST");
      expect(postCall?.url).toContain("/test-project/app-notifications/n1/mark-as-read");
    });

    it("throws when there is no authenticated user", async () => {
      const { result } = renderHookWithStore(() => useAppNotificationsActions(), {
        projectId: "test-project",
      });

      await expect(
        result.current.markNotificationAsRead({ notificationId: "n1" }),
      ).rejects.toMatchObject({ name: "SublayError", code: "sdk/not-signed-in" });
    });

    it("rejects sdk/invalid-input without a notificationId, and no project without a code", async () => {
      const { result, store } = renderHookWithStore(() => useAppNotificationsActions(), {
        projectId: "test-project",
      });
      act(() => store.dispatch(setUser(makeAuthUser())));
      await expect(
        result.current.markNotificationAsRead({ notificationId: "" }),
      ).rejects.toMatchObject({ code: "sdk/invalid-input" });

      const noProject = renderHookWithStore(() => useAppNotificationsActions(), {
        projectId: "",
      });
      act(() => noProject.store.dispatch(setUser(makeAuthUser())));
      const caught = await noProject.result.current
        .markNotificationAsRead({ notificationId: "n1" })
        .catch((e: unknown) => e);
      expect(caught).toMatchObject({ name: "SublayError", message: "No project specified" });
      expect((caught as { code?: string }).code).toBeUndefined();
      const caughtAll = await noProject.result.current
        .markAllNotificationsAsRead()
        .catch((e: unknown) => e);
      expect((caughtAll as { code?: string }).code).toBeUndefined();
    });

    it("re-throws on a failed request, without logging", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500));
      const { result, store } = renderHookWithStore(
        () => useAppNotificationsActions(),
        { projectId: "test-project" },
      );
      act(() => store.dispatch(setUser(makeAuthUser())));

      await expect(
        result.current.markNotificationAsRead({ notificationId: "n1" }),
      ).rejects.toMatchObject({ name: "SublayError", status: 500 });
      expect(consoleError).not.toHaveBeenCalled();
      consoleError.mockRestore();
    });

    // Not wrapped in act(): act drops the catch block's dispatch on a reject.
    it("puts the notification back to unread when the request fails", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500));
      const { result, store } = renderHookWithStore(
        () => useAppNotificationsActions(),
        { projectId: "test-project" },
      );
      act(() => {
        store.dispatch(setUser(makeAuthUser()));
        seedNotifications(store);
      });

      await expect(
        result.current.markNotificationAsRead({ notificationId: "n1" }),
      ).rejects.toBeTruthy();

      expect(selectAppNotifications(store.getState()).map((n) => n.isRead)).toEqual([
        false,
        false,
        true,
      ]);
      expect(selectUnreadCount(store.getState())).toBe(5);
    });

    it("leaves an already-read notification read when the request fails", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500));
      const { result, store } = renderHookWithStore(
        () => useAppNotificationsActions(),
        { projectId: "test-project" },
      );
      act(() => {
        store.dispatch(setUser(makeAuthUser()));
        seedNotifications(store);
      });

      await expect(
        result.current.markNotificationAsRead({ notificationId: "n3" }),
      ).rejects.toBeTruthy();

      expect(selectAppNotifications(store.getState())[2].isRead).toBe(true);
      expect(selectUnreadCount(store.getState())).toBe(5);
    });
  });

  describe("refetch", () => {
    it("resets then loads page 1, marking isFirstPage", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(
        jsonResponse({
          data: [NOTIFICATION],
          pagination: { page: 1, pageSize: 10, totalPages: 1, totalItems: 1, hasMore: false },
        }),
      );
      const { result, store } = renderHookWithStore(
        () => useAppNotificationsActions(),
        { projectId: "test-project" },
      );
      act(() => store.dispatch(setUser(makeAuthUser())));

      await act(async () => {
        await result.current.refetch();
      });

      expect(selectAppNotifications(store.getState())).toHaveLength(1);
      const url = new URL(fetchHandle.calls()[0].url);
      expect(url.searchParams.get("page")).toBe("1");
    });

    it("does nothing, and doesn't reject, without an authenticated user", async () => {
      const { result } = renderHookWithStore(() => useAppNotificationsActions(), {
        projectId: "test-project",
      });

      await expect(result.current.refetch()).resolves.toBeUndefined();
      expect(fetchHandle.calls()).toHaveLength(0);
    });

    it("keeps the failure in error and doesn't reject", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500));
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { result, store } = renderHookWithStore(
        () => useAppNotificationsActions(),
        { projectId: "test-project" },
      );
      act(() => store.dispatch(setUser(makeAuthUser())));

      await expect(result.current.refetch()).resolves.toBeUndefined();
      await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
      expect(selectAppNotificationsLoading(store.getState())).toBe(false);
    });
  });

  describe("updateUnreadCount", () => {
    it("stores the fetched unread count", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ count: 7 }));
      const { result, store } = renderHookWithStore(
        () => useAppNotificationsActions(),
        { projectId: "test-project" },
      );
      act(() => store.dispatch(setUser(makeAuthUser())));

      await act(async () => {
        await result.current.updateUnreadCount();
      });

      expect(selectUnreadCount(store.getState())).toBe(7);
    });

    it("swallows the error and leaves the count untouched on failure", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500));
      const { result, store } = renderHookWithStore(
        () => useAppNotificationsActions(),
        { projectId: "test-project" },
      );
      act(() => store.dispatch(setUser(makeAuthUser())));

      await act(async () => {
        await result.current.updateUnreadCount();
      });

      expect(selectUnreadCount(store.getState())).toBe(0);
    });
  });

  describe("markAllNotificationsAsRead", () => {
    it("optimistically marks all read locally, then calls the API", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
      const { result, store } = renderHookWithStore(
        () => useAppNotificationsActions(),
        { projectId: "test-project" },
      );
      act(() => store.dispatch(setUser(makeAuthUser())));

      await act(async () => {
        await result.current.markAllNotificationsAsRead();
      });

      const postCall = fetchHandle.calls().find((c) => c.method === "POST");
      expect(postCall?.url).toContain("/test-project/app-notifications/mark-all-as-read");
    });

    // Not wrapped in act(): act drops the catch block's dispatch on a reject.
    it("restores the unread notifications and count when the request fails", async () => {
      fetchHandle.fetchMock.mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500));
      const { result, store } = renderHookWithStore(
        () => useAppNotificationsActions(),
        { projectId: "test-project" },
      );
      act(() => {
        store.dispatch(setUser(makeAuthUser()));
        seedNotifications(store);
      });

      await expect(result.current.markAllNotificationsAsRead()).rejects.toBeTruthy();

      expect(selectAppNotifications(store.getState()).map((n) => n.isRead)).toEqual([
        false,
        false,
        true,
      ]);
      expect(selectUnreadCount(store.getState())).toBe(5);
    });

    it("throws when there is no authenticated user", async () => {
      const { result } = renderHookWithStore(() => useAppNotificationsActions(), {
        projectId: "test-project",
      });

      await expect(result.current.markAllNotificationsAsRead()).rejects.toMatchObject({
        name: "SublayError",
        code: "sdk/not-signed-in",
      });
    });
  });
});
