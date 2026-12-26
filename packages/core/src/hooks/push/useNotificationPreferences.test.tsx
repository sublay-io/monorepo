import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { cleanup, waitFor } from "@testing-library/react";

import {
  renderHookWithStore,
  makeRtkQueryStore,
  stubFetchMock,
  unstubFetchMock,
  jsonResponse,
  makeAuthUser,
  type FetchMockHandle,
} from "../../test-utils";
import { setUser } from "../../store/slices/userSlice";
import useNotificationPreferences from "./useNotificationPreferences";

let fetchHandle: FetchMockHandle;

beforeEach(() => {
  fetchHandle = stubFetchMock(async () => jsonResponse({ disabledTypes: [] }));
});

afterEach(() => {
  cleanup();
  unstubFetchMock();
  vi.restoreAllMocks();
});

function storeWithUser() {
  const store = makeRtkQueryStore();
  store.dispatch(setUser(makeAuthUser({ id: "user-1" })));
  return store;
}

describe("useNotificationPreferences.updatePreferences", () => {
  it("rejects sdk/not-signed-in without a user, and sends nothing", async () => {
    const { result } = renderHookWithStore(() => useNotificationPreferences());
    await expect(result.current.updatePreferences({ disabledTypes: [] })).rejects.toMatchObject({
      name: "SublayError",
      code: "sdk/not-signed-in",
    });
    expect(fetchHandle.fetchMock).not.toHaveBeenCalled();
  });

  it("rejects without a code when there is no project", async () => {
    const { result } = renderHookWithStore(() => useNotificationPreferences(), {
      projectId: "",
      store: storeWithUser(),
    });
    const caught = await result.current
      .updatePreferences({ disabledTypes: [] })
      .catch((e: unknown) => e);
    expect(caught).toMatchObject({ name: "SublayError", message: "No project specified" });
    expect((caught as { code?: string }).code).toBeUndefined();
  });

  it("rejects the server's error without logging", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const { result } = renderHookWithStore(() => useNotificationPreferences(), {
      store: storeWithUser(),
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    fetchHandle.fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: "No.", code: "push/forbidden" }, 403),
    );
    await expect(
      result.current.updatePreferences({ disabledTypes: ["reputation-grant"] }),
    ).rejects.toMatchObject({ name: "SublayError", status: 403 });
    expect(consoleError).not.toHaveBeenCalled();
  });
});
