import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MAX_SERVICE_FAVOURITES,
  orderServices,
  readServiceFavourites,
  subscribeServiceFavourites,
  toggleServiceFavourite,
  useServiceFavourites,
} from "../src/index";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("service favourites persistence", () => {
  it("isolates favourites per agent and preserves pinned order", () => {
    expect(readServiceFavourites()).toEqual([]);
    expect(readServiceFavourites("agent-a")).toEqual([]);

    expect(toggleServiceFavourite("agent-a", "bbps")).toEqual(["bbps"]);
    expect(toggleServiceFavourite("agent-a", "recharge")).toEqual(["bbps", "recharge"]);
    expect(toggleServiceFavourite("agent-b", "aeps")).toEqual(["aeps"]);

    expect(readServiceFavourites("agent-a")).toEqual(["bbps", "recharge"]);
    expect(readServiceFavourites("agent-b")).toEqual(["aeps"]);

    expect(toggleServiceFavourite("agent-a", "bbps")).toEqual(["recharge"]);
    expect(readServiceFavourites("agent-a")).toEqual(["recharge"]);
    expect(readServiceFavourites("agent-b")).toEqual(["aeps"]);
  });

  it("handles malformed or non-array localStorage payloads safely", () => {
    localStorage.setItem("rd-service-favourites:agent-bad", "{not-json");
    expect(readServiceFavourites("agent-bad")).toEqual([]);

    localStorage.setItem("rd-service-favourites:agent-obj", JSON.stringify({ code: "bbps" }));
    expect(readServiceFavourites("agent-obj")).toEqual([]);

    localStorage.setItem(
      "rd-service-favourites:agent-mixed",
      JSON.stringify(["recharge", 42, "", "recharge", "bbps", null]),
    );
    expect(readServiceFavourites("agent-mixed")).toEqual(["recharge", "bbps"]);
  });

  it("caps favourites at 8 and allows unpinning when full", () => {
    const codes = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9"];
    for (const code of codes.slice(0, MAX_SERVICE_FAVOURITES)) {
      toggleServiceFavourite("agent-cap", code);
    }
    expect(readServiceFavourites("agent-cap")).toEqual(codes.slice(0, 8));

    expect(toggleServiceFavourite("agent-cap", "s9")).toEqual(codes.slice(0, 8));
    expect(readServiceFavourites("agent-cap")).toHaveLength(8);

    expect(toggleServiceFavourite("agent-cap", "s3")).toEqual([
      "s1",
      "s2",
      "s4",
      "s5",
      "s6",
      "s7",
      "s8",
    ]);
    expect(toggleServiceFavourite("agent-cap", "s9")).toEqual([
      "s1",
      "s2",
      "s4",
      "s5",
      "s6",
      "s7",
      "s8",
      "s9",
    ]);
  });

  it("updates all mounted hooks and subscribers together and reacts to storage events", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeServiceFavourites("agent-sync", listener);
    const first = renderHook(({ agentId }) => useServiceFavourites(agentId), {
      initialProps: { agentId: "agent-sync" as string | undefined },
    });
    const second = renderHook(() => useServiceFavourites("agent-sync"));
    const other = renderHook(() => useServiceFavourites("agent-other"));

    act(() => {
      toggleServiceFavourite("agent-sync", "bc");
    });
    expect(first.result.current).toEqual(["bc"]);
    expect(second.result.current).toEqual(["bc"]);
    expect(other.result.current).toEqual([]);
    expect(listener).toHaveBeenCalledWith(["bc"]);

    localStorage.setItem("rd-service-favourites:agent-sync", JSON.stringify(["aeps", "bc"]));
    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", { key: "rd-service-favourites:agent-sync" }),
      );
    });
    expect(first.result.current).toEqual(["aeps", "bc"]);
    expect(second.result.current).toEqual(["aeps", "bc"]);

    first.rerender({ agentId: "agent-other" });
    expect(first.result.current).toEqual([]);

    unsubscribe();
  });
});

describe("orderServices", () => {
  const catalogue = [
    { code: "recharge", name: "Recharge" },
    { code: "bbps", name: "Bill payments" },
    { code: "bc", name: "Money transfer" },
    { code: "settlement", name: "Settlement" },
    { code: "aeps", name: "AePS" },
  ];

  it("preserves catalogue order when there are no favourites and no usage", () => {
    const result = orderServices(catalogue, (item) => item.code);
    expect(result.ordered).toEqual(catalogue);
    expect(result.favourites).toEqual([]);
    expect(result.mostUsed).toEqual([]);
    expect(result.other).toEqual(catalogue);
  });

  it("orders favourites in pinned order, then usage descending (> 0), then catalogue order", () => {
    const result = orderServices(catalogue, (item) => item.code, {
      favourites: ["aeps", "bbps"],
      serviceMix: [
        { service: "bbps", count: 100 },
        { service: "settlement", count: 5 },
        { service: "bc", count: 25 },
        { service: "recharge", count: 0 },
      ],
    });
    expect(result.favourites.map((item) => item.code)).toEqual(["aeps", "bbps"]);
    expect(result.mostUsed.map((item) => item.code)).toEqual(["bc", "settlement"]);
    expect(result.other.map((item) => item.code)).toEqual(["recharge"]);
    expect(result.ordered.map((item) => item.code)).toEqual([
      "aeps",
      "bbps",
      "bc",
      "settlement",
      "recharge",
    ]);
  });

  it("keeps catalogue order on equal usage counts and ignores non-positive counts", () => {
    const result = orderServices(catalogue, (item) => item.code, {
      serviceMix: [
        { service: "settlement", count: 12 },
        { service: "bbps", count: 12 },
        { service: "aeps", count: 0 },
      ],
    });
    expect(result.mostUsed.map((item) => item.code)).toEqual(["bbps", "settlement"]);
    expect(result.other.map((item) => item.code)).toEqual(["recharge", "bc", "aeps"]);
  });

  it("never includes services that are not in the entitled catalogue tiles", () => {
    const entitledTiles = catalogue.slice(0, 2); // Only recharge, bbps
    const result = orderServices(entitledTiles, (item) => item.code, {
      favourites: ["aeps", "bbps", "missing"],
      serviceMix: [
        { service: "bc", count: 99 },
        { service: "recharge", count: 3 },
      ],
    });
    expect(result.favourites.map((item) => item.code)).toEqual(["bbps"]);
    expect(result.mostUsed.map((item) => item.code)).toEqual(["recharge"]);
    expect(result.other).toEqual([]);
    expect(result.ordered.map((item) => item.code)).toEqual(["bbps", "recharge"]);
  });
});
