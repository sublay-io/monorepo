import { describe, it, expect, afterEach } from "vitest";
import { act, waitFor } from "@testing-library/react";

import {
  renderHookWithAxios,
  resetAxiosMocks,
  makeEntity,
  makeAuthUser,
  axiosErrorWithStatus,
} from "../../test-utils";
import { toSublayError } from "../../errors/SublayError";
import { setUser } from "../../store/slices/authSlice";
import useReactionToggle from "./useReactionToggle";

const ok = (data: unknown, status = 200) =>
  ({ data, status, statusText: "OK", headers: {}, config: {} }) as any;
const deferred = <T = unknown,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};
const signedIn = { user: makeAuthUser({ id: "user-1" }) };
const counts = (upvote: number) => ({
  upvote, downvote: 0, like: 0, love: 0, wow: 0, sad: 0, angry: 0, funny: 0,
});

afterEach(() => {
  resetAxiosMocks();
});

describe("useReactionToggle", () => {
  it("adds a reaction when there is no current reaction", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useReactionToggle({ targetType: "entity", targetId: "entity-1" }),
      signedIn,
    );

    const updated = makeEntity({
      userReaction: "upvote",
      reactionCounts: { upvote: 1, downvote: 0, like: 0, love: 0, wow: 0, sad: 0, angry: 0, funny: 0 },
    });
    axiosPrivate.mockResponse("post", updated);

    await act(async () => {
      await result.current.toggleReaction({ reactionType: "upvote" });
    });

    expect(result.current.currentReaction).toBe("upvote");
    expect(result.current.reactionCounts).toEqual(updated.reactionCounts);

    const [call] = axiosPrivate.calls("post");
    expect(call.url).toBe("/test-project/entities/entity-1/reactions");
    expect(call.body).toEqual({ reactionType: "upvote" });
  });

  it("removes the reaction when toggling the same type again", async () => {
    const initialReactionCounts = {
      upvote: 1, downvote: 0, like: 0, love: 0, wow: 0, sad: 0, angry: 0, funny: 0,
    };
    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useReactionToggle({
        targetType: "entity",
        targetId: "entity-1",
        initialReaction: "upvote",
        initialReactionCounts,
      }),
      signedIn,
    );

    const updated = makeEntity({
      userReaction: null,
      reactionCounts: { upvote: 0, downvote: 0, like: 0, love: 0, wow: 0, sad: 0, angry: 0, funny: 0 },
    });
    axiosPrivate.mockResponse("delete", updated);

    await act(async () => {
      await result.current.toggleReaction({ reactionType: "upvote" });
    });

    expect(result.current.currentReaction).toBeNull();
    const [call] = axiosPrivate.calls("delete");
    expect(call.url).toBe("/test-project/entities/entity-1/reactions");
  });

  it("switches from one reaction type to another in a single call", async () => {
    const initialReactionCounts = {
      upvote: 1, downvote: 0, like: 0, love: 0, wow: 0, sad: 0, angry: 0, funny: 0,
    };
    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useReactionToggle({
        targetType: "entity",
        targetId: "entity-1",
        initialReaction: "upvote",
        initialReactionCounts,
      }),
      signedIn,
    );

    const updated = makeEntity({
      userReaction: "love",
      reactionCounts: { upvote: 0, downvote: 0, like: 0, love: 1, wow: 0, sad: 0, angry: 0, funny: 0 },
    });
    axiosPrivate.mockResponse("post", updated);

    await act(async () => {
      await result.current.toggleReaction({ reactionType: "love" });
    });

    expect(result.current.currentReaction).toBe("love");
    expect(result.current.reactionCounts).toEqual(updated.reactionCounts);

    const [call] = axiosPrivate.calls("post");
    expect(call.body).toEqual({ reactionType: "love" });
  });

  it("reverts the optimistic update and rejects when the request fails", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useReactionToggle({ targetType: "entity", targetId: "entity-1" }),
      signedIn,
    );

    axiosPrivate.mockError("post", 403, { error: "Not allowed.", code: "reaction/forbidden" });

    let caught: unknown;
    await act(async () => {
      caught = await result.current
        .toggleReaction({ reactionType: "upvote" })
        .catch((e: unknown) => e);
    });

    expect(caught).toMatchObject({ name: "SublayError", code: "reaction/forbidden", status: 403 });
    expect(result.current.currentReaction).toBeNull();
    expect(result.current.reactionCounts).toEqual({});
    expect(result.current.loading).toBe(false);
  });

  it("resolves with the server's entity", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useReactionToggle({ targetType: "entity", targetId: "entity-1" }),
      signedIn,
    );
    const updated = makeEntity({ id: "entity-1", userReaction: "upvote", reactionCounts: counts(1) });
    axiosPrivate.mockResponse("post", updated);

    let returned: unknown;
    await act(async () => {
      returned = await result.current.toggleReaction({ reactionType: "upvote" });
    });
    expect(returned).toEqual(updated);
  });

  it("rejects sdk/not-loaded without calling the API when there is no target ID", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useReactionToggle({ targetType: "entity", targetId: undefined }),
      signedIn,
    );

    await expect(
      result.current.toggleReaction({ reactionType: "upvote" }),
    ).rejects.toMatchObject({ name: "SublayError", code: "sdk/not-loaded" });
    expect(axiosPrivate.calls("post")).toHaveLength(0);
  });

  it("two calls in one tick: the second rejects sdk/in-progress and sends nothing", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useReactionToggle({ targetType: "entity", targetId: "entity-1" }),
      signedIn,
    );
    const pending = deferred();
    (axiosPrivate.instance.post as any).mockImplementationOnce(() => pending.promise);

    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    act(() => {
      first = result.current.toggleReaction({ reactionType: "upvote" });
      second = result.current.toggleReaction({ reactionType: "upvote" });
    });
    await expect(second).rejects.toMatchObject({ code: "sdk/in-progress" });
    expect(axiosPrivate.calls("post")).toHaveLength(1);

    await act(async () => {
      pending.resolve(ok(makeEntity({ id: "entity-1", userReaction: "upvote", reactionCounts: counts(1) })));
      await first;
    });
    expect(result.current.currentReaction).toBe("upvote");
    expect(result.current.loading).toBe(false);
  });

  it("a target change mid-request: the result isn't shown on the new target, and its first tap is allowed", async () => {
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: { targetId: string; upvotes: number }) =>
        useReactionToggle({
          targetType: "entity",
          targetId: props.targetId,
          initialReactionCounts: counts(props.upvotes),
        }),
      { ...signedIn, initialProps: { targetId: "entity-a", upvotes: 5 } },
    );
    const pendingA = deferred();
    (axiosPrivate.instance.post as any).mockImplementationOnce(() => pendingA.promise);

    let toggleA!: Promise<unknown>;
    act(() => {
      toggleA = result.current.toggleReaction({ reactionType: "upvote" });
    });
    expect(result.current.reactionCounts).toEqual(counts(6));

    rerender({ targetId: "entity-b", upvotes: 2 });
    await waitFor(() => expect(result.current.reactionCounts).toEqual(counts(2)));
    expect(result.current.loading).toBe(false);

    // B's first tap goes out while A is still running.
    const pendingB = deferred();
    (axiosPrivate.instance.post as any).mockImplementationOnce(() => pendingB.promise);
    let toggleB!: Promise<unknown>;
    act(() => {
      toggleB = result.current.toggleReaction({ reactionType: "upvote" });
    });
    expect(axiosPrivate.calls("post")).toHaveLength(2);
    expect(axiosPrivate.calls("post")[1].url).toBe("/test-project/entities/entity-b/reactions");
    expect(result.current.reactionCounts).toEqual(counts(3));

    // A lands: resolves with its result, writes nothing onto B.
    const entityA = makeEntity({ id: "entity-a", userReaction: "upvote", reactionCounts: counts(6) });
    let returnedA: unknown;
    await act(async () => {
      pendingA.resolve(ok(entityA));
      returnedA = await toggleA;
    });
    expect(returnedA).toEqual(entityA);
    expect(result.current.reactionCounts).toEqual(counts(3));
    expect(result.current.currentReaction).toBe("upvote");
    // B is still running.
    expect(result.current.loading).toBe(true);

    const entityB = makeEntity({ id: "entity-b", userReaction: "upvote", reactionCounts: counts(3) });
    await act(async () => {
      pendingB.resolve(ok(entityB));
      await toggleB;
    });
    expect(result.current.reactionCounts).toEqual(counts(3));
    expect(result.current.loading).toBe(false);
  });

  it("a target change mid-request: a failure doesn't revert the new target", async () => {
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: { targetId: string; upvotes: number }) =>
        useReactionToggle({
          targetType: "entity",
          targetId: props.targetId,
          initialReactionCounts: counts(props.upvotes),
        }),
      { ...signedIn, initialProps: { targetId: "entity-a", upvotes: 5 } },
    );
    const pendingA = deferred();
    (axiosPrivate.instance.post as any).mockImplementationOnce(() => pendingA.promise);
    let toggleA!: Promise<unknown>;
    act(() => {
      toggleA = result.current.toggleReaction({ reactionType: "upvote" });
    });

    rerender({ targetId: "entity-b", upvotes: 2 });
    await waitFor(() => expect(result.current.reactionCounts).toEqual(counts(2)));

    let caught: unknown;
    await act(async () => {
      pendingA.reject(toSublayError(axiosErrorWithStatus(500, { error: "Boom" })));
      caught = await toggleA.catch((e: unknown) => e);
    });
    expect(caught).toMatchObject({ name: "SublayError", status: 500 });
    expect(result.current.reactionCounts).toEqual(counts(2));
    expect(result.current.currentReaction).toBeNull();
  });

  it("an account switch resets the reaction, even when the new user's starting values are the same", async () => {
    const { result, store, axiosPrivate } = renderHookWithAxios(
      () =>
        useReactionToggle({
          targetType: "entity",
          targetId: "entity-1",
          initialReaction: null,
          initialReactionCounts: counts(3),
        }),
      { user: makeAuthUser({ id: "user-1" }) },
    );
    axiosPrivate.mockResponse("post", makeEntity({ id: "entity-1", userReaction: "upvote", reactionCounts: counts(4) }));
    await act(async () => {
      await result.current.toggleReaction({ reactionType: "upvote" });
    });
    expect(result.current.currentReaction).toBe("upvote");

    act(() => {
      store.dispatch(setUser(makeAuthUser({ id: "user-2" })));
    });
    await waitFor(() => expect(result.current.currentReaction).toBeNull());
    expect(result.current.reactionCounts).toEqual(counts(3));
  });

  it("an account switch mid-request: the result isn't shown for the new account", async () => {
    const { result, store, axiosPrivate } = renderHookWithAxios(
      () =>
        useReactionToggle({
          targetType: "entity",
          targetId: "entity-1",
          initialReactionCounts: counts(3),
        }),
      { user: makeAuthUser({ id: "user-1" }) },
    );
    const pending = deferred();
    (axiosPrivate.instance.post as any).mockImplementationOnce(() => pending.promise);
    let toggling!: Promise<unknown>;
    act(() => {
      toggling = result.current.toggleReaction({ reactionType: "upvote" });
    });

    act(() => {
      store.dispatch(setUser(makeAuthUser({ id: "user-2" })));
    });
    await waitFor(() => expect(result.current.currentReaction).toBeNull());

    await act(async () => {
      pending.resolve(ok(makeEntity({ id: "entity-1", userReaction: "upvote", reactionCounts: counts(4) })));
      await toggling;
    });
    expect(result.current.currentReaction).toBeNull();
    expect(result.current.reactionCounts).toEqual(counts(3));
  });

  it("a refetch during a failing request keeps the refetched value", async () => {
    const { result, rerender, axiosPrivate } = renderHookWithAxios(
      (props: { upvotes: number; reaction: "upvote" | null }) =>
        useReactionToggle({
          targetType: "entity",
          targetId: "entity-1",
          initialReaction: props.reaction,
          initialReactionCounts: counts(props.upvotes),
        }),
      { ...signedIn, initialProps: { upvotes: 3, reaction: null } },
    );
    const pending = deferred();
    (axiosPrivate.instance.post as any).mockImplementationOnce(() => pending.promise);
    let toggling!: Promise<unknown>;
    act(() => {
      toggling = result.current.toggleReaction({ reactionType: "upvote" });
    });
    expect(result.current.reactionCounts).toEqual(counts(4));

    // A refetch lands with newer values (someone else upvoted).
    rerender({ upvotes: 7, reaction: null });
    await waitFor(() => expect(result.current.reactionCounts).toEqual(counts(7)));

    await act(async () => {
      pending.reject(toSublayError(axiosErrorWithStatus(500, { error: "Boom" })));
      await toggling.catch(() => undefined);
    });
    expect(result.current.reactionCounts).toEqual(counts(7));
    expect(result.current.currentReaction).toBeNull();
  });

  // REGRESSION (#233): an inline `initialReactionCounts` is a fresh reference
  // every render. Held raw in the reset effect's deps, any re-render reset
  // state, which re-rendered, which reset again: an endless loop. (Mount alone
  // didn't loop: the first reset sets the same object the state started with.)
  it("does not loop when re-rendered with an inline initialReactionCounts", async () => {
    let renders = 0;
    const { result, rerender } = renderHookWithAxios(() => {
      renders += 1;
      // The old code looped synchronously; fail instead of hanging.
      if (renders > 50) throw new Error("render loop");
      return useReactionToggle({
        targetType: "entity",
        targetId: "entity-1",
        initialReactionCounts: counts(3),
      });
    });

    for (let i = 0; i < 3; i += 1) rerender();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(renders).toBeLessThan(10);
    expect(result.current.reactionCounts).toEqual(counts(3));
  });

  it("still resets when initialReactionCounts really changes", async () => {
    let renders = 0;
    const { result, rerender } = renderHookWithAxios(
      (props: { upvotes: number }) => {
        renders += 1;
        // The old code looped synchronously; fail instead of hanging.
        if (renders > 50) throw new Error("render loop");
        return useReactionToggle({
          targetType: "entity",
          targetId: "entity-1",
          initialReactionCounts: counts(props.upvotes),
        });
      },
      { ...signedIn, initialProps: { upvotes: 3 } },
    );

    rerender({ upvotes: 4 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(result.current.reactionCounts).toEqual(counts(4));
  });

  // The case #233 calls realistic: a re-render with the same inline counts used
  // to reset state, wiping the counts the toggle had just set.
  it("keeps the counts from a toggle when re-rendered with equal inline initialReactionCounts", async () => {
    let renders = 0;
    const { result, rerender, axiosPrivate } = renderHookWithAxios(() => {
      renders += 1;
      if (renders > 50) throw new Error("render loop");
      return useReactionToggle({
        targetType: "entity",
        targetId: "entity-1",
        initialReactionCounts: counts(3),
      });
    }, signedIn);

    axiosPrivate.mockResponse("post", makeEntity({ userReaction: "upvote", reactionCounts: counts(4) }));
    await act(async () => {
      await result.current.toggleReaction({ reactionType: "upvote" });
    });

    rerender();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(result.current.reactionCounts).toEqual(counts(4));
    expect(result.current.currentReaction).toBe("upvote");
  });

  it("rejects sdk/not-signed-in without a signed-in user, showing nothing and sending nothing", async () => {
    const { result, axiosPrivate } = renderHookWithAxios(() =>
      useReactionToggle({
        targetType: "entity",
        targetId: "entity-1",
        initialReactionCounts: counts(3),
      }),
    );

    let caught: unknown;
    await act(async () => {
      caught = await result.current
        .toggleReaction({ reactionType: "upvote" })
        .catch((e: unknown) => e);
    });
    expect(caught).toMatchObject({ name: "SublayError", code: "sdk/not-signed-in" });
    expect(result.current.currentReaction).toBeNull();
    expect(result.current.reactionCounts).toEqual(counts(3));
    expect(axiosPrivate.calls("post")).toHaveLength(0);
  });

  it("checks sign-in before the target: signed out with no targetId → sdk/not-signed-in", async () => {
    const { result } = renderHookWithAxios(() =>
      useReactionToggle({ targetType: "entity", targetId: undefined }),
    );
    await expect(
      result.current.toggleReaction({ reactionType: "upvote" }),
    ).rejects.toMatchObject({ code: "sdk/not-signed-in" });
  });
});
