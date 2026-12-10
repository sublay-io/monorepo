import React, { useContext } from "react";
import { describe, it, expect, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

import {
  renderHookWithAxios,
  resetAxiosMocks,
  makeSpaceDetailed,
  makeMemberPermissions,
  makeSpaceSummary,
} from "../../test-utils";
import { makeProvidersWrapper } from "../../context/testHelpers";
import { SpaceProvider, SpaceContext } from "../../context/space-context";
import useUpdateSpace, { mergeSpaceUpdate } from "./useUpdateSpace";

afterEach(() => {
  resetAxiosMocks();
});

describe("useUpdateSpace", () => {
  it("updates a space via a plain JSON request when there are no image uploads", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateSpace());

    const updated = makeSpaceDetailed({ name: "New name" });
    axiosPrivate.mockResponse("patch", updated);

    let returned;
    await act(async () => {
      returned = await result.current({
        spaceId: "space-1",
        name: "New name",
      });
    });

    expect(returned).toEqual(updated);

    const [call] = axiosPrivate.calls("patch");
    expect(call.url).toBe("/test-project/spaces/space-1");
    expect(call.body).toEqual({ name: "New name" });
  });

  it("merges a JSON update onto the SpaceProvider's space, keeping its hierarchy", async () => {
    const parentSpace = makeSpaceSummary({ id: "parent-1", shortId: "p1", name: "Parent", slug: null });
    const childSpaces = [
      makeSpaceSummary({ id: "child-1", shortId: "c1", name: "Child", slug: null, parentSpaceId: "space-1" }),
    ];
    const space = makeSpaceDetailed({ id: "space-1", name: "Old", parentSpace, childSpaces });

    const { Wrapper, axiosPrivate } = makeProvidersWrapper({
      beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", { breadcrumb: [] }),
    });

    const { result } = renderHook(
      () => ({ updateSpace: useUpdateSpace(), context: useContext(SpaceContext) }),
      {
        wrapper: ({ children }) => (
          <Wrapper>
            <SpaceProvider space={space}>{children}</SpaceProvider>
          </Wrapper>
        ),
      },
    );
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    // The update response: the space plus memberPermissions, without
    // parentSpace / childSpaces.
    const { parentSpace: _p, childSpaces: _c, ...base } = space;
    const memberPermissions = makeMemberPermissions({
      isAdmin: true,
      canPost: true,
      canModerate: true,
    });
    axiosPrivate.mockResponse("patch", { ...base, name: "New", memberPermissions });

    await act(async () => {
      await result.current.updateSpace({ spaceId: "space-1", name: "New" });
    });

    expect(result.current.context.space?.name).toBe("New");
    expect(result.current.context.space?.memberPermissions).toEqual(memberPermissions);
    expect(result.current.context.space?.parentSpace).toEqual(parentSpace);
    expect(result.current.context.space?.childSpaces).toEqual(childSpaces);
  });

  it("merges a multipart update onto the SpaceProvider's space too", async () => {
    const space = makeSpaceDetailed({ id: "space-1", avatarFileId: null });
    const { Wrapper, axiosPrivate } = makeProvidersWrapper({
      beforeRender: ({ axiosPrivate }) => axiosPrivate.mockResponse("get", { breadcrumb: [] }),
    });
    const { result } = renderHook(
      () => ({ updateSpace: useUpdateSpace(), context: useContext(SpaceContext) }),
      {
        wrapper: ({ children }) => (
          <Wrapper>
            <SpaceProvider space={space}>{children}</SpaceProvider>
          </Wrapper>
        ),
      },
    );
    await waitFor(() => expect(axiosPrivate.calls("get")).toHaveLength(1));

    const { parentSpace: _p, childSpaces: _c, ...base } = space;
    axiosPrivate.mockResponse("patch", { ...base, avatarFileId: "file-new" });

    const file = new File(["binary"], "avatar.png", { type: "image/png" });
    await act(async () => {
      await result.current.updateSpace({
        spaceId: "space-1",
        avatarFile: { file, options: { mode: "original-aspect", sizes: { small: 64 } } },
      });
    });

    expect(result.current.context.space?.avatarFileId).toBe("file-new");
  });

  it("updates a space via multipart FormData when a banner is provided", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateSpace());

    axiosPrivate.mockResponse("patch", makeSpaceDetailed());

    const file = new File(["binary"], "banner.png", { type: "image/png" });

    await act(async () => {
      await result.current({
        spaceId: "space-1",
        name: "New name",
        bannerFile: { file, options: { mode: "original-aspect", sizes: { full: 1200 } } },
        removeFileIds: ["11111111-1111-4111-8111-111111111111"],
      });
    });

    const [call] = axiosPrivate.calls("patch");
    expect(call.url).toBe("/test-project/spaces/space-1");
    expect(call.body instanceof FormData).toBe(true);
    const formData = call.body as FormData;
    expect([...formData.keys()].sort()).toEqual(
      ["bannerFile", "bannerFile.options", "include", "name", "removeFileIds"],
    );
    expect(formData.get("name")).toBe("New name");
    expect(formData.get("bannerFile")).toBeInstanceOf(File);
    expect(formData.get("bannerFile.options")).toBe(
      JSON.stringify({ mode: "original-aspect", sizes: { full: 1200 } }),
    );
    expect(formData.get("removeFileIds")).toBe(
      JSON.stringify(["11111111-1111-4111-8111-111111111111"]),
    );
  });

  it("sends avatarFile + avatarFile.options for a new avatar", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateSpace());
    axiosPrivate.mockResponse("patch", makeSpaceDetailed());

    const file = new File(["binary"], "avatar.png", { type: "image/png" });
    const options = { mode: "original-aspect" as const, sizes: { small: 64 } };
    await act(async () => {
      await result.current({ spaceId: "space-1", avatarFile: { file, options } });
    });

    const formData = axiosPrivate.calls("patch")[0].body as FormData;
    expect([...formData.keys()].sort()).toEqual(["avatarFile", "avatarFile.options", "include"]);
    expect((formData.get("avatarFile") as File).name).toBe("avatar.png");
    expect(formData.get("avatarFile.options")).toBe(JSON.stringify(options));
  });

  it.each(["slug", "description"] as const)(
    "sends `%s: null` with a file as an empty form part",
    async (field) => {
      const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateSpace());
      axiosPrivate.mockResponse("patch", makeSpaceDetailed());

      const file = new File(["binary"], "avatar.png", { type: "image/png" });
      await act(async () => {
        await result.current({
          spaceId: "space-1",
          [field]: null,
          avatarFile: { file, options: { mode: "original-aspect", sizes: { small: 64 } } },
        });
      });

      const formData = axiosPrivate.calls("patch")[0].body as FormData;
      expect(formData.get(field)).toBe("");
      expect([...formData.values()]).not.toContain("null");
    },
  );

  it("sends `null` clears on a JSON update", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateSpace());
    axiosPrivate.mockResponse("patch", makeSpaceDetailed());

    await act(async () => {
      await result.current({
        spaceId: "space-1",
        slug: null, description: null,
      });
    });

    const [call] = axiosPrivate.calls("patch");
    expect(call.body).toEqual({ slug: null, description: null });
  });

  it("sends removeFileIds alone as JSON", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateSpace());
    axiosPrivate.mockResponse("patch", makeSpaceDetailed());

    const id = "11111111-1111-4111-8111-111111111111";
    await act(async () => {
      await result.current({ spaceId: "space-1", removeFileIds: [id] });
    });

    const [call] = axiosPrivate.calls("patch");
    // A removal asks for the files back, so the removed image comes back `null`.
    expect(call.body).toEqual({ removeFileIds: [id], include: "files" });
  });

  it("rejects when the server returns an error response", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateSpace());

    axiosPrivate.mockError("patch", 500, { message: "Internal error" });

    await expect(
      result.current({ spaceId: "space-1", name: "New name" }),
    ).rejects.toMatchObject({ status: 500 });
  });

  it("throws before making a request when no space ID is passed", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateSpace());

    await expect(
      result.current({ spaceId: "", name: "New name" }),
    ).rejects.toThrow("Please pass a spaceId");
    expect(axiosPrivate.calls("patch")).toHaveLength(0);
  });
});

describe("useUpdateSpace input shape", () => {
  it("throws on an `update` wrapper, before any request", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateSpace());

    await expect(
      result.current({ spaceId: "space-1", update: { name: "New" } } as any),
    ).rejects.toThrow(
      "[Sublay] useUpdateSpace: pass the changes next to spaceId, not inside an `update` object.",
    );
    expect(axiosPrivate.calls("patch")).toHaveLength(0);
  });

  it("sends the changes alone as a JSON body", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateSpace());
    axiosPrivate.mockResponse("patch", makeSpaceDetailed());

    await act(async () => {
      await result.current({ spaceId: "space-1", name: "New name" });
    });

    expect(axiosPrivate.calls("patch")[0].body).toEqual({ name: "New name" });
  });

  it("keeps spaceId out of a multipart body", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() => useUpdateSpace());
    axiosPrivate.mockResponse("patch", makeSpaceDetailed());
    const file = new File(["binary"], "avatar.png", { type: "image/png" });

    await act(async () => {
      await result.current({
        spaceId: "space-1",
        name: "New name",
        avatarFile: { file, options: { mode: "original-aspect", sizes: { small: 64 } } },
      });
    });

    const formData = axiosPrivate.calls("patch")[0].body as FormData;
    expect(formData.get("name")).toBe("New name");
    expect(formData.has("spaceId")).toBe(false);
  });
});

describe("mergeSpaceUpdate", () => {
  it("takes the response's standing when it has one", () => {
    const held = makeSpaceDetailed({ id: "space-1", isMember: true, userStatus: "active" });
    const merged = mergeSpaceUpdate(held, { ...held, isMember: false, userStatus: "banned" });
    expect(merged.userStatus).toBe("banned");
    expect(merged.isMember).toBe(false);
  });

  it("keeps the held standing when the response has none", () => {
    const held = makeSpaceDetailed({ id: "space-1", isMember: true, userStatus: "active" });
    const { isMember: _m, userStatus: _s, ...response } = held;
    const merged = mergeSpaceUpdate(held, { ...response, name: "New" });
    expect(merged.name).toBe("New");
    expect(merged.userStatus).toBe("active");
    expect(merged.isMember).toBe(true);
  });
});
