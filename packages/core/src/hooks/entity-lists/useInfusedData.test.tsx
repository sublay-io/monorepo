import { describe, it, expect, vi, afterEach } from "vitest";
import { StrictMode } from "react";
import { act, renderHook, waitFor, cleanup } from "@testing-library/react";

import useInfusedData from "./useInfusedData";
import type { Entity } from "../../interfaces/models/Entity";

const makeEntity = (id: string, foreignId: string | null = id): Entity =>
  ({ id, foreignId } as Entity);

afterEach(() => {
  cleanup();
});

describe("useInfusedData", () => {
  it("returns an empty array when no infuseData fn is provided", () => {
    const { result } = renderHook(() =>
      useInfusedData({ entities: [makeEntity("e1")] }),
    );
    expect(result.current).toEqual([]);
  });

  it("infuses each entity with the data returned by infuseData, caching by foreignId", async () => {
    const infuseData = vi.fn(async (foreignId: string) => ({ extra: `details-for-${foreignId}` }));
    const { result } = renderHook(() =>
      useInfusedData({ entities: [makeEntity("e1"), makeEntity("e2")], infuseData }),
    );

    await waitFor(() => expect(result.current).toHaveLength(2));
    expect(result.current[0].infusion).toEqual({ extra: "details-for-e1" });
    expect(result.current[1].infusion).toEqual({ extra: "details-for-e2" });
    expect(infuseData).toHaveBeenCalledTimes(2);
  });

  it("gives an empty infusion for entities with no foreignId, without calling infuseData", async () => {
    const infuseData = vi.fn(async () => ({ extra: "x" }));
    const { result } = renderHook(() =>
      useInfusedData({ entities: [makeEntity("e1", null)], infuseData }),
    );

    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(result.current[0].infusion).toEqual({});
    expect(infuseData).not.toHaveBeenCalled();
  });

  it("gives an empty infusion when infuseData resolves null", async () => {
    const infuseData = vi.fn(async () => null);
    const { result } = renderHook(() =>
      useInfusedData({ entities: [makeEntity("e1")], infuseData }),
    );

    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(result.current[0].infusion).toEqual({});
  });

  it("re-uses the cache for a foreignId already infused, without calling infuseData again", async () => {
    const infuseData = vi.fn(async (foreignId: string) => ({ extra: foreignId }));
    const { result, rerender } = renderHook(
      ({ entities }) => useInfusedData({ entities, infuseData }),
      { initialProps: { entities: [makeEntity("e1")] } },
    );
    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(infuseData).toHaveBeenCalledTimes(1);

    rerender({ entities: [makeEntity("e1"), makeEntity("e2")] });
    await waitFor(() => expect(result.current).toHaveLength(2));
    // e1 came from cache; only e2 triggered a new call.
    expect(infuseData).toHaveBeenCalledTimes(2);
  });

  it("does not re-infuse when the entities array is referentially different but deep-equal", async () => {
    const infuseData = vi.fn(async () => ({ extra: "x" }));
    const { result, rerender } = renderHook(
      ({ entities }) => useInfusedData({ entities, infuseData }),
      { initialProps: { entities: [makeEntity("e1")] } },
    );
    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(infuseData).toHaveBeenCalledTimes(1);

    rerender({ entities: [makeEntity("e1")] }); // new array, deep-equal contents
    await new Promise((r) => setTimeout(r, 10));
    expect(infuseData).toHaveBeenCalledTimes(1);
  });

  it("gives a failed lookup an empty infusion and still infuses the others", async () => {
    const infuseData = vi.fn(async (foreignId: string) => {
      if (foreignId === "bad") throw new Error("network down");
      return { extra: foreignId };
    });
    const { result } = renderHook(
      ({ entities }) => useInfusedData({ entities, infuseData }),
      { initialProps: { entities: [makeEntity("bad"), makeEntity("e2")] } },
    );

    await waitFor(() => expect(result.current).toHaveLength(2));
    expect(result.current.map((e) => e.infusion)).toEqual([{}, { extra: "e2" }]);
  });

  it("tries a failed lookup again when the list changes", async () => {
    const infuseData = vi
      .fn<(foreignId: string) => Promise<Record<string, any> | null>>()
      .mockRejectedValueOnce(new Error("network down"))
      .mockImplementation(async (foreignId) => ({ extra: foreignId }));
    const { result, rerender } = renderHook(
      ({ entities }) => useInfusedData({ entities, infuseData }),
      { initialProps: { entities: [makeEntity("e1")] } },
    );
    await waitFor(() => expect(result.current[0]?.infusion).toEqual({}));

    rerender({ entities: [makeEntity("e1"), makeEntity("e2")] });
    await waitFor(() => expect(result.current).toHaveLength(2));
    expect(result.current[0].infusion).toEqual({ extra: "e1" });
  });

  it("empties when the list becomes empty", async () => {
    const infuseData = vi.fn(async () => ({ extra: "x" }));
    const { result, rerender } = renderHook(
      ({ entities }) => useInfusedData({ entities, infuseData }),
      { initialProps: { entities: [makeEntity("e1")] } },
    );
    await waitFor(() => expect(result.current).toHaveLength(1));

    rerender({ entities: [] });
    await waitFor(() => expect(result.current).toEqual([]));

    // The same list coming back is infused again.
    rerender({ entities: [makeEntity("e1")] });
    await waitFor(() => expect(result.current).toHaveLength(1));
  });

  it("ignores a slow lookup for a list that has since changed", async () => {
    let finishSlow: (value: Record<string, any>) => void = () => {};
    const infuseData = vi.fn((foreignId: string) =>
      foreignId === "slow"
        ? new Promise<Record<string, any>>((resolve) => (finishSlow = resolve))
        : Promise.resolve({ extra: foreignId }),
    );
    const { result, rerender } = renderHook(
      ({ entities }) => useInfusedData({ entities, infuseData }),
      { initialProps: { entities: [makeEntity("slow")] } },
    );
    rerender({ entities: [makeEntity("fast")] });
    await waitFor(() => expect(result.current[0]?.id).toBe("fast"));

    await act(async () => finishSlow({ extra: "late" }));
    expect(result.current.map((e) => e.id)).toEqual(["fast"]);
  });

  it("shows the first page while a lookup for the next page is still running", async () => {
    // Resolvers in call order: p1, then (page two) p1 again and p2.
    const finish: ((value: Record<string, any>) => void)[] = [];
    const infuseData = vi.fn(
      () => new Promise<Record<string, any>>((resolve) => finish.push(resolve)),
    );
    const { result, rerender } = renderHook(
      ({ entities }) => useInfusedData({ entities, infuseData }),
      { initialProps: { entities: [makeEntity("p1")] } },
    );
    rerender({ entities: [makeEntity("p1"), makeEntity("p2")] });

    await act(async () => finish[0]({ extra: "p1" }));
    expect(result.current.map((e) => e.id)).toEqual(["p1"]);

    await act(async () => {
      finish[1]({ extra: "p1" });
      finish[2]({ extra: "p2" });
    });
    expect(result.current.map((e) => e.infusion)).toEqual([{ extra: "p1" }, { extra: "p2" }]);
  });

  it("handles a lookup that rejects with no reason", async () => {
    const infuseData = vi.fn((foreignId: string) =>
      foreignId === "bad" ? Promise.reject() : Promise.resolve({ extra: foreignId }),
    );
    const { result } = renderHook(
      ({ entities }) => useInfusedData({ entities, infuseData }),
      { initialProps: { entities: [makeEntity("bad"), makeEntity("e2")] } },
    );
    await waitFor(() => expect(result.current).toHaveLength(2));
    expect(result.current.map((e) => e.infusion)).toEqual([{}, { extra: "e2" }]);
  });

  it("empties when infuseData goes away and infuses again when it comes back", async () => {
    const lookup = async () => ({ extra: "x" });
    const entities = [makeEntity("e1")];
    const { result, rerender } = renderHook(
      ({ infuseData }: { infuseData?: () => Promise<Record<string, any>> }) =>
        useInfusedData({ entities, infuseData }),
      { initialProps: { infuseData: lookup } as { infuseData?: typeof lookup } },
    );
    await waitFor(() => expect(result.current).toHaveLength(1));
    rerender({ infuseData: undefined });
    expect(result.current).toEqual([]);
    rerender({ infuseData: lookup });
    await waitFor(() => expect(result.current).toHaveLength(1));
  });

  it("ignores a lookup that finishes after the list emptied", async () => {
    let finish: (value: Record<string, any>) => void = () => {};
    const infuseData = vi.fn(
      () => new Promise<Record<string, any>>((resolve) => (finish = resolve)),
    );
    const { result, rerender } = renderHook(
      ({ entities }) => useInfusedData({ entities, infuseData }),
      { initialProps: { entities: [makeEntity("e1")] } },
    );
    rerender({ entities: [] });
    await act(async () => finish({ extra: "late" }));
    expect(result.current).toEqual([]);
  });

  it("doesn't let a slow lookup replace a newer record in the cache", async () => {
    const finish: ((value: Record<string, any>) => void)[] = [];
    const infuseData = vi.fn(
      () => new Promise<Record<string, any>>((resolve) => finish.push(resolve)),
    );
    const edited = (title: string) => ({ ...makeEntity("e1"), title }) as Entity;
    const { result, rerender } = renderHook(
      ({ entities }) => useInfusedData({ entities, infuseData }),
      { initialProps: { entities: [edited("one")] } },
    );
    rerender({ entities: [edited("two")] });
    await act(async () => finish[1]({ extra: "new" }));
    await act(async () => finish[0]({ extra: "old" }));
    expect(result.current[0].infusion).toEqual({ extra: "new" });

    // Served from the cache.
    rerender({ entities: [edited("three")] });
    await waitFor(() => expect(result.current[0].title).toBe("three"));
    expect(result.current[0].infusion).toEqual({ extra: "new" });
    expect(infuseData).toHaveBeenCalledTimes(2);
  });

  it("looks up a foreignId that is also a built-in property name", async () => {
    const infuseData = vi.fn(async () => ({ extra: "x" }));
    const entities = [makeEntity("constructor")];
    const { result } = renderHook(() => useInfusedData({ entities, infuseData }));
    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(result.current[0].infusion).toEqual({ extra: "x" });
  });

  it("settles under StrictMode", async () => {
    const infuseData = vi.fn(async () => ({ extra: "x" }));
    const entities = [makeEntity("e1")];
    const { result } = renderHook(() => useInfusedData({ entities, infuseData }), {
      wrapper: StrictMode,
    });
    await waitFor(() => expect(result.current).toHaveLength(1));
  });

  it("doesn't loop when the caller passes a new empty array and no infuseData", () => {
    let renders = 0;
    renderHook(() => {
      renders++;
      return useInfusedData({ entities: [] });
    });
    expect(renders).toBeLessThan(5);
  });
});
